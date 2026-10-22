import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, sseAuthRequired } from '../middleware/auth.js';
import { requireActiveSubscription } from '../middleware/subscription.js';
import { asyncHandler } from '../util/helpers.js';
import { registerClient, sendToUser } from '../services/sseService.js';
import { dispatchNotification } from '../services/notificationService.js';
import sseTicketService from '../services/sseTicketService.js';

const router = Router();

// GET /api/notifications/stream — real-time SSE push stream (supports single-use ticket or Bearer auth)
router.get('/stream', sseAuthRequired, requireActiveSubscription, (req, res) => {
  registerClient(req, res);
});

// Protect all standard notification endpoints with standard Bearer authRequired + requireActiveSubscription
router.use(authRequired, requireActiveSubscription);

// POST /api/notifications/stream-ticket — issue short-lived (60s), single-use ticket for SSE stream
router.post('/stream-ticket', (req, res) => {
  const ticketData = sseTicketService.createStreamTicket(req.user, req.tenantId);
  res.json(ticketData);
});

// POST /api/notifications/test-send — trigger test notification (dispatches via SSE + DB)
router.post(
  '/test-send',
  asyncHandler(async (req, res) => {
    const { title, body, type = 'info', link, metadata } = req.body;
    const notification = await dispatchNotification({
      userId: req.user.id,
      tenantId: req.tenantId,
      type,
      title: title || 'Test Real-Time Alert',
      body: body || 'Real-time alert delivery verified',
      link,
      metadata: metadata || {}
    });
    res.json({ ok: true, notification });
  })
);

// GET /api/notifications — current user's notifications
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const items = await many(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    const unread = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );
    res.json({ items, unread: unread.count });
  })
);

// PATCH /api/notifications/:id/read
router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await query('UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    const unread = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );
    sendToUser(req.user.id, 'unread_count', { unread: unread ? unread.count : 0 });
    res.json({ ok: true, unread: unread ? unread.count : 0 });
  })
);

// PATCH /api/notifications/read-all
router.patch(
  '/read-all',
  asyncHandler(async (req, res) => {
    await query('UPDATE notifications SET read = true WHERE user_id = $1', [req.user.id]);
    sendToUser(req.user.id, 'unread_count', { unread: 0 });
    res.json({ ok: true, unread: 0 });
  })
);

// GET /api/notifications/history — full notification history with filtering by category and timestamp
router.get(
  '/history',
  asyncHandler(async (req, res) => {
    const { category, time_range, search, read, limit = 100, offset = 0 } = req.query;

    const conds = ['user_id = $1'];
    const vals = [req.user.id];

    if (category && category !== 'all') {
      vals.push(category);
      // Support matching exact type or prefix (e.g. 'lead' matches 'lead', 'lead.assigned', etc.)
      conds.push(`(type = $${vals.length} OR type LIKE $${vals.length} || '.%' OR type LIKE $${vals.length} || '_%')`);
    }

    if (time_range === 'today') {
      conds.push(`created_at >= date_trunc('day', now())`);
    } else if (time_range === 'yesterday') {
      conds.push(`created_at >= date_trunc('day', now() - interval '1 day') AND created_at < date_trunc('day', now())`);
    } else if (time_range === 'week') {
      conds.push(`created_at >= now() - interval '7 days'`);
    } else if (time_range === 'month') {
      conds.push(`created_at >= now() - interval '30 days'`);
    }

    if (read === 'unread') {
      conds.push('read = false');
    } else if (read === 'read') {
      conds.push('read = true');
    }

    if (search && String(search).trim()) {
      vals.push(`%${String(search).trim()}%`);
      conds.push(`(title ILIKE $${vals.length} OR body ILIKE $${vals.length})`);
    }

    const whereClause = conds.join(' AND ');

    const countRes = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE ${whereClause}`,
      vals
    );
    const total = countRes ? countRes.count : 0;

    const limitNum = Math.min(Math.max(1, parseInt(limit, 10) || 50), 200);
    const offsetNum = Math.max(0, parseInt(offset, 10) || 0);

    vals.push(limitNum, offsetNum);
    const items = await many(
      `SELECT * FROM notifications WHERE ${whereClause} ORDER BY created_at DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals
    );

    // Summary counts by category for this user
    const categoryCounts = await many(
      `SELECT COALESCE(type, 'info') as category, COUNT(*)::int as count 
       FROM notifications WHERE user_id = $1 GROUP BY type ORDER BY count DESC`,
      [req.user.id]
    );

    // Summary count for unread
    const unreadCount = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );

    res.json({
      items,
      total,
      unread: unreadCount ? unreadCount.count : 0,
      categories: categoryCounts,
    });
  })
);

