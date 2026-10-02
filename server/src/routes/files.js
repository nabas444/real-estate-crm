import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import config from '../config.js';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { upload, UPLOAD_DIR, PRIVATE_UPLOAD_DIR } from '../middleware/upload.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import {
  uploadFile,
  getSignedViewUrl,
  deleteStoredFile
} from '../services/storageService.js';
import { verifyTenantOwnership } from '../util/tenantGuard.js';

export function resolveLocalFilePath(file) {
  if (file.is_private) {
    const privPath = path.join(PRIVATE_UPLOAD_DIR, file.stored_name);
    if (fs.existsSync(privPath)) return privPath;
  }
  const pubPath = path.join(UPLOAD_DIR, file.stored_name);
  if (fs.existsSync(pubPath)) return pubPath;
  return path.join(file.is_private ? PRIVATE_UPLOAD_DIR : UPLOAD_DIR, file.stored_name);
}

const router = Router();

// File view authorization middleware: accepts either a scoped file_view token or an authenticated staff session
export async function fileViewAuth(req, res, next) {
  const fileId = Number(req.params.id);
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const queryToken = req.query?.token || null;
  const token = bearerToken || queryToken;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);

    if (payload.typ === 'file_view') {
      const targetFid = Number(payload.fid || payload.fileId);
      if (targetFid !== fileId) {
        return res.status(403).json({ error: 'Forbidden: Token is not authorized for this file' });
      }
      req.fileAuth = { typ: 'file_view', fileId: targetFid, tenantId: payload.tenantId };
      return next();
    }

    if (payload.typ === 'staff' && payload.tv !== undefined) {
      const user = await one(`SELECT id, role, active, token_version, tenant_id FROM users WHERE id = $1`, [payload.sub]);
      if (!user || !user.active) {
        return res.status(401).json({ error: 'Invalid or deactivated user account' });
      }
      if (payload.tv !== user.token_version) {
        return res.status(401).json({ error: 'Session has been invalidated. Please sign in again.' });
      }
      req.user = user;
      req.tenantId = user.tenant_id;
      req.isSuperAdmin = user.role === 'super_admin';
      return next();
    }

    return res.status(401).json({ error: 'Invalid token type for file access' });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Protect all standard file management routes with staff authRequired
router.use((req, res, next) => {
  // Allow fileViewAuth to handle /:id/view and /:id/stream
  if (req.path.endsWith('/view') || req.path.endsWith('/stream')) {
    return next();
  }
  return authRequired(req, res, next);
});

const VALID_ENTITIES = ['property', 'client', 'deal', 'lead', 'user', 'site_config'];

// POST /api/files  — upload one OR many files for an entity
//   multipart/form-data:  files[], entity_type, entity_id, category, doc_type, expiry_date, notes
router.post(
  '/',
  requirePermission('files:write'),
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
        return res.status(403).json({ error: 'Cannot upload configuration assets for another tenant' });
      }
    } else if (['property', 'client', 'deal', 'lead', 'user'].includes(entity_type)) {
      await verifyTenantOwnership(entity_type === 'user' ? 'agent' : entity_type, entity_id, tenantId);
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
          return res.status(403).json({
            error: `Storage quota exceeded (${storageInfo.max_storage_gb} GB limit). Please upgrade your subscription plan to upload more assets.`
          });
        }
      }
    }

    const isPrivate = category === 'document' || ['client', 'deal'].includes(entity_type);
    const created = [];

    for (const [i, f] of req.files.entries()) {
      let uploaded;
      try {
        uploaded = await uploadFile({
          buffer: f.buffer,
          originalname: f.originalname,
          mimetype: f.mimetype,
          entityType: entity_type,
          entityId: entity_id,
          tenantId,
          isPrivate
        });
      } catch (err) {
        return res.status(err.status || 400).json({ error: err.message });
      }

      const row = await one(
        `INSERT INTO files
          (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, doc_type, expiry_date, notes, sort_order, uploaded_by, tenant_id, storage_provider, storage_key, is_private, thumbnail_url, optimized_url, variants)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         RETURNING *`,
        [
          f.originalname,
          uploaded.storedName,
          uploaded.url,
          uploaded.mimetype,
          uploaded.size,
          entity_type,
          entity_id,
          category,
          doc_type || null,
          expiry_date || null,
          notes || null,
          i,
          req.user.id,
          tenantId,
          uploaded.storageProvider,
          uploaded.storageKey,
          uploaded.isPrivate,
          uploaded.thumbnailUrl || null,
          uploaded.optimizedUrl || null,
          JSON.stringify(uploaded.variants || {})
        ]
      );

      // If private, update canonical URL to secure authenticated/signed gateway
      if (uploaded.isPrivate) {
        const canonicalUrl = `/api/files/${row.id}/view`;
        await query('UPDATE files SET url = $1 WHERE id = $2', [canonicalUrl, row.id]);
        row.url = canonicalUrl;
      }

      created.push(row);
    }

    await logActivity(req.user.id, 'upload', entity_type, entity_id, `${req.user.name} uploaded ${created.length} file(s)`, null, tenantId);
    res.status(201).json(created);
  })
);

