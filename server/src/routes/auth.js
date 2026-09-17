import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, query } from '../db.js';
import { signToken, authRequired } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const user = await one(
      `SELECT u.*, 
              o.name as organization_name, o.slug as organization_slug, o.status as organization_status,
              o.billing_model, o.logo_url as organization_logo, o.account_type as organization_account_type,
              r.name as custom_role_name, r.permissions as custom_role_permissions
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       LEFT JOIN roles r ON r.id = u.custom_role_id
       WHERE lower(u.email) = lower($1)`,
      [email]
    );
    if (!user || !user.active) return res.status(401).json({ error: 'Invalid credentials' });

    if (user.role !== 'super_admin' && user.tenant_id && user.organization_status === 'suspended') {
      return res.status(403).json({ error: 'Your agency account has been suspended. Please contact platform administration.' });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const token = signToken(user);
    delete user.password_hash;
    
    // Add computed properties
    user.is_super_admin = user.role === 'super_admin';
    user.is_admin = user.is_super_admin || user.role === 'admin';
    user.organization_account_type = user.organization_account_type || 'agency';

    await logActivity(user.id, 'login', 'user', user.id, `${user.name} logged in`, null, user.tenant_id);
    res.json({ token, user });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  authRequired,
  asyncHandler(async (req, res) => {
    res.json(req.user);
  })
);

// PUT /api/auth/me  — update own profile
router.put(
  '/me',
  authRequired,
  asyncHandler(async (req, res) => {
    const { name, phone, title, avatar_url } = req.body;
    const user = await one(
      `UPDATE users SET
         name = COALESCE($1, name),
         phone = COALESCE($2, phone),
         title = COALESCE($3, title),
         avatar_url = COALESCE($4, avatar_url)
       WHERE id = $5
       RETURNING id, name, email, role, title, phone, avatar_url, active`,
      [name, phone, title, avatar_url, req.user.id]
    );
    res.json(user);
  })
);

// PUT /api/auth/password — change own password
router.put(
  '/password',
  authRequired,
  asyncHandler(async (req, res) => {
    const { current_password, new_password } = req.body;
    if (!new_password || new_password.length < 6)
      return res.status(400).json({ error: 'New password must be at least 6 characters' });

    const user = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const ok = await bcrypt.compare(current_password || '', user.password_hash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });

    const hash = await bcrypt.hash(new_password, 10);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    res.json({ ok: true });
  })
);

export default router;
