import nodemailer from 'nodemailer';
import env from '../config/env.js';

let customEmailSender = null;

/**
 * Allows automated tests to intercept outgoing notification emails or simulate transport failures.
 */
export const setEmailSenderImplementation = (fn) => {
  customEmailSender = typeof fn === 'function' ? fn : null;
};

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const getAdminNotificationEmail = () =>
  (process.env.ADMIN_NOTIFICATION_EMAIL || env.adminNotificationEmail || 'jebishj76@gmail.com')
    .trim()
    .toLowerCase();

export const getClientBaseUrl = () =>
  (process.env.CLIENT_URL || env.clientUrl || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');

export const getEmailTransportConfig = () => {
  const host = (process.env.SMTP_HOST || env.smtpHost || '').trim();
  const port = Number(process.env.SMTP_PORT || env.smtpPort || 587);
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : env.smtpSecure || port === 465;
  const user = (process.env.SMTP_USER || env.smtpUser || '').trim();
  const pass = process.env.SMTP_PASS || env.smtpPass || '';
  const from = (process.env.EMAIL_FROM || env.emailFrom || user || 'CareerTrack <no-reply@careertrack.app>').trim();

  return {
    host,
    port,
    secure,
    user,
    pass,
    from,
    isConfigured: Boolean(host && user && pass),
  };
};

/**
 * Sends an email via configured SMTP transport (or test implementation).
 * Never throws unhandled errors so request/review persistence stays resilient, while reporting delivery status.
 */
export const sendEmail = async ({ to, subject, text, html }) => {
  if (customEmailSender) {
    try {
      const result = await customEmailSender({ to, subject, text, html });
      return {
        sent: true,
        skipped: false,
        messageId: result?.messageId || 'mock-message-id',
      };
    } catch (err) {
      return {
        sent: false,
        skipped: false,
        error: err?.message || 'Failed to send notification email.',
      };
    }
  }

  const config = getEmailTransportConfig();
  if (!config.isConfigured) {
    return {
      sent: false,
      skipped: true,
      error: 'SMTP email transport is not configured.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    const info = await transporter.sendMail({
      from: config.from,
      to,
      subject,
      text,
      html,
    });

    return {
      sent: true,
      skipped: false,
      messageId: info?.messageId || '',
    };
  } catch (err) {
    return {
      sent: false,
      skipped: false,
      error: err?.message || 'Failed to send notification email.',
    };
  }
};

/**
 * Notifies the CareerTrack administrator when a user requests Gmail synchronization access.
 */
