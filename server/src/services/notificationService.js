import { Resend } from 'resend';
import config from '../config.js';
import { query, one, many } from '../db.js';
import { sendToUser } from './sseService.js';

const resend = config.resendApiKey ? new Resend(config.resendApiKey) : null;

/**
 * Base email layout with modern styling, branding, and responsive typography
 */
function renderEmailTemplate({ title, preheader, bodyHtml, actionUrl, actionText, orgName = 'NATSTONE HOMES' }) {
  const brandName = orgName || 'NATSTONE HOMES';
  const actionButton = actionUrl && actionText ? `
    <table border="0" cellpadding="0" cellspacing="0" class="btn" style="border-collapse: separate; mso-table-lspace: 0pt; mso-table-rspace: 0pt; width: 100%; box-sizing: border-box; min-width: 100% !important;" width="100%">
      <tbody>
        <tr>
          <td align="center" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; vertical-align: top; padding-bottom: 20px;" valign="top">
            <table border="0" cellpadding="0" cellspacing="0" style="border-collapse: separate; mso-table-lspace: 0pt; mso-table-rspace: 0pt; width: auto;">
              <tbody>
                <tr>
                  <td style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; vertical-align: top; border-radius: 6px; text-align: center; background-color: #0284c7;" valign="top" align="center" bgcolor="#0284c7">
                    <a href="${actionUrl}" target="_blank" style="display: inline-block; color: #ffffff; background-color: #0284c7; border: solid 1px #0284c7; border-radius: 6px; box-sizing: border-box; cursor: pointer; text-decoration: none; font-size: 14px; font-weight: 600; margin: 0; padding: 12px 26px; border-color: #0284c7;">${actionText}</a>
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>` : '';

  return `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <title>${title}</title>
    <style>
      body { background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; font-size: 15px; line-height: 1.6; margin: 0; padding: 0; -ms-text-size-adjust: 100%; -webkit-text-size-adjust: 100%; }
      .container { display: block; margin: 0 auto !important; max-width: 580px; padding: 24px 16px; width: 580px; }
      .content { box-sizing: border-box; display: block; margin: 0 auto; max-width: 580px; padding: 10px; }
      .main { background: #ffffff; border-radius: 8px; width: 100%; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.05); }
      .wrapper { box-sizing: border-box; padding: 32px 28px; }
      .header { padding: 20px 0 12px; text-align: center; }
      .brand { font-size: 18px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; text-decoration: none; }
      .footer { clear: both; margin-top: 20px; text-align: center; width: 100%; }
      .footer td, .footer p, .footer span, .footer a { color: #94a3b8; font-size: 12px; text-align: center; }
      h1, h2 { color: #0f172a; font-weight: 700; line-height: 1.3; margin: 0 0 18px; }
      h1 { font-size: 22px; }
      p { margin: 0 0 16px; color: #334155; font-size: 14px; }
      hr { border: 0; border-bottom: 1px solid #e2e8f0; margin: 24px 0; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <span class="brand">🏠 ${brandName}</span>
      </div>
      <table class="main" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td class="wrapper">
            <h1>${title}</h1>
            ${bodyHtml}
            ${actionButton}
          </td>
        </tr>
      </table>
      <div class="footer">
        <table border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td class="content-block">
              <span>This email was sent by ${brandName} Real Estate SaaS Platform.</span><br/>
              <span>You can adjust your notification settings in your profile preferences.</span>
            </td>
          </tr>
        </table>
      </div>
    </div>
  </body>
</html>`;
}

/**
 * Check whether a specific channel (in_app, email, sms) is enabled for a given user & event
 */
export async function isChannelEnabled(userId, channel, eventType) {
  if (!userId) return true; // Default to enabled for public / direct-addressed recipients
  try {
    const pref = await one(
      `SELECT enabled FROM notification_preferences WHERE user_id = $1 AND channel = $2 AND event_type = $3`,
      [userId, channel, eventType]
    );
    return pref ? pref.enabled : true; // Default true if no record exists
  } catch (err) {
    console.error('Failed to check notification preference:', err.message);
    return true;
  }
}

