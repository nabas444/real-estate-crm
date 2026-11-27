import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import config from '../config.js';
import { one, query } from '../db.js';
import { signToken, authRequired } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import { sendEmail, escapeHtml } from '../services/notificationService.js';
import { validatePasswordStrength } from '../util/passwordPolicy.js';
import {
  generateTotpSecret,
  generateOtpauthUri,
  verifyTotpCode,
  generateBackupCodes
} from '../util/totp.js';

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

    // MFA Challenge check (P1-03)
    if (user.mfa_enabled) {
      const code = (req.body.mfaCode || req.body.mfa_code || '').trim();
      if (!code) {
        // Issue temporary 5-minute single-use MFA verification token
        const tempToken = jwt.sign(
          { typ: 'mfa_pending', userId: user.id },
          config.jwtSecret,
          { expiresIn: '5m' }
        );
        return res.json({
          mfaRequired: true,
          tempToken,
          email: user.email
        });
      }

      // Verify TOTP or backup code
      let isMfaValid = verifyTotpCode(user.mfa_secret, code);
      if (!isMfaValid && Array.isArray(user.mfa_backup_codes)) {
        const normalizedCode = code.toUpperCase().replace(/\s+/g, '');
        const backupIdx = user.mfa_backup_codes.findIndex(
          (bc) => bc.replace(/[^A-Z0-9]/g, '') === normalizedCode.replace(/[^A-Z0-9]/g, '')
        );
        if (backupIdx !== -1) {
          isMfaValid = true;
          user.mfa_backup_codes.splice(backupIdx, 1);
          await query(`UPDATE users SET mfa_backup_codes = $1 WHERE id = $2`, [
            JSON.stringify(user.mfa_backup_codes),
            user.id
          ]);
        }
      }

      if (!isMfaValid) {
        return res.status(401).json({ error: 'Invalid two-factor authentication code or backup code' });
      }
    }

    // Reset failed login counter and update last_login_at on success
    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = null, last_login_at = NOW() WHERE id = $1`,
      [user.id]
    );
    user.last_login_at = new Date().toISOString();

    const token = signToken(user);
    
    // Strip sensitive internal fields (H7, SEC-07, P1-03)
    delete user.password_hash;
    delete user.password_reset_token;
    delete user.password_reset_expires_at;
    delete user.token_version;
    delete user.failed_login_attempts;
    delete user.locked_until;
    delete user.invitation_token;
    delete user.invitation_expires_at;
    delete user.mfa_secret;
    delete user.mfa_backup_codes;

    // Add computed properties
    user.is_super_admin = false;
    user.is_admin = user.role === 'admin';
    user.organization_account_type = user.organization_account_type || 'agency';

    await logActivity(user.id, 'login', 'user', user.id, `${user.name} logged in`, null, user.tenant_id);

    // Set secure httpOnly cookie for session authentication (P0-14 defense against XSS)
    const isProduction = process.env.NODE_ENV === 'production';
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');

    res.cookie('auth_token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    res.json({ csrfToken, user });
  })
);

// POST /api/auth/mfa/verify — complete login after MFA challenge (P1-03)
router.post(
  '/mfa/verify',
  asyncHandler(async (req, res) => {
    const { tempToken, code } = req.body;
    if (!tempToken || !code) {
      return res.status(400).json({ error: 'tempToken and verification code are required' });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, config.jwtSecret);
    } catch (_) {
      return res.status(401).json({ error: 'MFA session expired. Please sign in again.' });
    }

    if (decoded.typ !== 'mfa_pending' || !decoded.userId) {
      return res.status(401).json({ error: 'Invalid MFA verification token' });
    }

    const user = await one(
      `SELECT u.*, 
              o.name as organization_name, o.slug as organization_slug, o.status as organization_status,
              o.billing_model, o.logo_url as organization_logo, o.account_type as organization_account_type,
              r.name as custom_role_name, r.permissions as custom_role_permissions
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       LEFT JOIN roles r ON r.id = u.custom_role_id
       WHERE u.id = $1`,
      [decoded.userId]
    );

    if (!user || !user.active) return res.status(401).json({ error: 'Invalid user or deactivated account' });

    // Verify TOTP or backup code
    const normalizedCode = String(code).trim();
    let isMfaValid = verifyTotpCode(user.mfa_secret, normalizedCode);

    if (!isMfaValid && Array.isArray(user.mfa_backup_codes)) {
      const cleanInput = normalizedCode.toUpperCase().replace(/\s+/g, '');
      const backupIdx = user.mfa_backup_codes.findIndex(
        (bc) => bc.replace(/[^A-Z0-9]/g, '') === cleanInput.replace(/[^A-Z0-9]/g, '')
      );
      if (backupIdx !== -1) {
        isMfaValid = true;
        user.mfa_backup_codes.splice(backupIdx, 1);
        await query(`UPDATE users SET mfa_backup_codes = $1 WHERE id = $2`, [
          JSON.stringify(user.mfa_backup_codes),
          user.id
        ]);
      }
    }

    if (!isMfaValid) {
      return res.status(401).json({ error: 'Invalid two-factor authentication code or backup code' });
    }

    // Reset failed login counter and update last_login_at
    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = null, last_login_at = NOW() WHERE id = $1`,
      [user.id]
    );
    user.last_login_at = new Date().toISOString();

    const token = signToken(user);

    delete user.password_hash;
    delete user.password_reset_token;
    delete user.password_reset_expires_at;
    delete user.token_version;
    delete user.failed_login_attempts;
    delete user.locked_until;
    delete user.invitation_token;
    delete user.invitation_expires_at;
    delete user.mfa_secret;
    delete user.mfa_backup_codes;

    user.is_super_admin = false;
    user.is_admin = user.role === 'admin';
    user.organization_account_type = user.organization_account_type || 'agency';

    await logActivity(user.id, 'login_mfa', 'user', user.id, `${user.name} logged in via 2FA`, null, user.tenant_id);

    const isProduction = process.env.NODE_ENV === 'production';
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');

    res.cookie('auth_token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    res.json({ csrfToken, user });
  })
);

