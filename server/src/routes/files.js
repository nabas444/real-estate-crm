import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { one, many, query } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { upload, fileUrl, UPLOAD_DIR } from '../middleware/upload.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

const VALID_ENTITIES = ['property', 'client', 'deal', 'lead', 'user', 'site_config'];

// POST /api/files  — upload one OR many files for an entity
//   multipart/form-data:  files[], entity_type, entity_id, category, doc_type, expiry_date, notes
router.post(
  '/',
  upload.array('files', 20),
  asyncHandler(async (req, res) => {
    const { entity_type, entity_id, category = 'document', doc_type, expiry_date, notes } = req.body;

    if (!VALID_ENTITIES.includes(entity_type))
      return res.status(400).json({ error: 'Invalid entity_type' });
    if (!entity_id) return res.status(400).json({ error: 'entity_id is required' });
    if (!req.files || req.files.length === 0)
      return res.status(400).json({ error: 'No files were uploaded' });

    const tenantId = req.tenantId || req.user.tenant_id;

    // Strict tenant validation for site_config
    if (entity_type === 'site_config') {
      if (!req.isSuperAdmin && String(entity_id) !== String(tenantId)) {
        for (const f of req.files) {
          fs.promises.unlink(path.join(UPLOAD_DIR, f.filename)).catch(() => {});
        }
        return res.status(403).json({ error: 'Cannot upload configuration assets for another tenant' });
      }
    }

    // Storage quota validation per tenant plan
    if (tenantId && !req.isSuperAdmin) {
      const newFilesSize = req.files.reduce((sum, f) => sum + (f.size || 0), 0);
      const storageInfo = await one(`
        SELECT COALESCE(p.storage_gb, 10) AS max_storage_gb,
               (SELECT COALESCE(SUM(size), 0)::bigint FROM files WHERE tenant_id = $1) AS current_bytes
        FROM organizations o
        LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial')
        LEFT JOIN plans p ON p.id = ts.plan_id
        WHERE o.id = $1
      `, [tenantId]);

      if (storageInfo) {
        const maxBytes = Number(storageInfo.max_storage_gb) * 1024 * 1024 * 1024;
        const currentBytes = Number(storageInfo.current_bytes || 0);
        if (currentBytes + newFilesSize > maxBytes) {
          for (const f of req.files) {
            fs.promises.unlink(path.join(UPLOAD_DIR, f.filename)).catch(() => {});
          }
          return res.status(403).json({
            error: `Storage quota exceeded (${storageInfo.max_storage_gb} GB limit). Please upgrade your subscription plan to upload more assets.`
          });
        }
      }
    }

    const created = [];
    for (const [i, f] of req.files.entries()) {
      const row = await one(
        `INSERT INTO files
          (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, doc_type, expiry_date, notes, sort_order, uploaded_by, tenant_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          f.originalname,
          f.filename,
          fileUrl(f.filename),
          f.mimetype,
          f.size,
          entity_type,
          entity_id,
          category,
          doc_type || null,
          expiry_date || null,
          notes || null,
          i,
          req.user.id,
          tenantId
        ]
      );
      created.push(row);
    }

    await logActivity(req.user.id, 'upload', entity_type, entity_id, `${req.user.name} uploaded ${created.length} file(s)`, null, tenantId);
    res.status(201).json(created);
  })
);

// GET /api/files/stats — stats for document management hub
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tfWhere = tid ? `WHERE tenant_id = ${tid}` : '';

    const stats = await one(`
      SELECT
        COUNT(*) FILTER (WHERE category='document')::int AS total_documents,
        COUNT(*) FILTER (WHERE category='document' AND expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + INTERVAL '30 days' AND expiry_date >= CURRENT_DATE)::int AS expiring_soon,
        COUNT(*) FILTER (WHERE category='document' AND (doc_type ILIKE '%contract%' OR doc_type ILIKE '%agreement%'))::int AS contracts_agreements,
        COUNT(*) FILTER (WHERE category='document' AND (doc_type ILIKE '%receipt%' OR doc_type ILIKE '%payment%' OR doc_type ILIKE '%invoice%'))::int AS financial_docs
      FROM files
      ${tfWhere}
    `);
    res.json(stats);
  })
);

// GET /api/files — list with search, entity_type, category, doc_type, expiring filters
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { entity_type, entity_id, category, doc_type, q, expiring } = req.query;
    const conds = [];
    const vals = [];

    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`f.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`f.tenant_id = $${vals.length}`);
    }

    if (entity_type) { vals.push(entity_type); conds.push(`f.entity_type = $${vals.length}`); }
    if (entity_id)   { vals.push(entity_id);   conds.push(`f.entity_id = $${vals.length}`); }
    if (category)    { vals.push(category);    conds.push(`f.category = $${vals.length}`); }
    if (doc_type)    { vals.push(doc_type);    conds.push(`f.doc_type = $${vals.length}`); }
    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(f.original_name ILIKE $${vals.length} OR COALESCE(f.notes, '') ILIKE $${vals.length})`);
    }
    if (expiring === 'true') {
      conds.push(`f.expiry_date IS NOT NULL AND f.expiry_date <= CURRENT_DATE + INTERVAL '30 days'`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = await many(
      `SELECT f.*, u.name AS uploader_name,
              CASE
                WHEN f.entity_type = 'property' THEN (SELECT title FROM properties WHERE id = f.entity_id)
                WHEN f.entity_type = 'client' THEN (SELECT name FROM clients WHERE id = f.entity_id)
                WHEN f.entity_type = 'deal' THEN (SELECT title FROM deals WHERE id = f.entity_id)
                WHEN f.entity_type = 'lead' THEN (SELECT name FROM leads WHERE id = f.entity_id)
                WHEN f.entity_type = 'user' THEN (SELECT name FROM users WHERE id = f.entity_id)
                ELSE f.entity_type
              END AS entity_title
       FROM files f
       LEFT JOIN users u ON u.id = f.uploaded_by
       ${where}
       ORDER BY f.sort_order, f.created_at DESC`,
      vals
    );
    res.json(rows);
  })
);

// PUT /api/files/:id — update metadata
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const { category, doc_type, expiry_date, notes, sort_order } = req.body;
    let tenantScope = '';
    const vals = [category, doc_type, expiry_date, notes, sort_order, req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $7';
    }
    const row = await one(
      `UPDATE files SET
         category = COALESCE($1, category),
         doc_type = COALESCE($2, doc_type),
         expiry_date = COALESCE($3, expiry_date),
         notes = COALESCE($4, notes),
         sort_order = COALESCE($5, sort_order)
       WHERE id = $6 ${tenantScope} RETURNING *`,
      vals
    );
    if (!row) return res.status(404).json({ error: 'File not found' });
    res.json(row);
  })
);

// DELETE /api/files/:id — remove record and unlink from disk
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    let tenantScope = '';
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const file = await one(`SELECT * FROM files WHERE id = $1 ${tenantScope}`, vals);
    if (!file) return res.status(404).json({ error: 'File not found' });

    await query('DELETE FROM files WHERE id = $1', [req.params.id]);
    // Best-effort disk cleanup — ignore if already gone.
    fs.promises.unlink(path.join(UPLOAD_DIR, file.stored_name)).catch(() => {});
    res.json({ ok: true });
  })
);

// POST /api/files/avatar — single-file avatar upload; updates the current user
router.post(
  '/avatar',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = fileUrl(req.file.filename);
    const user = await one(
      `UPDATE users SET avatar_url = $1 WHERE id = $2
       RETURNING id, name, email, role, title, phone, avatar_url, active`,
      [url, req.user.id]
    );
    res.json(user);
  })
);

export default router;