// GET /api/files/stats — stats for document management hub
router.get(
  '/stats',
  requirePermission('files:read'),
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
  requirePermission('files:read'),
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
  requirePermission('files:write'),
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

// Helper function to stream local files with full HTTP 206 Partial Content Range support
function streamFileWithRange(req, res, filePath, mimeType, filename = null) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  if (filename) {
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(filename)}"`);
  }

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize || start > end) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      return res.status(416).end();
    }

    const chunkSize = end - start + 1;
    const fileStream = fs.createReadStream(filePath, { start, end });

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': mimeType || 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400'
    });

    fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': mimeType || 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400'
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

// GET /api/files/:id/stream — streaming video/media playback with explicit HTTP Range support
router.get(
  '/:id/stream',
  fileViewAuth,
  asyncHandler(async (req, res) => {
    const file = await one('SELECT * FROM files WHERE id = $1', [req.params.id]);
    if (!file) return res.status(404).json({ error: 'File not found' });

    if (req.fileAuth) {
      if (file.tenant_id && req.fileAuth.tenantId && file.tenant_id !== req.fileAuth.tenantId) {
        return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
      }
    } else if (file.tenant_id && !req.isSuperAdmin && file.tenant_id !== req.tenantId) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
    }

    if (file.storage_provider === 's3') {
      const signedUrl = await getSignedViewUrl(file, 3600, req.user?.id || null);
      return res.redirect(signedUrl);
    }

    const filePath = resolveLocalFilePath(file);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found on storage disk' });
    }

    streamFileWithRange(req, res, filePath, file.mime_type || 'video/mp4', file.original_name);
  })
);

// GET /api/files/:id/view — secure authenticated/signed inline file viewer with range support for media
router.get(
  '/:id/view',
  fileViewAuth,
  asyncHandler(async (req, res) => {
    const file = await one('SELECT * FROM files WHERE id = $1', [req.params.id]);
    if (!file) return res.status(404).json({ error: 'File not found' });

    // Multi-tenant authorization check
    if (req.fileAuth) {
      if (file.tenant_id && req.fileAuth.tenantId && file.tenant_id !== req.fileAuth.tenantId) {
        return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
      }
    } else if (file.tenant_id && !req.isSuperAdmin && file.tenant_id !== req.tenantId) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
    }

    if (file.storage_provider === 's3') {
      const signedUrl = await getSignedViewUrl(file, 300, req.user?.id || null);
      return res.redirect(signedUrl);
    }

    const filePath = resolveLocalFilePath(file);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found on storage disk' });
    }

    // If request contains Range header or file is video/audio, use streaming Range response
    if (req.headers.range || (file.mime_type && (file.mime_type.startsWith('video/') || file.mime_type.startsWith('audio/')))) {
      return streamFileWithRange(req, res, filePath, file.mime_type, file.original_name);
    }

    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.original_name)}"`);
    res.sendFile(path.resolve(filePath));
  })
);

// GET /api/files/:id/download — secure authenticated file download
router.get(
  '/:id/download',
  requirePermission('files:read'),
  asyncHandler(async (req, res) => {
    const file = await one('SELECT * FROM files WHERE id = $1', [req.params.id]);
    if (!file) return res.status(404).json({ error: 'File not found' });

    // Multi-tenant authorization check
    if (file.tenant_id && !req.isSuperAdmin && file.tenant_id !== req.tenantId) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
    }

    if (file.storage_provider === 's3') {
      const signedUrl = await getSignedViewUrl(file, 300, req.user.id);
      return res.redirect(signedUrl);
    }

    const filePath = resolveLocalFilePath(file);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found on storage disk' });
    }

    res.download(path.resolve(filePath), file.original_name);
  })
);

// GET /api/files/:id/signed-url — get short-lived signed URL for client access
router.get(
  '/:id/signed-url',
  requirePermission('files:read'),
  asyncHandler(async (req, res) => {
    const file = await one('SELECT * FROM files WHERE id = $1', [req.params.id]);
    if (!file) return res.status(404).json({ error: 'File not found' });

    // Multi-tenant authorization check
    if (file.tenant_id && !req.isSuperAdmin && file.tenant_id !== req.tenantId) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to this document' });
    }

    const signedUrl = await getSignedViewUrl(file, 3600, req.user.id);
    res.json({ ok: true, url: signedUrl, expires_in: 3600 });
  })
);

// DELETE /api/files/:id — remove record and delete from storage
router.delete(
  '/:id',
  requirePermission('files:delete'),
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
    await deleteStoredFile(file);
    res.json({ ok: true });
  })
);

// POST /api/files/avatar — single-file avatar upload; updates the current user
router.post(
  '/avatar',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    let uploaded;
    try {
      uploaded = await uploadFile({
        buffer: req.file.buffer,
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        entityType: 'user',
        entityId: req.user.id,
        tenantId: req.user.tenant_id,
        isPrivate: false
      });
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }
    const user = await one(
      `UPDATE users SET avatar_url = $1 WHERE id = $2
       RETURNING id, name, email, role, title, phone, avatar_url, active`,
      [uploaded.url, req.user.id]
    );
    res.json(user);
  })
);

export default router;