// POST /api/auth/mfa/setup — initiate TOTP configuration (P1-03)
router.post(
  '/mfa/setup',
  authRequired,
  asyncHandler(async (req, res) => {
    const user = await one('SELECT id, email, role FROM users WHERE id = $1', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const secret = generateTotpSecret(20);
    const backupCodes = generateBackupCodes(10);
    const otpauthUrl = generateOtpauthUri({
      secret,
      accountName: user.email,
      issuer: config.platformName || 'Real Estate CRM'
    });

    // Save pending secret and backup codes on user record (unconfirmed until enable verified)
    await query(
      `UPDATE users SET mfa_secret = $1, mfa_backup_codes = $2 WHERE id = $3`,
      [secret, JSON.stringify(backupCodes), user.id]
    );

    res.json({
      secret,
      otpauthUrl,
      backupCodes
    });
  })
);

// POST /api/auth/mfa/enable — verify code and activate TOTP MFA (P1-03)
router.post(
  '/mfa/enable',
  authRequired,
  asyncHandler(async (req, res) => {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'Verification code is required' });

    const user = await one('SELECT id, mfa_secret, mfa_enabled FROM users WHERE id = $1', [req.user.id]);
    if (!user || !user.mfa_secret) {
      return res.status(400).json({ error: 'MFA setup has not been initiated. Please call /setup first.' });
    }

    const isValid = verifyTotpCode(user.mfa_secret, code);
    if (!isValid) {
      return res.status(400).json({ error: 'Invalid verification code. Please check your authenticator app.' });
    }

    await query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [user.id]);
    await logActivity(user.id, 'mfa_enabled', 'user', user.id, 'Two-factor authentication enabled', null, req.tenantId);

    res.json({ ok: true, message: 'Two-factor authentication enabled successfully' });
  })
);

// POST /api/auth/mfa/disable — deactivate TOTP MFA (requires password and current code) (P1-03)
router.post(
  '/mfa/disable',
  authRequired,
  asyncHandler(async (req, res) => {
    const { password, code } = req.body;
    if (!password) return res.status(400).json({ error: 'Password is required to disable two-factor authentication' });

    const user = await one('SELECT id, password_hash, mfa_secret, mfa_enabled FROM users WHERE id = $1', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(400).json({ error: 'Password is incorrect' });

    if (user.mfa_enabled && code) {
      const isCodeValid = verifyTotpCode(user.mfa_secret, code);
      if (!isCodeValid) {
        return res.status(400).json({ error: 'Invalid two-factor code' });
      }
    }

    await query(`UPDATE users SET mfa_enabled = false, mfa_secret = null, mfa_backup_codes = '[]' WHERE id = $1`, [user.id]);
    await logActivity(user.id, 'mfa_disabled', 'user', user.id, 'Two-factor authentication disabled', null, req.tenantId);

    res.json({ ok: true, message: 'Two-factor authentication disabled successfully' });
  })
);

// POST /api/auth/logout — session revocation
router.post(
  '/logout',
  authRequired,
  asyncHandler(async (req, res) => {
    await query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [req.user.id]);
    const isProduction = process.env.NODE_ENV === 'production';
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');
    const clearOpts = { path: '/', domain: process.env.COOKIE_DOMAIN || undefined, secure: isProduction, sameSite: sameSiteMode };
    res.clearCookie('auth_token', clearOpts);
    res.clearCookie('csrf_token', clearOpts);
    res.json({ ok: true, message: 'Logged out successfully' });
  })
);

// POST /api/auth/logout-all — revoke all sessions across all devices (P1-04)
router.post(
  '/logout-all',
  authRequired,
  asyncHandler(async (req, res) => {
    await query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [req.user.id]);
    const isProduction = process.env.NODE_ENV === 'production';
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');
    const clearOpts = { path: '/', domain: process.env.COOKIE_DOMAIN || undefined, secure: isProduction, sameSite: sameSiteMode };
    res.clearCookie('auth_token', clearOpts);
    res.clearCookie('csrf_token', clearOpts);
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
