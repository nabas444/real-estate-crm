import { query } from '../db.js';
import { dispatchNotification } from '../services/notificationService.js';

/** Wrap an async route so thrown errors reach the Express error handler. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Record an entry in the audit/activity log. Never throws.
 * Supports:
 *   1. Object signature: logActivity({ userId, action, entityType, entityId, description, meta, tenantId })
 *   2. Express req signature: logActivity(req, action, entityType, entityId, description, meta, tenantId)
 *   3. Positional signature: logActivity(userId, action, entityType, entityId, description, meta, tenantId)
 */
export async function logActivity(userIdOrObj, action, entityType, entityId, description, meta = null, tenantId = null) {
  try {
    let uId = userIdOrObj;
    let act = action;
    let eType = entityType;
    let eId = entityId;
    let desc = description;
    let m = meta;
    let tid = tenantId;

    if (userIdOrObj && typeof userIdOrObj === 'object') {
      if (userIdOrObj.user || userIdOrObj.headers) {
        // Express req object
        const req = userIdOrObj;
        uId = req.user?.id || null;
        tid = tid || req.tenantId || req.user?.tenant_id || null;

        // If action was executed under super-admin tenant simulation, log both actor and target tenant (P0-18)
        if (req.isSuperAdmin && req.tenantId && Number(req.tenantId) !== Number(req.user?.tenant_id)) {
          m = {
            ...(typeof m === 'object' && m !== null ? m : {}),
            simulation: true,
            actor_user_id: req.user.id,
            actor_email: req.user.email,
            target_tenant_id: req.tenantId
          };
        }
      } else {
        // Options object
        uId = userIdOrObj.userId !== undefined ? userIdOrObj.userId : (userIdOrObj.user_id !== undefined ? userIdOrObj.user_id : null);
        act = userIdOrObj.action;
        eType = userIdOrObj.entityType || userIdOrObj.entity_type || null;
        eId = userIdOrObj.entityId || userIdOrObj.entity_id || null;
        desc = userIdOrObj.description || null;
        m = userIdOrObj.meta !== undefined ? userIdOrObj.meta : null;
        tid = userIdOrObj.tenantId || userIdOrObj.tenant_id || null;

        if (userIdOrObj.simulatedBy) {
          m = {
            ...(typeof m === 'object' && m !== null ? m : {}),
            simulation: true,
            actor_user_id: userIdOrObj.simulatedBy,
            target_tenant_id: tid
          };
        }
      }
    }

    if (!tid && uId) {
      const u = await query('SELECT tenant_id FROM users WHERE id = $1', [uId]);
      if (u.rows.length > 0) tid = u.rows[0].tenant_id;
    }

    await query(
      `INSERT INTO activities (user_id, action, entity_type, entity_id, description, meta, tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [uId || null, act || null, eType || null, eId || null, desc || null, m, tid || null]
    );
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

/**
 * Create a notification for a user. Supports both typed object and positional signatures.
 * @param {Object|number} optsOrUserId - Options object or user ID integer
 * @param {number} [optsOrUserId.userId]
 * @param {string} [optsOrUserId.type]
 * @param {string} [optsOrUserId.title]
 * @param {string} [optsOrUserId.body]
 * @param {string} [optsOrUserId.link]
 * @param {number} [optsOrUserId.tenantId]
 * @param {string} [type]
 * @param {string} [title]
 * @param {string} [body]
 * @param {string} [link]
 * @param {number} [tenantId]
 */
export async function notify(optsOrUserId, type, title, body, link, tenantId) {
  try {
    let uId = optsOrUserId;
    let t = type;
    let tit = title;
    let b = body;
    let l = link;
    let tid = tenantId;
    let meta = {};

    if (optsOrUserId && typeof optsOrUserId === 'object') {
      uId = optsOrUserId.userId;
      t = optsOrUserId.type;
      tit = optsOrUserId.title;
      b = optsOrUserId.body;
      l = optsOrUserId.link;
      tid = optsOrUserId.tenantId;
      meta = optsOrUserId.metadata || {};
    }

    return await dispatchNotification({
      userId: uId,
      type: t || 'info',
      title: tit,
      body: b,
      link: l,
      tenantId: tid,
      metadata: meta
    });
  } catch (err) {
    console.error('Failed to dispatch notification:', err.message);
  }
}

/**
 * Reject unknown fields in update payloads (P1-09)
 */
export function assertAllowedFields(fields, allowed) {
  if (!fields || typeof fields !== 'object' || !Array.isArray(allowed)) return;
  const unknown = Object.keys(fields).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) {
    const err = new Error(`Unknown or unpermitted field(s): ${unknown.join(', ')}`);
    err.status = 400;
    throw err;
  }
}

/**
 * Build a dynamic UPDATE SET clause from an object of allowed fields.
 * Returns { clause, values, nextIndex }. Skips undefined values.
 * Supports strict rejection of unpermitted fields via options.rejectUnknown (P1-09).
 */
export function buildUpdate(fields, allowed, startIndex = 1, options = {}) {
  const allowList = Array.isArray(allowed) ? allowed : Object.keys(fields || {});
  
  if (options.strict || options.rejectUnknown) {
    assertAllowedFields(fields, allowList);
  }

  const sets = [];
  const values = [];
  let i = startIndex;
  for (const key of allowList) {
    if (fields && fields[key] !== undefined) {
      sets.push(`${key} = $${i}`);
      values.push(fields[key] === '' ? null : fields[key]);
      i += 1;
    }
  }
  return { clause: sets.join(', '), values, nextIndex: i };
}
