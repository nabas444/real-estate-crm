import { query } from '../db.js';

/** Wrap an async route so thrown errors reach the Express error handler. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Record an entry in the audit/activity log. Never throws. */
export async function logActivity(userId, action, entityType, entityId, description, meta = null, tenantId = null) {
  try {
    let tid = tenantId;
    if (!tid && userId) {
      const u = await query('SELECT tenant_id FROM users WHERE id = $1', [userId]);
      if (u.rows.length > 0) tid = u.rows[0].tenant_id;
    }
    await query(
      `INSERT INTO activities (user_id, action, entity_type, entity_id, description, meta, tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [userId || null, action, entityType || null, entityId || null, description || null, meta, tid || null]
    );
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

/** Create a notification for a user. Never throws. */
export async function notify(userId, type, title, body, link) {
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)`,
      [userId, type, title, body || null, link || null]
    );
  } catch (err) {
    console.error('Failed to create notification:', err.message);
  }
}

/**
 * Build a dynamic UPDATE SET clause from an object of allowed fields.
 * Returns { clause, values, nextIndex }. Skips undefined values.
 */
export function buildUpdate(fields, allowed, startIndex = 1) {
  const sets = [];
  const values = [];
  let i = startIndex;
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${i}`);
      values.push(fields[key] === '' ? null : fields[key]);
      i += 1;
    }
  }
  return { clause: sets.join(', '), values, nextIndex: i };
}
