/**
 * Email configuration (Resend + Nodemailer SMTP + Mock).
 *
 * Reads provider credentials from backend environment variables.
 * Never hardcode secrets.
 */
import dotenv from 'dotenv';
dotenv.config();

function toInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getEmailConfig() {
  const port = toInteger(process.env.SMTP_PORT, 587);
  const secureEnv = process.env.SMTP_SECURE;
  const secure = secureEnv !== undefined ? secureEnv === 'true' : port === 465;

  const rawProvider = process.env.EMAIL_PROVIDER ? process.env.EMAIL_PROVIDER.trim().toLowerCase() : null;
  const provider = rawProvider || (process.env.RESEND_API_KEY ? 'resend' : (process.env.SMTP_HOST ? 'smtp' : 'mock'));

  const fromName = process.env.EMAIL_FROM_NAME || 'QuoteMeTrip';
  const defaultFrom = `${fromName} <noreply@quotemetrip.com>`;

  const resendFrom = process.env.RESEND_FROM_EMAIL
    ? (process.env.RESEND_FROM_EMAIL.includes('<') ? process.env.RESEND_FROM_EMAIL : `${fromName} <${process.env.RESEND_FROM_EMAIL}>`)
    : (process.env.SMTP_FROM || defaultFrom);

  const smtpFrom = process.env.SMTP_FROM || defaultFrom;

  const isResendConfigured = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() !== '');
  const isSmtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);

  return {
    provider, // 'resend' | 'smtp' | 'mock'
    fromName,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    agencyUrl: process.env.AGENCY_URL || 'http://localhost:5174',
    resend: {
      apiKey: process.env.RESEND_API_KEY ? process.env.RESEND_API_KEY.trim() : null,
      from: resendFrom,
      isConfigured: isResendConfigured,
    },
    smtp: {
      host: process.env.SMTP_HOST || null,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER || null,
        pass: process.env.SMTP_PASS || null,
      },
      from: smtpFrom,
      isConfigured: isSmtpConfigured,
    },
    // Backward compatibility aliases
    host: process.env.SMTP_HOST || null,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER || null,
      pass: process.env.SMTP_PASS || null,
    },
    from: provider === 'resend' ? resendFrom : smtpFrom,
    isConfigured: provider === 'resend' ? isResendConfigured : (provider === 'smtp' ? isSmtpConfigured : false),
  };
}
