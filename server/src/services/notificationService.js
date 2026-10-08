import config from '../config.js';
import { query, one, many } from '../db.js';
import { sendToUser } from './sseService.js';
import emailUtil, { renderEmailTemplate, escapeHtml } from '../util/email.js';

export const sendEmail = (...args) => emailUtil.sendEmail(...args);
export { renderEmailTemplate, escapeHtml };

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
  recipientName = null,
  metadata = {}
}) {
  let createdNotification = null;

  // 1. In-app notification write
  try {
    if (userId) {
      const shouldWriteInApp = await isChannelEnabled(userId, 'in_app', type);
      if (shouldWriteInApp) {
        createdNotification = await one(
          `INSERT INTO notifications (user_id, type, title, body, link, tenant_id, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
          [userId, type, title, body || null, link || null, tenantId, JSON.stringify(metadata || {})]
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
export async function sendStaffWelcomeEmail({ to, name, role, setPasswordUrl, orgName }) {
  const loginUrl = `${config.clientUrl}/login`;
  const safeName = escapeHtml(name);
  const safeRole = escapeHtml(role || 'staff');
  const safeOrg = escapeHtml(orgName || 'our agency');
  const actionUrl = setPasswordUrl || loginUrl;
  const actionText = setPasswordUrl ? 'Set Your Password' : 'Log In to Workspace';

  const bodyHtml = `
    <p>Welcome to <strong>${safeOrg}</strong>! Your account has been provisioned on our Real Estate CRM platform.</p>
    <div style="background: #f1f5f9; padding: 14px 18px; border-radius: 6px; margin: 18px 0;">
      <p style="margin: 0 0 6px;"><strong>Role:</strong> ${safeRole.toUpperCase()}</p>
      <p style="margin: 0 0 6px;"><strong>Email:</strong> ${escapeHtml(to)}</p>
    </div>
    ${setPasswordUrl ? `
      <p>To access your workspace, please set your password using the secure link below:</p>
      <p style="margin: 16px 0;"><a href="${setPasswordUrl}" style="background: #0066ff; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">Set Your Password</a></p>
      <p style="color: #64748b; font-size: 13px;">This setup link will expire in 24 hours.</p>
    ` : `
      <p>Please log in and update your password immediately to secure your workspace.</p>
    `}
  `;

  const html = renderEmailTemplate({
    title: 'Your Account Has Been Created',
    bodyHtml,
    actionUrl,
    actionText,
    orgName
  });

  return sendEmail({
    to,
    subject: `Welcome to ${orgName || 'Real Estate CRM'} — Set Up Your Account`,
    html,
    text: `Welcome to ${orgName}!\n\nEmail: ${to}\nRole: ${safeRole.toUpperCase()}\n\n${setPasswordUrl ? `Set your password here: ${setPasswordUrl}` : `Log in at: ${loginUrl}`}`
  });
}

/**
 * Send Lead Inquiry Confirmation to prospective client
 */
export async function sendClientInquiryConfirmation({ to, name, propertyTitle, refCode }) {
  const safeName = escapeHtml(name || 'there');
  const safeTitle = escapeHtml(propertyTitle || 'our featured listings');
  const safeRef = escapeHtml(refCode);
  const bodyHtml = `
    <p>Thank you for reaching out to NATSTONE HOMES.</p>
    <p>We have received your inquiry regarding <strong>${safeTitle}</strong>${safeRef ? ` (Ref: ${safeRef})` : ''}.</p>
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
  const safeApplicant = escapeHtml(applicantName || 'Applicant');
  const safeAgency = escapeHtml(agencyName);
  const bodyHtml = `
    <p>Dear ${safeApplicant},</p>
    <p>Thank you for applying to host your real estate operations on the NATSTONE HOMES SaaS platform!</p>
    <p>Your application for <strong>${safeAgency}</strong> has been registered with status <strong style="color: #d97706;">PROSPECT</strong>.</p>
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
  const safeAgency = escapeHtml(agencyName);
  const bodyHtml = `
    <p>Congratulations!</p>
    <p>Your workspace application for <strong>${safeAgency}</strong> has been <strong>approved</strong> by the platform administrators!</p>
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
  const safeClient = escapeHtml(clientName || 'Valued Client');
  const bodyHtml = `
    <p>Hello ${safeClient},</p>
    <p>You requested access to your secure client portal with <strong>${escapeHtml(brandName)}</strong>.</p>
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
export async function sendPropertyAlertEmail({ to, searchName, propertyTitle, propertyPrice, currency = 'ETB', propertyLocation, propertyUrl, orgName, unsubscribeUrl }) {
  const brandName = orgName || 'NATSTONE HOMES';
  const safeSearch = escapeHtml(searchName);
  const safeTitle = escapeHtml(propertyTitle);
  const safeLoc = escapeHtml(propertyLocation);
  const safeCur = escapeHtml(currency);
  const formattedPrice = Number(propertyPrice || 0).toLocaleString();

  const unsubHtml = unsubscribeUrl ? `
    <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
    <p style="font-size: 12px; color: #94a3b8; text-align: center; margin: 0;">
      You are receiving this alert for saved search <strong>"${safeSearch}"</strong>.<br/>
      <a href="${unsubscribeUrl}" style="color: #0284c7; text-decoration: underline;">Unsubscribe from this alert</a>
    </p>
  ` : '';

  const bodyHtml = `
    <p>Great news! A new listing matching your saved alert <strong>"${safeSearch}"</strong> has just been published:</p>
    <div style="background-color: #f1f5f9; padding: 18px; border-radius: 8px; margin: 20px 0; border: 1px solid #e2e8f0;">
      <h3 style="margin: 0 0 8px; color: #0f172a; font-size: 17px;">${safeTitle}</h3>
      <p style="margin: 0 0 6px; font-weight: 700; color: #0284c7; font-size: 16px;">${safeCur} ${formattedPrice}</p>
      <p style="margin: 0; color: #64748b; font-size: 13px;">📍 ${safeLoc}</p>
    </div>
    <p>Click below to view full photos, floor plans, and schedule a private viewing:</p>
    ${unsubHtml}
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
    subject: `🏡 New Listing Match: ${safeTitle} — ${brandName}`,
    html,
    text: `New listing matching your search "${searchName}": ${propertyTitle} (${currency} ${formattedPrice}). View it here: ${propertyUrl}${unsubscribeUrl ? `\n\nTo unsubscribe from this alert: ${unsubscribeUrl}` : ''}`
  });
}

/**
 * Notify all active platform superadmins of an incoming agency plan upgrade request
 */
export async function notifySuperadminsPlanUpgradeRequest({ request, agency, user, requestedPlan, currentPlan }) {
  const superadmins = await many(
    `SELECT id, name, email FROM users WHERE role = 'super_admin' AND active = true`
  );

  const title = `Plan Upgrade Request: ${agency.name}`;
  const body = `${agency.name} (${user.name}) requested an upgrade from ${currentPlan?.name || 'Standard'} to ${requestedPlan.name}.`;
  const link = '/admin/plans';
  const metadata = {
    request_id: request.id,
    tenant_id: agency.id,
    agency_name: agency.name,
    current_plan_id: currentPlan?.id || null,
    current_plan_name: currentPlan?.name || 'Standard',
    requested_plan_id: requestedPlan.id,
    requested_plan_name: requestedPlan.name,
    notes: request.notes || null,
    requester_name: user.name,
    requester_email: user.email,
    status: 'pending'
  };

  const results = [];
  for (const sa of superadmins) {
    let inApp = null;
    let emailSent = false;
    let emailError = null;

    try {
      inApp = await dispatchNotification({
        userId: sa.id,
        type: 'subscription',
        title,
        body,
        link,
        metadata
      });
    } catch (err) {
      console.error(`Failed to create in-app notification for superadmin ${sa.id}:`, err.message);
    }

    try {
      const emailHtml = renderEmailTemplate({
        title: `Plan Upgrade Request: ${agency.name}`,
        preheader: `${agency.name} requested an upgrade to ${requestedPlan.name}`,
        bodyHtml: `
          <p>Hello ${sa.name || 'Super Admin'},</p>
          <p>An agency administrator has submitted a plan upgrade request:</p>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 16px 0;">
            <p style="margin: 0 0 8px;"><strong>Agency:</strong> ${agency.name} (ID: #${agency.id})</p>
            <p style="margin: 0 0 8px;"><strong>Requested By:</strong> ${user.name} (${user.email})</p>
            <p style="margin: 0 0 8px;"><strong>Current Plan:</strong> ${currentPlan?.name || 'Standard'}</p>
            <p style="margin: 0 0 8px;"><strong>Requested Plan:</strong> <strong style="color: #0284c7;">${requestedPlan.name}</strong></p>
            ${request.notes ? `<p style="margin: 0;"><strong>Notes:</strong> ${request.notes}</p>` : ''}
          </div>
          <p>Please review and approve or reject this request in the Platform Admin panel.</p>
        `,
        actionUrl: `${config.clientUrl}/admin/plans`,
        actionText: 'Review Upgrade Request',
        orgName: 'NATSTONE HOMES Platform'
      });

      await emailUtil.sendEmail({
        to: sa.email,
        subject: `[Platform Alert] ${title}`,
        html: emailHtml,
        text: `Agency "${agency.name}" has requested an upgrade to ${requestedPlan.name}.\nRequested by: ${user.name} (${user.email})\nReview at: ${config.clientUrl}/admin/plans`
      });
      emailSent = true;
    } catch (err) {
      emailError = err.message;
      console.error(`Failed to send upgrade request email to superadmin ${sa.email}:`, err.message);
    }

    results.push({ superadminId: sa.id, inApp, emailSent, emailError });
  }

  return results;
}

/**
 * Notify agency admin when a plan upgrade request is approved or rejected
 */
export async function notifyAgencyAdminUpgradeDecision({ request, agency, user, requestedPlan, decision, adminNotes }) {
  const isApproved = decision === 'approved';
  const isSuperseded = decision === 'superseded';
  const title = isApproved
    ? `🎉 Plan Upgrade Approved: ${requestedPlan.name}`
    : isSuperseded
    ? `Plan Upgrade Request Superseded: ${requestedPlan.name}`
    : `Plan Upgrade Request Update: ${requestedPlan.name}`;

  const body = isApproved
    ? `Your request to upgrade ${agency.name} to ${requestedPlan.name} has been approved by the platform superadmin. Your account quotas and features are now updated.`
    : isSuperseded
    ? `Your workspace was assigned to the ${requestedPlan.name} plan. Previous upgrade request has been superseded.${adminNotes ? ` Note: "${adminNotes}"` : ''}`
    : `Your request to upgrade to ${requestedPlan.name} was not approved.${adminNotes ? ` Note: "${adminNotes}"` : ''}`;

  const link = '/billing';
  const metadata = {
    request_id: request?.id || null,
    tenant_id: agency.id,
    agency_name: agency.name,
    current_plan_name: request?.current_plan_name || null,
    requested_plan_name: requestedPlan.name,
    decision,
    status: decision,
    admin_notes: adminNotes || null,
    reviewed_at: new Date().toISOString()
  };

  let inApp = null;
  let emailSent = false;
  let emailError = null;

  try {
    inApp = await dispatchNotification({
      userId: user.id,
      tenantId: agency.id,
      type: 'subscription',
      title,
      body,
      link,
      metadata
    });
  } catch (err) {
    console.error(`Failed to dispatch in-app notification to agency admin ${user.id}:`, err.message);
  }

  try {
    const emailHtml = renderEmailTemplate({
      title,
      bodyHtml: `
        <p>Hello ${user.name},</p>
        <p>${body}</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0 0 6px;"><strong>Target Plan:</strong> ${requestedPlan.name}</p>
          <p style="margin: 0 0 6px;"><strong>Status:</strong> <span style="text-transform: uppercase; font-weight: bold; color: ${isApproved ? '#16a34a' : isSuperseded ? '#f59e0b' : '#dc2626'};">${decision}</span></p>
          ${adminNotes ? `<p style="margin: 0;"><strong>Reviewer Note:</strong> ${adminNotes}</p>` : ''}
        </div>
      `,
      actionUrl: `${config.clientUrl}/billing`,
      actionText: 'View Workspace Billing',
      orgName: agency.name || 'NATSTONE HOMES'
    });

    await emailUtil.sendEmail({
      to: user.email,
      subject: `[CRM] ${title}`,
      html: emailHtml,
      text: `${title}\n\n${body}\n\nView details: ${config.clientUrl}/billing`
    });
    emailSent = true;
  } catch (err) {
    emailError = err.message;
    console.error(`Failed to send upgrade decision email to agency admin ${user.email}:`, err.message);
  }

  return { inApp, emailSent, emailError };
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
  sendPropertyAlertEmail,
  notifySuperadminsPlanUpgradeRequest,
  notifyAgencyAdminUpgradeDecision,
  sendAppointmentReminderEmail
};

/**
 * Send scheduled appointment reminder email to agent or client
 */
export async function sendAppointmentReminderEmail({
  to,
  recipientName,
  appointmentTitle,
  appointmentType = 'viewing',
  startsAt,
  endsAt,
  location,
  propertyTitle,
  otherPartyName,
  otherPartyRole,
  orgName,
  reminderType = '24h'
}) {
  const brandName = orgName || 'NATSTONE HOMES';
  const safeName = escapeHtml(recipientName || 'Valued Client');
  const safeTitle = escapeHtml(appointmentTitle);
  const safeType = escapeHtml(appointmentType);
  const safeLoc = escapeHtml(location || 'To be determined / Contact agent');
  const safeProp = propertyTitle ? escapeHtml(propertyTitle) : null;
  const safeOther = otherPartyName ? escapeHtml(otherPartyName) : null;
  const safeRole = otherPartyRole ? escapeHtml(otherPartyRole) : null;

  const dateStr = startsAt ? new Date(startsAt).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }) : 'Scheduled Date & Time';

  const timeframeText = reminderType === '1h' ? 'in approximately 1 hour' : 'tomorrow';
  const emailTitle = `Appointment Reminder: ${safeTitle} (${dateStr})`;

  const emailHtml = renderEmailTemplate({
    title: emailTitle,
    bodyHtml: `
      <p>Hello ${safeName},</p>
      <p>This is a friendly reminder that you have an upcoming <strong>${safeType}</strong> scheduled ${timeframeText}.</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px; margin: 18px 0;">
        <p style="margin: 0 0 8px;"><strong>Title:</strong> ${safeTitle}</p>
        <p style="margin: 0 0 8px;"><strong>Date & Time:</strong> ${dateStr}</p>
        <p style="margin: 0 0 8px;"><strong>Location / Meeting:</strong> ${safeLoc}</p>
        ${safeProp ? `<p style="margin: 0 0 8px;"><strong>Property:</strong> ${safeProp}</p>` : ''}
        ${safeOther ? `<p style="margin: 0;"><strong>${safeRole || 'With'}:</strong> ${safeOther}</p>` : ''}
      </div>
      <p style="color: #64748b; font-size: 13px;">If you need to reschedule or have any questions, please contact your ${brandName} representative directly.</p>
    `,
    actionUrl: `${config.clientUrl}/appointments`,
    actionText: 'View Calendar & Appointments',
    orgName: brandName
  });

  return emailUtil.sendEmail({
    to,
    subject: `[Reminder] ${appointmentTitle} — ${dateStr}`,
    html: emailHtml,
    text: `Appointment Reminder: ${appointmentTitle}\nTime: ${dateStr}\nLocation: ${location || 'N/A'}\n\nView details: ${config.clientUrl}/appointments`
  });
}

export default notificationService;