export const sendAdminAccessRequestNotification = async ({ request, user }) => {
  const adminEmail = getAdminNotificationEmail();
  const clientUrl = getClientBaseUrl();
  const adminDashboardUrl = `${clientUrl}/admin`;
  const requestId = String(request._id || request.id || '');
  const requestedAtIso = new Date(request.requestedAt || Date.now()).toISOString();
  const userName = user?.name || 'CareerTrack User';
  const userEmail = user?.email || '';
  const requestedGmail = request.email;

  const subject = `[CareerTrack] New Gmail Sync Access Request: ${requestedGmail}`;
  const text = [
    'Hello Admin,',
    '',
    'A CareerTrack user has requested Gmail synchronization access.',
    '',
    `User Name: ${userName}`,
    `CareerTrack Account Email: ${userEmail}`,
    `Requested Gmail Address: ${requestedGmail}`,
    `Request ID: ${requestId}`,
    `Request Date: ${requestedAtIso}`,
    `Admin Dashboard: ${adminDashboardUrl}`,
    '',
    'Action Required:',
    '1. Open Google Cloud Console -> Google Auth Platform -> Audience -> Test users.',
    `2. Manually add ${requestedGmail} to the Test users list.`,
    '3. Return to the CareerTrack Admin Dashboard and approve the request.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 600px;">
      <h2 style="margin-bottom: 8px; color: #1e293b;">New Gmail Synchronization Access Request</h2>
      <p style="margin-top: 0; color: #475569;">A user has requested access to connect Gmail in CareerTrack.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
        <tr>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600; background: #f8fafc;">User Name</td>
          <td style="padding: 8px; border: 1px solid #e2e8f0;">${escapeHtml(userName)}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600; background: #f8fafc;">CareerTrack Account Email</td>
          <td style="padding: 8px; border: 1px solid #e2e8f0;">${escapeHtml(userEmail)}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600; background: #f8fafc;">Requested Gmail Address</td>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600;">${escapeHtml(requestedGmail)}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600; background: #f8fafc;">Request ID</td>
          <td style="padding: 8px; border: 1px solid #e2e8f0;"><code>${escapeHtml(requestId)}</code></td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #e2e8f0; font-weight: 600; background: #f8fafc;">Request Date</td>
          <td style="padding: 8px; border: 1px solid #e2e8f0;">${escapeHtml(requestedAtIso)}</td>
        </tr>
      </table>
      <p style="color: #475569;">
        <strong>Next steps:</strong> Manually add <strong>${escapeHtml(requestedGmail)}</strong> to
        <em>Google Cloud Console &rarr; Google Auth Platform &rarr; Audience &rarr; Test users</em>,
        then approve the request in the CareerTrack Admin Dashboard.
      </p>
      <p style="margin: 20px 0;">
        <a href="${escapeHtml(adminDashboardUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">
          Open Admin Dashboard
        </a>
      </p>
      <p style="font-size: 12px; color: #64748b;">Dashboard link: ${escapeHtml(adminDashboardUrl)}</p>
    </div>
  `;

  return sendEmail({ to: adminEmail, subject, text, html });
};

/**
 * Notifies a user when their Gmail synchronization access request is approved or rejected.
 */
export const sendUserAccessDecisionNotification = async ({
  request,
  user,
  decision,
  adminNotes = '',
}) => {
  const recipient = user?.email;
  if (!recipient) {
    return { sent: false, skipped: true, error: 'User email is missing.' };
  }

  const clientUrl = getClientBaseUrl();
  const gmailPageUrl = `${clientUrl}/gmail`;
  const userName = user?.name || 'there';
  const requestedGmail = request.email;
  const trimmedNotes = String(adminNotes || '').trim();

  if (decision === 'APPROVED') {
    const subject = 'CareerTrack: Your Gmail synchronization access has been approved';
    const text = [
      `Hi ${userName},`,
      '',
      `Good news! Your Gmail synchronization access request for ${requestedGmail} has been approved by the CareerTrack administrator.`,
      trimmedNotes ? `Administrator notes: ${trimmedNotes}` : '',
      '',
      `Visit ${gmailPageUrl} and click "Connect Gmail" to complete linking ${requestedGmail}.`,
      `Note: Make sure to select ${requestedGmail} when signing in with Google.`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 600px;">
        <h2 style="margin-bottom: 8px; color: #059669;">Gmail Synchronization Access Approved</h2>
        <p>Hi ${escapeHtml(userName)},</p>
        <p>
          Your Gmail synchronization access request for <strong>${escapeHtml(requestedGmail)}</strong>
          has been approved by the CareerTrack administrator.
        </p>
        ${
          trimmedNotes
            ? `<p style="padding: 10px 12px; background: #f8fafc; border-left: 3px solid #2563eb; color: #334155;"><strong>Admin Notes:</strong> ${escapeHtml(trimmedNotes)}</p>`
            : ''
        }
        <p>
          You can now open CareerTrack and click <strong>Connect Gmail</strong> to authorize
          read-only access for <strong>${escapeHtml(requestedGmail)}</strong>.
        </p>
        <p style="margin: 20px 0;">
          <a href="${escapeHtml(gmailPageUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">
            Connect Gmail in CareerTrack
          </a>
        </p>
      </div>
    `;

    return sendEmail({ to: recipient, subject, text, html });
  }

  const subject = 'CareerTrack: Update on your Gmail synchronization access request';
  const text = [
    `Hi ${userName},`,
    '',
    `Your Gmail synchronization access request for ${requestedGmail} was declined by the administrator.`,
    trimmedNotes ? `Reason / Notes: ${trimmedNotes}` : '',
    '',
    `You can check your request status at ${gmailPageUrl}.`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 600px;">
      <h2 style="margin-bottom: 8px; color: #e11d48;">Gmail Synchronization Request Declined</h2>
      <p>Hi ${escapeHtml(userName)},</p>
      <p>
        Your Gmail synchronization access request for <strong>${escapeHtml(requestedGmail)}</strong>
        was declined by the CareerTrack administrator.
      </p>
      ${
        trimmedNotes
          ? `<p style="padding: 10px 12px; background: #fff1f2; border-left: 3px solid #e11d48; color: #334155;"><strong>Administrator Notes:</strong> ${escapeHtml(trimmedNotes)}</p>`
          : ''
      }
      <p style="font-size: 13px; color: #475569;">View status in CareerTrack: ${escapeHtml(gmailPageUrl)}</p>
    </div>
  `;

  return sendEmail({ to: recipient, subject, text, html });
};