// POST /api/notifications/delete-batch — delete selected notifications
router.post(
  '/delete-batch',
  asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids array is required' });
    }

    const safeIds = ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
    if (safeIds.length === 0) {
      return res.status(400).json({ error: 'No valid notification IDs provided' });
    }

    const result = await query(
      `DELETE FROM notifications WHERE user_id = $1 AND id = ANY($2::int[])`,
      [req.user.id, safeIds]
    );

    const unread = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );
    sendToUser(req.user.id, 'unread_count', { unread: unread ? unread.count : 0 });

    res.json({ ok: true, deletedCount: result.rowCount, unread: unread ? unread.count : 0 });
  })
);

// DELETE /api/notifications/:id — delete a single notification
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const nid = Number(req.params.id);
    if (!Number.isInteger(nid)) {
      return res.status(400).json({ error: 'Invalid notification ID' });
    }

    await query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [nid, req.user.id]);

    const unread = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );
    sendToUser(req.user.id, 'unread_count', { unread: unread ? unread.count : 0 });

    res.json({ ok: true, unread: unread ? unread.count : 0 });
  })
);

// DELETE /api/notifications — delete all notifications (or read_only=true)
router.delete(
  '/',
  asyncHandler(async (req, res) => {
    const readOnly = req.query.read_only === 'true';
    let sql = 'DELETE FROM notifications WHERE user_id = $1';
    if (readOnly) {
      sql += ' AND read = true';
    }
    const result = await query(sql, [req.user.id]);

    const unread = await one(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
      [req.user.id]
    );
    sendToUser(req.user.id, 'unread_count', { unread: unread ? unread.count : 0 });

    res.json({ ok: true, deletedCount: result.rowCount, unread: unread ? unread.count : 0 });
  })
);

// Standard supported events
const SUPPORTED_EVENT_TYPES = [
  { key: 'lead.assigned', label: 'Lead assigned to me', defaultInApp: true, defaultEmail: true, defaultSms: true },
  { key: 'inquiry.received', label: 'New website inquiry received', defaultInApp: true, defaultEmail: true, defaultSms: false },
  { key: 'deal.stage_changed', label: 'Deal stage updated or closed won', defaultInApp: true, defaultEmail: true, defaultSms: false },
  { key: 'agency.applied', label: 'New agency application (Platform admin)', defaultInApp: true, defaultEmail: true, defaultSms: false },
  { key: 'agency.approved', label: 'Agency workspace approved', defaultInApp: true, defaultEmail: true, defaultSms: false },
  { key: 'maintenance.created', label: 'Maintenance request reported', defaultInApp: true, defaultEmail: true, defaultSms: true },
  { key: 'appointment.reminder', label: 'Appointment reminders', defaultInApp: true, defaultEmail: true, defaultSms: true },
];

// GET /api/notifications/preferences — get user channel preferences
router.get(
  '/preferences',
  asyncHandler(async (req, res) => {
    const rows = await many(
      `SELECT channel, event_type, enabled FROM notification_preferences WHERE user_id = $1`,
      [req.user.id]
    );
    const prefMap = {};
    for (const r of rows) {
      prefMap[`${r.channel}:${r.event_type}`] = r.enabled;
    }

    const channels = ['in_app', 'email', 'sms'];
    const preferences = SUPPORTED_EVENT_TYPES.map((evt) => {
      const channelPrefs = {};
      for (const ch of channels) {
        const key = `${ch}:${evt.key}`;
        if (prefMap[key] !== undefined) {
          channelPrefs[ch] = prefMap[key];
        } else {
          // Defaults
          if (ch === 'in_app') channelPrefs[ch] = evt.defaultInApp;
          else if (ch === 'email') channelPrefs[ch] = evt.defaultEmail;
          else if (ch === 'sms') channelPrefs[ch] = evt.defaultSms;
        }
      }
      return {
        event_type: evt.key,
        label: evt.label,
        channels: channelPrefs
      };
    });

    res.json({ preferences });
  })
);

// PUT /api/notifications/preferences — update user channel preferences
router.put(
  '/preferences',
  asyncHandler(async (req, res) => {
    const { updates } = req.body; // array of { channel, event_type, enabled }
    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: 'updates array is required' });
    }

    for (const item of updates) {
      const { channel, event_type, enabled } = item;
      if (!['in_app', 'email', 'sms'].includes(channel)) continue;
      if (!event_type) continue;

      await query(
        `INSERT INTO notification_preferences (user_id, tenant_id, channel, event_type, enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (user_id, channel, event_type)
         DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
        [req.user.id, req.tenantId || null, channel, event_type, Boolean(enabled)]
      );
    }

    res.json({ ok: true, message: 'Notification preferences updated successfully' });
  })
);

export default router;
