import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import config from '../config.js';
import { one, query } from '../db.js';
import { signToken, authRequired } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import { sendEmail, escapeHtml } from '../services/notificationService.js';
import { validatePasswordStrength } from '../util/passwordPolicy.js';

const router = Router();

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password, _hp } = req.body;
    // Honeypot bot protection
    if (_hp) return res.status(400).json({ error: 'Invalid submission' });
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const normalizedEmail = (email || '').trim().toLowerCase();

    const user = await one(
      `SELECT u.*, 
              o.name as organization_name, o.slug as organization_slug, o.status as organization_status,
              o.billing_model, o.logo_url as organization_logo, o.account_type as organization_account_type,
              r.name as custom_role_name, r.permissions as custom_role_permissions
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       LEFT JOIN roles r ON r.id = u.custom_role_id
       WHERE lower(u.email) = $1`,
      [normalizedEmail]
    );

    if (!user || !user.active) return res.status(401).json({ error: 'Invalid credentials' });

    // Account lockout check (5 consecutive failed attempts locks account for 15 minutes)
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const remainingMinutes = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(429).json({
        error: `Account is temporarily locked due to consecutive failed login attempts. Please try again in ${remainingMinutes} minute(s) or reset your password.`
      });
    }

    if (user.role !== 'super_admin' && user.tenant_id && ['suspended', 'cancelled', 'expired'].includes(user.organization_status)) {
      return res.status(403).json({
        error: `Your agency account is ${user.organization_status}. Please contact platform administration.`,
        code: user.organization_status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (user.organization_status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
      });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      const failedAttempts = (user.failed_login_attempts || 0) + 1;
      const isLocked = failedAttempts >= 5;
      const lockedUntil = isLocked ? new Date(Date.now() + 15 * 60 * 1000) : null;

      await query(
        `UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3`,
        [failedAttempts, lockedUntil, user.id]
      );

      if (isLocked) {
        return res.status(429).json({
          error: 'Account locked due to 5 consecutive failed login attempts. Please try again in 15 minutes or reset your password.'
        });
      }
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Reset failed login counter and update last_login_at on success
    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = null, last_login_at = NOW() WHERE id = $1`,
      [user.id]
    );
    user.last_login_at = new Date().toISOString();

    const token = signToken(user);
    
    // Strip sensitive internal fields (H7, SEC-07)
    delete user.password_hash;
    delete user.password_reset_token;
    delete user.password_reset_expires_at;
    delete user.token_version;
    delete user.failed_login_attempts;
    delete user.locked_until;
    delete user.invitation_token;
    delete user.invitation_expires_at;

    // Add computed properties
    user.is_super_admin = user.role === 'super_admin';
    user.is_admin = user.is_super_admin || user.role === 'admin';
    user.organization_account_type = user.organization_account_type || 'agency';

    await logActivity(user.id, 'login', 'user', user.id, `${user.name} logged in`, null, user.tenant_id);

    // Set secure httpOnly cookie for session authentication (P0-14 defense against XSS)
    const isProduction = process.env.NODE_ENV === 'production';
    const csrfToken = crypto.randomBytes(24).toString('hex');

    res.cookie('auth_token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    res.json({ token, csrfToken, user });
  })
);

// POST /api/auth/logout — session revocation
router.post(
  '/logout',
  authRequired,
  asyncHandler(async (req, res) => {
    await query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [req.user.id]);
    res.clearCookie('auth_token', { path: '/' });
    res.clearCookie('csrf_token', { path: '/' });
    res.json({ ok: true, message: 'Logged out successfully' });
  })
);

// POST /api/auth/logout-all — revoke all sessions across all devices (P1-04)
router.post(
  '/logout-all',
  authRequired,
  asyncHandler(async (req, res) => {
    await query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [req.user.id]);
    res.clearCookie('auth_token', { path: '/' });
    res.clearCookie('csrf_token', { path: '/' });
    await logActivity({
      userId: req.user.id,
      action: 'security.sessions_revoked_all',
      entityType: 'user',
      entityId: req.user.id,
      description: 'Logged out from all active sessions and devices',
      tenantId: req.user.tenant_id
    });
    res.json({ ok: true, message: 'All active sessions on all devices have been revoked' });
  })
);

// POST /api/auth/forgot-password — initiate password recovery
router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email, _hp } = req.body;
    // Honeypot bot protection
    if (_hp) {
      return res.json({ ok: true, message: 'If an account exists with that email, a password reset link has been dispatched.' });
    }
    if (!email) return res.status(400).json({ error: 'Email address is required' });

    const user = await one(`SELECT id, name, email FROM users WHERE lower(email) = lower($1) AND active = true`, [email]);
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour expiration

      await query(
        `UPDATE users SET password_reset_token = $1, password_reset_expires_at = $2 WHERE id = $3`,
        [tokenHash, expiresAt, user.id]
      );

      const resetUrl = `${config.clientUrl}/reset-password?token=${resetToken}&email=${encodeURIComponent(user.email)}`;
      await sendEmail({
        to: user.email,
        subject: 'Reset Your Password — Real Estate CRM',
        html: `
          <p>Hello ${escapeHtml(user.name)},</p>
          <p>We received a request to reset your password for your Real Estate CRM account.</p>
          <p style="margin: 24px 0;">
            <a href="${resetUrl}" style="background-color: #0284c7; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;">
              Reset Password
            </a>
          </p>
          <p style="color: #64748b; font-size: 13px;">This link will expire in 1 hour. If you did not request a password reset, you can safely ignore this email.</p>
        `,
        text: `Reset your password by opening the following link: ${resetUrl}`
      }).catch((e) => console.error('Password reset email dispatch failure:', e.message));
    }

    // Always respond with success to prevent user enumeration
    res.json({ ok: true, message: 'If an account exists with that email, a password reset link has been dispatched.' });
  })
);

// POST /api/auth/reset-password — complete password recovery
router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, new_password, _hp } = req.body;
    if (_hp) return res.status(400).json({ error: 'Invalid submission' });
    if (!token || !new_password) return res.status(400).json({ error: 'Token and new password are required' });
    const pwCheck = validatePasswordStrength(new_password);
    if (!pwCheck.valid) return res.status(400).json({ error: pwCheck.error });

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await one(
      `SELECT id, name, email FROM users
       WHERE password_reset_token = $1
         AND password_reset_expires_at > now()
         AND active = true`,
      [tokenHash]
    );

    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired password reset link. Please request a new one.' });
    }

    const hash = await bcrypt.hash(new_password, 10);
    await query(
      `UPDATE users SET
         password_hash = $1,
         password_reset_token = null,
         password_reset_expires_at = null,
         failed_login_attempts = 0,
         locked_until = null,
         token_version = token_version + 1
       WHERE id = $2`,
      [hash, user.id]
    );

    await logActivity(user.id, 'password_reset', 'user', user.id, `${user.name} reset their password`, null, null);
    res.json({ ok: true, message: 'Password has been reset successfully. Please sign in with your new password.' });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  authRequired,
  asyncHandler(async (req, res) => {
    const safeUser = { ...req.user };
    delete safeUser.token_version;
    delete safeUser.locked_until;
    delete safeUser.password_reset_token;
    delete safeUser.password_reset_expires_at;
    delete safeUser.failed_login_attempts;
    delete safeUser.invitation_token;
    delete safeUser.invitation_expires_at;
    res.json(safeUser);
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
    if (!new_password) return res.status(400).json({ error: 'New password is required' });
    const pwCheck = validatePasswordStrength(new_password);
    if (!pwCheck.valid) return res.status(400).json({ error: pwCheck.error });

    const user = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const ok = await bcrypt.compare(current_password || '', user.password_hash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });

    const hash = await bcrypt.hash(new_password, 10);
    // Invalidate all other active sessions upon password change
    await query(`UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2`, [hash, req.user.id]);
    res.json({ ok: true, message: 'Password changed successfully' });
  })
);

export default router;
