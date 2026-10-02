import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, sseAuthRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import { registerClient, sendToUser } from '../services/sseService.js';
import { dispatchNotification } from '../services/notificationService.js';

const router = Router();

// GET /api/notifications/stream — real-time SSE push stream (supports query token for browser EventSource)
router.get('/stream', sseAuthRequired, (req, res) => {
  registerClient(req, res);
});

// Protect all standard notification endpoints with standard Bearer authRequired
router.use(authRequired);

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
