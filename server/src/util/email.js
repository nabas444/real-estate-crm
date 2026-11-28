import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import config from '../config.js';
import { logger } from './logger.js';

let smtpTransporter = null;
const resendClient = config.resendApiKey ? new Resend(config.resendApiKey) : null;

/**
 * Initializes and returns a singleton Nodemailer transporter if SMTP config is present.
 */
function getSmtpTransporter() {
  if (smtpTransporter) return smtpTransporter;

  if (config.smtp?.host && config.smtp?.user) {
    try {
      smtpTransporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: {
          user: config.smtp.user,
          pass: config.smtp.pass
        },
        connectionTimeout: 8000,
        greetingTimeout: 8000
      });
      logger.info(`[Email] Nodemailer SMTP transporter configured for ${config.smtp.host}:${config.smtp.port}`);
    } catch (err) {
      logger.error('[Email] Failed to initialize Nodemailer SMTP transport:', { error: err.message });
      smtpTransporter = null;
    }
  }

  return smtpTransporter;
}

/**
 * HTML Entity Escaping Helper to sanitize user-provided text in email templates (NTF-02, H5, H6)
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Modern, responsive HTML email template
 */
export function renderEmailTemplate({
  title,
  preheader = '',
  bodyHtml,
  actionUrl = null,
  actionText = null,
  orgName = 'propertee',
  footerNote = null
}) {
  const brandName = escapeHtml(orgName || 'propertee');
  const safeTitle = escapeHtml(title);
  const actionButton = actionUrl && actionText ? `
    <table border="0" cellpadding="0" cellspacing="0" style="border-collapse: separate; mso-table-lspace: 0pt; mso-table-rspace: 0pt; width: 100%; box-sizing: border-box; margin: 24px 0 16px;">
      <tbody>
        <tr>
          <td align="center" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; vertical-align: top;">
            <a href="${actionUrl}" target="_blank" style="display: inline-block; color: #ffffff; background-color: #0284c7; border: solid 1px #0284c7; border-radius: 6px; box-sizing: border-box; cursor: pointer; text-decoration: none; font-size: 15px; font-weight: 600; margin: 0; padding: 13px 30px;">
              ${escapeHtml(actionText)}
            </a>
          </td>
        </tr>
      </tbody>
    </table>` : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <title>${safeTitle}</title>
    ${preheader ? `<span style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${escapeHtml(preheader)}</span>` : ''}
    <style>
      body { background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; font-size: 15px; line-height: 1.6; margin: 0; padding: 0; }
      .container { display: block; margin: 0 auto !important; max-width: 580px; padding: 24px 16px; width: 580px; }
      .main { background: #ffffff; border-radius: 8px; width: 100%; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.05); }
      .wrapper { box-sizing: border-box; padding: 32px 28px; }
      .header { padding: 20px 0 14px; text-align: center; }
      .brand { font-size: 19px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; text-decoration: none; }
      .footer { clear: both; margin-top: 24px; text-align: center; width: 100%; }
      .footer p, .footer span { color: #94a3b8; font-size: 12px; margin: 4px 0; }
      h1 { color: #0f172a; font-size: 22px; font-weight: 800; line-height: 1.3; margin: 0 0 18px; }
      p { margin: 0 0 16px; color: #334155; font-size: 14px; }
      .badge { display: inline-block; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px; }
      .badge-amber { background-color: #fef3c7; color: #92400e; }
      .badge-red { background-color: #fee2e2; color: #991b1b; }
      .badge-blue { background-color: #e0f2fe; color: #0369a1; }
      .meta-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 16px 0; }
      .meta-row { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
      .meta-label { color: #64748b; font-weight: 600; }
      .meta-value { color: #0f172a; font-weight: 700; }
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
            <h1>${safeTitle}</h1>
            ${bodyHtml}
            ${actionButton}
          </td>
        </tr>
      </table>
      <div class="footer">
        <p>${footerNote || `This notification was sent automatically by ${brandName} Real Estate Platform.`}</p>
        <p>© ${new Date().getFullYear()} ${brandName}. All rights reserved.</p>
      </div>
    </div>
  </body>
</html>`;
}

/**
 * Checks whether an email address belongs to Resend's testing/sandbox domain (e.g. onboarding@resend.dev, delivered@resend.dev).
 */
export function isResendTestAddress(address) {
  if (!address) return false;
  const str = String(address).trim().toLowerCase();
  const match = str.match(/<([^>]+)>/);
  const email = (match ? match[1] : str).trim();
  return email.endsWith('@resend.dev');
}

/**
 * Detects Resend API errors caused by unverified-domain recipient restrictions in testing mode.
 */
export function isResendRecipientRestrictionError(message) {
  if (!message) return false;
  const msg = String(message);
  return /only send testing emails to your own email address|verify a domain at resend\.com|domain is not verified/i.test(msg);
}

/**
 * Resolves recipients and subject when EMAIL_TEST_MODE is enabled.
 * If EMAIL_TEST_RECIPIENT is configured, external recipients are safely rerouted to that address
 * while preserving *@resend.dev test sink addresses (e.g. delivered@resend.dev).
 */
export function prepareEmailDispatch({
  to,
  subject,
  emailTestMode = false,
  emailTestRecipient = null
}) {
  const originalRecipients = (Array.isArray(to) ? to : [to])
    .map((addr) => String(addr || '').trim())
    .filter(Boolean);

  if (!emailTestMode || !emailTestRecipient) {
    return {
      effectiveRecipients: originalRecipients,
      originalRecipients,
      effectiveSubject: subject,
      redirectedFrom: []
    };
  }

  const targetTestEmail = String(emailTestRecipient).trim();
  const redirectedFrom = [];
  const effectiveSet = new Set();

  for (const recipient of originalRecipients) {
    if (isResendTestAddress(recipient) || recipient.toLowerCase() === targetTestEmail.toLowerCase()) {
      effectiveSet.add(recipient);
    } else {
      redirectedFrom.push(recipient);
      effectiveSet.add(targetTestEmail);
    }
  }

  const effectiveSubject =
    redirectedFrom.length > 0 && !String(subject || '').startsWith('[TEST MODE')
      ? `[TEST MODE - To: ${redirectedFrom.join(', ')}] ${subject}`
      : subject;

  return {
    effectiveRecipients: Array.from(effectiveSet),
    originalRecipients,
    effectiveSubject,
    redirectedFrom
  };
}

/**
 * Classifies Resend dispatch errors so Resend sandbox recipient blocks are surfaced explicitly
 * instead of silently falling through to mock delivery.
 */
export function classifyResendError(errMessage, { emailTestMode = false, fromAddress = '', recipients = [] } = {}) {
  const isRestricted = isResendRecipientRestrictionError(errMessage);
  if (isRestricted && (emailTestMode || isResendTestAddress(fromAddress))) {
    return {
      testModeRestricted: true,
      result: {
        ok: false,
        provider: 'resend',
        testModeRestricted: true,
        recipients,
        error: `Resend testing mode restriction: ${errMessage}`
      }
    };
  }

  return { testModeRestricted: false, result: null };
}

/**
 * Dispatch an email using the configured infrastructure (Nodemailer SMTP -> Resend API -> Mock fallback).
 *
 * @param {Object} params
 * @param {string|string[]} params.to
 * @param {string} params.subject
 * @param {string} params.html
 * @param {string} [params.text]
 * @param {string} [params.from]
 * @returns {Promise<{ ok: boolean, messageId?: string, provider: string, mocked?: boolean, testMode?: boolean, testModeRestricted?: boolean, error?: string }>}
 */
export async function sendEmail({ to, subject, html, text, from }) {
  if (!to) {
    return { ok: false, error: 'Recipient email address (to) is required' };
  }

  const {
    effectiveRecipients,
    originalRecipients,
    effectiveSubject,
    redirectedFrom
  } = prepareEmailDispatch({
    to,
    subject,
    emailTestMode: config.emailTestMode,
    emailTestRecipient: config.emailTestRecipient
  });

  if (effectiveRecipients.length === 0) {
    return { ok: false, error: 'Recipient email address (to) is required' };
  }

  const fromAddress = from || config.smtp?.from || config.emailFrom || 'propertee <notifications@propertee.com>';
  const plainText = text || effectiveSubject;

  if (redirectedFrom.length > 0) {
    logger.info(
      `[Email TEST MODE] Redirecting email from [${redirectedFrom.join(', ')}] to EMAIL_TEST_RECIPIENT (${config.emailTestRecipient})`
    );
  }

  // 1. Try Nodemailer SMTP transport if configured
  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: fromAddress,
        to: effectiveRecipients.join(', '),
        subject: effectiveSubject,
        html,
        text: plainText
      });
      logger.info(`[Email] Dispatched via Nodemailer SMTP to ${effectiveRecipients.join(', ')}`, { messageId: info.messageId });
      return { ok: true, messageId: info.messageId, provider: 'nodemailer_smtp' };
    } catch (smtpErr) {
      logger.warn(`[Email] Nodemailer SMTP send failed: ${smtpErr.message}. Checking transactional fallback...`);
    }
  }

  // 2. Try Resend API if available
  if (resendClient) {
    try {
      const { data, error } = await resendClient.emails.send({
        from: fromAddress,
        to: effectiveRecipients,
        subject: effectiveSubject,
        html,
        text: plainText
      });

      if (error) {
        throw new Error(error.message);
      }

      logger.info(`[Email] Dispatched via Resend API to ${effectiveRecipients.join(', ')}`, {
        id: data?.id,
        testMode: config.emailTestMode || undefined
      });
      return {
        ok: true,
        messageId: data?.id,
        provider: 'resend',
        ...(config.emailTestMode ? { testMode: true } : {}),
        ...(redirectedFrom.length > 0 ? { redirectedFrom } : {})
      };
    } catch (resendErr) {
      const classified = classifyResendError(resendErr.message, {
        emailTestMode: config.emailTestMode,
        fromAddress,
        recipients: effectiveRecipients
      });

      if (classified.testModeRestricted) {
        logger.warn(
          `[Email TEST MODE] Resend rejected recipient(s) [${effectiveRecipients.join(', ')}] because ` +
          `onboarding@resend.dev can only deliver to your Resend account owner email or *@resend.dev test addresses. ` +
          `Set EMAIL_TEST_RECIPIENT to route test emails to your inbox, or verify your custom domain and set EMAIL_TEST_MODE=false. ` +
          `Resend error: ${resendErr.message}`,
          { recipients: effectiveRecipients, originalRecipients }
        );
        return classified.result;
      }

      logger.warn(`[Email] Resend API dispatch failed: ${resendErr.message}`);
    }
  }

  // 3. Fallback mock delivery for dev/test or when external mail servers are unconfigured/offline
  logger.info(`[Email MOCK] Mock email delivered`, {
    to: effectiveRecipients,
    subject: effectiveSubject,
    preview: plainText.slice(0, 120)
  });
  console.log(`\n📧 [EMAIL DISPATCHED (Mock)]`);
  console.log(`   To:      ${effectiveRecipients.join(', ')}`);
  console.log(`   Subject: ${effectiveSubject}`);
  console.log(`   Preview: ${plainText.slice(0, 100)}...\n`);

  return { ok: true, provider: 'mock', mocked: true };
}

/**
 * Builds distinct HTML, subject, and text for subscription renewal and overdue thresholds.
 */
export function buildSubscriptionReminderEmail({
  tenantName,
  planName,
  daysLeft,
  renewalDate,
  actionUrl,
  threshold
}) {
  const formattedDate = renewalDate ? new Date(renewalDate).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }) : 'Scheduled Date';

  let subject = '';
  let badgeHtml = '';
  let headline = '';
  let bodyDetails = '';
  let actionText = 'Manage Subscription';

  switch (threshold) {
    case '7_days':
      subject = `Upcoming Subscription Renewal in 7 Days — ${planName} | NATSTONE HOMES`;
      badgeHtml = `<div class="badge badge-blue">Renewal Notice · 7 Days Remaining</div>`;
      headline = `Your ${planName} renews in 7 days`;
      bodyDetails = `
        <p>Hello <strong>${tenantName}</strong> team,</p>
        <p>This is a friendly advance notice that your <strong>${planName}</strong> subscription is scheduled to renew on <strong>${formattedDate}</strong> (in 7 days).</p>
        <p>Your team continues to have full access to listing management, multi-agent CRM tools, and client portal operations. Please ensure your payment method on file is up-to-date to ensure uninterrupted service.</p>
      `;
      actionText = 'Review Billing & Payment Method';
      break;

    case '3_days':
      subject = `Reminder: Subscription Renews in 3 Days — ${planName} | NATSTONE HOMES`;
      badgeHtml = `<div class="badge badge-amber">Action Recommended · 3 Days Remaining</div>`;
      headline = `Your subscription renews in 3 days`;
      bodyDetails = `
        <p>Hello <strong>${tenantName}</strong> team,</p>
        <p>Your <strong>${planName}</strong> subscription will automatically renew on <strong>${formattedDate}</strong> (in 3 days).</p>
        <p>If you need to update billing contact details, change your plan tier, or review past invoices, please visit your agency billing dashboard.</p>
      `;
      actionText = 'View Billing Dashboard';
      break;

    case '1_day':
      subject = `Urgent: Subscription Renews Tomorrow — ${planName} | NATSTONE HOMES`;
      badgeHtml = `<div class="badge badge-amber">Urgent · Renews Tomorrow</div>`;
      headline = `Subscription Renews Tomorrow`;
      bodyDetails = `
        <p>Hello <strong>${tenantName}</strong> team,</p>
        <p>This is an urgent reminder that your <strong>${planName}</strong> subscription for ${tenantName} renews <strong>tomorrow (${formattedDate})</strong>.</p>
        <p>To avoid any automatic service degradation or grace-period restrictions, please verify that your payment method has sufficient funds and is ready for processing.</p>
      `;
      actionText = 'Confirm Payment Information';
      break;

    case 'expires_today':
      subject = `Action Required: Subscription Expires Today — ${planName} | NATSTONE HOMES`;
      badgeHtml = `<div class="badge badge-amber">Critical · Due Today</div>`;
      headline = `Subscription Renewal Due Today`;
      bodyDetails = `
        <p>Hello <strong>${tenantName}</strong> team,</p>
        <p>Your <strong>${planName}</strong> subscription period ends <strong>today (${formattedDate})</strong>.</p>
        <p>Please complete your renewal now to maintain seamless CRM connectivity and keep your public property listings active.</p>
      `;
      actionText = 'Renew Subscription Now';
      break;

    case 'past_due':
    default:
      subject = `Payment Overdue: Subscription Expired — Grace Period Active | NATSTONE HOMES`;
      badgeHtml = `<div class="badge badge-red">Attention Required · Subscription Past Due</div>`;
      headline = `Subscription Expired — Grace Period Active`;
      bodyDetails = `
        <p>Hello <strong>${tenantName}</strong> team,</p>
        <p>Your <strong>${planName}</strong> subscription expired on <strong>${formattedDate}</strong> and is currently marked as <strong>past due</strong>.</p>
        <p>A temporary grace period has been granted to allow you time to settle your invoice. Once this grace period elapses, workspace access will be suspended.</p>
        <p>Please settle your outstanding balance immediately to restore full active standing.</p>
      `;
      actionText = 'Settle Payment Now';
      break;
  }

  const metaHtml = `
    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Agency:</td>
          <td style="font-weight: 600; text-align: right; color: #0f172a;">${tenantName}</td>
        </tr>
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Plan Tier:</td>
          <td style="font-weight: 600; text-align: right; color: #0284c7;">${planName}</td>
        </tr>
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Renewal / Expiry Date:</td>
          <td style="font-weight: 600; text-align: right; color: #0f172a;">${formattedDate}</td>
        </tr>
      </table>
    </div>
  `;

  const bodyHtml = `
    ${badgeHtml}
    ${bodyDetails}
    ${metaHtml}
  `;

  const html = renderEmailTemplate({
    title: headline,
    bodyHtml,
    actionUrl,
    actionText,
    orgName: 'NATSTONE HOMES'
  });

  const text = `${headline}\n\nAgency: ${tenantName}\nPlan: ${planName}\nRenewal Date: ${formattedDate}\n\nReview and renew at: ${actionUrl}`;

  return { subject, html, text };
}

/**
 * Builds distinct HTML, subject, and text for invoice due date reminders.
 */
export function buildInvoiceReminderEmail({
  tenantName,
  invoiceNumber,
  amount,
  dueDate,
  actionUrl,
  threshold
}) {
  const formattedDate = dueDate ? new Date(dueDate).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }) : 'Due Date';

  const formattedAmount = Number(amount || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD'
  });

  let subject = '';
  let badgeHtml = '';
  let headline = '';
  let bodyDetails = '';

  if (threshold === 'invoice_overdue') {
    subject = `Urgent: Invoice ${invoiceNumber} is Overdue — ${formattedAmount} | NATSTONE HOMES`;
    badgeHtml = `<div class="badge badge-red">Invoice Overdue</div>`;
    headline = `Invoice ${invoiceNumber} is Overdue`;
    bodyDetails = `
      <p>Hello <strong>${tenantName}</strong> team,</p>
      <p>Invoice <strong>${invoiceNumber}</strong> for <strong>${formattedAmount}</strong> was due on <strong>${formattedDate}</strong> and remains unpaid.</p>
      <p>Please settle this invoice promptly to avoid service disruption to your agency workspace.</p>
    `;
  } else {
    subject = `Payment Reminder: Invoice ${invoiceNumber} Due ${formattedDate} | NATSTONE HOMES`;
    badgeHtml = `<div class="badge badge-amber">Invoice Due Soon</div>`;
    headline = `Invoice Payment Reminder`;
    bodyDetails = `
      <p>Hello <strong>${tenantName}</strong> team,</p>
      <p>This is a reminder that invoice <strong>${invoiceNumber}</strong> for <strong>${formattedAmount}</strong> is due on <strong>${formattedDate}</strong>.</p>
      <p>You can view the invoice details and complete payment directly from your billing portal.</p>
    `;
  }

  const metaHtml = `
    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Invoice Number:</td>
          <td style="font-weight: 600; text-align: right; color: #0f172a;">${invoiceNumber}</td>
        </tr>
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Amount Due:</td>
          <td style="font-weight: 700; text-align: right; color: #0f172a;">${formattedAmount}</td>
        </tr>
        <tr>
          <td style="color: #64748b; padding: 4px 0;">Due Date:</td>
          <td style="font-weight: 600; text-align: right; color: #0f172a;">${formattedDate}</td>
        </tr>
      </table>
    </div>
  `;

  const bodyHtml = `
    ${badgeHtml}
    ${bodyDetails}
    ${metaHtml}
  `;

  const html = renderEmailTemplate({
    title: headline,
    bodyHtml,
    actionUrl,
    actionText: 'View & Pay Invoice',
    orgName: 'NATSTONE HOMES'
  });

  const text = `${headline}\n\nInvoice: ${invoiceNumber}\nAmount: ${formattedAmount}\nDue Date: ${formattedDate}\n\nPay at: ${actionUrl}`;

  return { subject, html, text };
}

export default {
  sendEmail,
  renderEmailTemplate,
  buildSubscriptionReminderEmail,
  buildInvoiceReminderEmail
};