/**
 * Dispatch low-level email via Resend or log fallback
 */
export async function sendEmail({ to, subject, html, text }) {
  if (!to) return { ok: false, error: 'Recipient email is required' };

  if (resend) {
    try {
      const data = await resend.emails.send({
        from: config.emailFrom,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        text: text || subject
      });
      return { ok: true, data };
    } catch (err) {
      console.error('Resend email dispatch error:', err);
      return { ok: false, error: err.message };
    }
  } else {
    // Development / fallback mode when RESEND_API_KEY is not configured
    console.log(`\n📧 [EMAIL MOCK] To: ${to} | Subject: ${subject}`);
    return { ok: true, mocked: true };
  }
}

/**
 * Dispatch low-level SMS (or log fallback)
 */
export async function sendSms({ to, message }) {
  if (!to) return { ok: false, error: 'Recipient phone number is required' };
  // Log SMS delivery in East Africa / global gateway stub
  console.log(`📱 [SMS DISPATCH] To: ${to} | Body: "${message}"`);
  return { ok: true, mocked: true };
}

/**
 * Central Notification Fan-Out:
 * 1. Writes in-app notification row (notifications table)
 * 2. Checks user preferences for email & SMS
 * 3. Fans out to external channels automatically
 */
export async function dispatchNotification({
  userId,
  type = 'info',
  title,
  body,
  link,
  tenantId = null,
  recipientEmail = null,
  recipientPhone = null,
  recipientName = null
}) {
  let createdNotification = null;

  // 1. In-app notification write
  try {
    if (userId) {
      const shouldWriteInApp = await isChannelEnabled(userId, 'in_app', type);
      if (shouldWriteInApp) {
        createdNotification = await one(
          `INSERT INTO notifications (user_id, type, title, body, link, tenant_id)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [userId, type, title, body || null, link || null, tenantId]
        );

        // Real-time instant push via Server-Sent Events
        try {
          const unreadRow = await one(
            `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false`,
            [userId]
          );
          sendToUser(userId, 'notification', {
            notification: createdNotification,
            unread: unreadRow ? unreadRow.count : 1
          });
        } catch (sseErr) {
          console.error('Failed to push notification via SSE:', sseErr.message);
        }
      }
    }
  } catch (err) {
    console.error('Failed to create in-app notification:', err.message);
  }

  // 2. Fetch user details if needed for email / phone
  let email = recipientEmail;
  let phone = recipientPhone;
  let name = recipientName;

  if (userId && (!email || !phone || !name)) {
    try {
      const user = await one('SELECT name, email, phone FROM users WHERE id = $1', [userId]);
      if (user) {
        email = email || user.email;
        phone = phone || user.phone;
        name = name || user.name;
      }
    } catch (e) {
      console.error('Failed to query recipient user details:', e.message);
    }
  }

  // 3. Email fan-out
  if (email) {
    const emailEnabled = await isChannelEnabled(userId, 'email', type);
    if (emailEnabled) {
      const fullUrl = link ? `${config.clientUrl}${link.startsWith('/') ? '' : '/'}${link}` : null;
      const html = renderEmailTemplate({
        title,
        bodyHtml: `<p>Hello ${name || 'there'},</p><p>${body || title}</p>`,
        actionUrl: fullUrl,
        actionText: fullUrl ? 'View Details in CRM' : null
      });

      sendEmail({
        to: email,
        subject: `[CRM] ${title}`,
        html,
        text: `${title}\n\n${body || ''}\n\n${fullUrl || ''}`
      }).catch((e) => console.error('Email fanout failure:', e.message));
    }
  }

  // 4. SMS fan-out (for urgent notifications e.g. lead assignment, appointments)
  if (phone) {
    const isUrgent = ['lead', 'appointment', 'maintenance'].includes(type);
    if (isUrgent) {
      const smsEnabled = await isChannelEnabled(userId, 'sms', type);
      if (smsEnabled) {
        const smsMessage = `[CRM Alert] ${title}: ${body ? body.slice(0, 100) : ''}`;
        sendSms({ to: phone, message: smsMessage }).catch((e) => console.error('SMS fanout failure:', e.message));
      }
    }
  }

  return createdNotification;
}

// ── Transactional Email Helpers ─────────────────────────────────────────────

/**
 * Send Welcome / Invite email to new staff member with credentials
 */
export async function sendStaffWelcomeEmail({ to, name, role, temporaryPassword, orgName }) {
  const loginUrl = `${config.clientUrl}/login`;
  const bodyHtml = `
    <p>Welcome to <strong>${orgName || 'our agency'}</strong>! Your account has been provisioned on our Real Estate CRM platform.</p>
    <div style="background: #f1f5f9; padding: 14px 18px; border-radius: 6px; margin: 18px 0;">
      <p style="margin: 0 0 6px;"><strong>Role:</strong> ${role.toUpperCase()}</p>
      <p style="margin: 0 0 6px;"><strong>Email:</strong> ${to}</p>
      ${temporaryPassword ? `<p style="margin: 0;"><strong>Temporary Password:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${temporaryPassword}</code></p>` : ''}
    </div>
    <p>Please log in and update your password immediately to secure your workspace.</p>
  `;

  const html = renderEmailTemplate({
    title: 'Your Account Has Been Created',
    bodyHtml,
    actionUrl: loginUrl,
    actionText: 'Log In to Workspace',
    orgName
  });

  return sendEmail({
    to,
    subject: `Welcome to ${orgName || 'Real Estate CRM'} — Your Account Details`,
    html,
    text: `Welcome to ${orgName}!\n\nEmail: ${to}\nTemporary Password: ${temporaryPassword || '(Provided during setup)'}\n\nLogin: ${loginUrl}`
  });
}

/**
 * Send Lead Inquiry Confirmation to prospective client
 */
export async function sendClientInquiryConfirmation({ to, name, propertyTitle, refCode }) {
  const bodyHtml = `
    <p>Thank you for reaching out to NATSTONE HOMES.</p>
    <p>We have received your inquiry regarding <strong>${propertyTitle || 'our featured listings'}</strong>${refCode ? ` (Ref: ${refCode})` : ''}.</p>
    <p>One of our dedicated licensed real estate agents will review your request and get in touch with you shortly.</p>
    <hr/>
    <p style="color: #64748b; font-size: 13px;">If you have any urgent questions, you can reply directly to this email.</p>
  `;

  const html = renderEmailTemplate({
    title: 'We Received Your Inquiry',
    bodyHtml,
    actionUrl: config.clientUrl,
    actionText: 'Browse More Properties',
    orgName: 'NATSTONE HOMES'
  });

  return sendEmail({
    to,
    subject: `We Received Your Inquiry — NATSTONE HOMES${refCode ? ` [${refCode}]` : ''}`,
    html,
    text: `Hello ${name},\n\nWe have received your inquiry for ${propertyTitle || 'listings'}. An agent will contact you shortly.`
  });
}

/**
 * Send Agency Application Received Email to applicant
 */
export async function sendAgencyApplicationReceivedEmail({ to, agencyName, applicantName }) {
  const bodyHtml = `
    <p>Dear ${applicantName || 'Applicant'},</p>
    <p>Thank you for applying to host your real estate operations on the NATSTONE HOMES SaaS platform!</p>
    <p>Your application for <strong>${agencyName}</strong> has been registered with status <strong style="color: #d97706;">PROSPECT</strong>.</p>
    <p>Our platform administrators are currently reviewing your brokerage credentials. You will receive an immediate notification once your dedicated workspace has been verified and activated.</p>
  `;

  const html = renderEmailTemplate({
    title: 'Application Received & Under Review',
    bodyHtml,
    actionUrl: null,
    actionText: null,
    orgName: 'NATSTONE HOMES Platform'
  });

  return sendEmail({
    to,
    subject: `Application Received: ${agencyName} Workspace Onboarding`,
    html,
    text: `Your application for ${agencyName} has been received and is under review by platform administrators.`
  });
}

/**
 * Send Agency Approval Notification with Login Link
 */
export async function sendAgencyApprovedEmail({ to, agencyName }) {
  const loginUrl = `${config.clientUrl}/login`;
  const bodyHtml = `
    <p>Congratulations!</p>
    <p>Your workspace application for <strong>${agencyName}</strong> has been <strong>approved</strong> by the platform administrators!</p>
    <p>Your multi-tenant brokerage account, custom branding portal, and agent roster are now fully active.</p>
  `;

  const html = renderEmailTemplate({
    title: '🎉 Your Agency Account is Approved!',
    bodyHtml,
    actionUrl: loginUrl,
    actionText: 'Access Your Agency Dashboard',
    orgName: 'NATSTONE HOMES Platform'
  });

  return sendEmail({
    to,
    subject: `🎉 Approved: ${agencyName} Workspace is Now Live!`,
    html,
    text: `Congratulations! Your agency workspace for ${agencyName} has been approved. Access your dashboard at ${loginUrl}`
  });
}

/**
 * Send Magic Link Email for Client Portal Access
 */
export async function sendMagicLinkEmail({ to, clientName, verifyUrl, orgName }) {
  const brandName = orgName || 'NATSTONE HOMES';
  const bodyHtml = `
    <p>Hello ${clientName || 'Valued Client'},</p>
    <p>You requested access to your secure client portal with <strong>${brandName}</strong>.</p>
    <p>Click the button below to sign in instantly without needing a password:</p>
  `;

  const html = renderEmailTemplate({
    title: 'Sign In to Your Client Portal',
    bodyHtml,
    actionUrl: verifyUrl,
    actionText: 'Open Client Portal',
    orgName: brandName
  });

  return sendEmail({
    to,
    subject: `🔑 Sign in to your Client Portal — ${brandName}`,
    html,
    text: `Access your client portal by opening this link: ${verifyUrl}`
  });
}

/**
 * Send Property Alert Email for Matched Saved Searches
 */
export async function sendPropertyAlertEmail({ to, searchName, propertyTitle, propertyPrice, currency = 'ETB', propertyLocation, propertyUrl, orgName }) {
  const brandName = orgName || 'NATSTONE HOMES';
  const formattedPrice = Number(propertyPrice).toLocaleString();
  const bodyHtml = `
    <p>Great news! A new listing matching your saved alert <strong>"${searchName}"</strong> has just been published:</p>
    <div style="background-color: #f1f5f9; padding: 18px; border-radius: 8px; margin: 20px 0; border: 1px solid #e2e8f0;">
      <h3 style="margin: 0 0 8px; color: #0f172a; font-size: 17px;">${propertyTitle}</h3>
      <p style="margin: 0 0 6px; font-weight: 700; color: #0284c7; font-size: 16px;">${currency} ${formattedPrice}</p>
      <p style="margin: 0; color: #64748b; font-size: 13px;">📍 ${propertyLocation}</p>
    </div>
    <p>Click below to view full photos, floor plans, and schedule a private viewing:</p>
  `;

  const html = renderEmailTemplate({
    title: 'New Property Alert Match',
    bodyHtml,
    actionUrl: propertyUrl,
    actionText: 'View Property Details',
    orgName: brandName
  });

  return sendEmail({
    to,
    subject: `🏡 New Listing Match: ${propertyTitle} — ${brandName}`,
    html,
    text: `New listing matching your search "${searchName}": ${propertyTitle} (${currency} ${formattedPrice}). View it here: ${propertyUrl}`
  });
}

export const notificationService = {
  isChannelEnabled,
  sendEmail,
  sendSms,
  dispatchNotification,
  sendStaffWelcomeEmail,
  sendClientInquiryConfirmation,
  sendAgencyApplicationReceivedEmail,
  sendAgencyApprovedEmail,
  sendMagicLinkEmail,
  sendPropertyAlertEmail
};

export default notificationService;

