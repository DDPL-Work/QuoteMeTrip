/**
 * Email dispatch service for QuoteMeTrip.
 *
 * Implements a centralized provider abstraction (Resend + Nodemailer SMTP + Mock):
 * - Dispatches transactional emails via selected provider (`EMAIL_PROVIDER`)
 * - Backward-compatible with existing password reset flows
 * - Dispatches registration email verification OTPs
 * - Never logs secrets, passwords, or OTP codes in plain text
 */
import { getEmailConfig } from './email.config.js';
import {
  getProvider,
  setCustomProvider,
  resetProvider,
} from './email.provider.js';
import {
  getTravellerVerificationOtpTemplate,
  getAgencyVerificationOtpTemplate,
  getVerificationSuccessTemplate,
  getPasswordResetOtpTemplate,
  getPasswordResetSuccessTemplate,
  getAgencyNewTripLeadTemplate,
  getTravellerRequestSubmittedTemplate,
  getTravellerNewQuotationTemplate,
  getTravellerBookingConfirmationTemplate,
  getAgencyBookingNotificationTemplate,
  getAgencyPaymentConfirmationTemplate,
  getAgencyMembershipActivatedTemplate,
  getAgencyStatusTemplate,
} from './email.templates.js';

// Backward compatibility: adapt nodemailer-style custom transporter to provider interface
export function setCustomTransporter(transporter) {
  if (!transporter) {
    resetProvider();
    return;
  }

  setCustomProvider({
    name: 'custom-transporter',
    sendMail: async (options) => {
      const info = await transporter.sendMail(options);
      return {
        success: true,
        messageId: info?.messageId || `custom-${Date.now()}`,
        provider: 'custom',
      };
    },
    verify: async () => (transporter.verify ? transporter.verify() : true),
  });
}

export function resetTransporter() {
  resetProvider();
}

export { setCustomProvider, resetProvider, getProvider };

/**
 * Universal email dispatch helper.
 */
export async function sendEmail({ to, subject, html, text, from = null, replyTo = null, tags = null }) {
  const config = getEmailConfig();
  const provider = getProvider();

  const options = {
    from: from || config.from,
    to,
    subject,
    html,
    text,
    replyTo,
    tags,
  };

  const maskedTo = to ? String(to).replace(/(.{2})(.*)(@.*)/, '$1***$3') : 'unknown';

  try {
    const result = await provider.sendMail(options);
    console.log(`[EmailService] Email sent via ${result.provider || provider.name} to ${maskedTo} (id: ${result.messageId})`);
    return result;
  } catch (err) {
    console.error(`[EmailService] Delivery failed to ${maskedTo}:`, err.message);
    throw err;
  }
}

/**
 * Send registration verification 6-digit OTP email for Traveller or Agency.
 */
export async function sendVerificationOtpEmail({
  to,
  name,
  agencyName,
  otp,
  role = 'traveller',
  expiresInMinutes = 15,
}) {
  const config = getEmailConfig();
  const isAgency = role === 'agency';
  const resolvedAgencyName = agencyName || name;

  const { html, text } = isAgency
    ? getAgencyVerificationOtpTemplate({ agencyName: resolvedAgencyName, contactPerson: name, otp, expiresInMinutes })
    : getTravellerVerificationOtpTemplate({ name, otp, expiresInMinutes });

  const subject = isAgency
    ? 'Verify Your Agency Email — QuoteMeTrip'
    : 'Verify Your QuoteMeTrip Email';

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result.messageId };
  } catch (err) {
    console.error('[EmailService] Failed to send verification OTP email:', err.message);
    throw new Error('Could not deliver email verification code. Please check email configuration or try again.');
  }
}

/**
 * Send email verification success confirmation notice.
 */
export async function sendVerificationSuccessEmail({ to, name, role = 'traveller' }) {
  const config = getEmailConfig();
  const { html, text } = getVerificationSuccessTemplate({ name, role });

  const subject = role === 'agency'
    ? 'Agency Email Verified — QuoteMeTrip'
    : 'Email Verified Successfully — QuoteMeTrip';

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error('[EmailService] Failed to send verification success email:', err.message);
    // Non-blocking: email was already verified in database
    return { success: false, error: err.message };
  }
}

/**
 * Send password reset 6-digit OTP email.
 */
export async function sendPasswordResetOtpEmail({ to, name, otp, expiresInMinutes = 10 }) {
  const config = getEmailConfig();
  const { html, text } = getPasswordResetOtpTemplate({ name, otp, expiresInMinutes });

  try {
    const result = await sendEmail({
      to,
      subject: 'QuoteMeTrip Password Reset Verification Code',
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result.messageId };
  } catch (err) {
    console.error('[EmailService] Failed to send password reset OTP email:', err.message);
    throw new Error('Could not deliver verification code. Please check email configuration or try again.');
  }
}

/**
 * Send password reset success confirmation notice.
 */
export async function sendPasswordResetSuccessEmail({ to, name }) {
  const config = getEmailConfig();
  const { html, text } = getPasswordResetSuccessTemplate({ name });

  try {
    const result = await sendEmail({
      to,
      subject: 'Your QuoteMeTrip Password Has Been Reset',
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error('[EmailService] Failed to send password reset success email:', err.message);
    // Non-blocking: password was already reset in database, logging failure is sufficient
    return { success: false, error: err.message };
  }
}

/* ================================================================== */
/* Phase 2: Domain Transactional Email Dispatch Methods               */
/* ================================================================== */

/**
 * 1. Send matched travel request lead notice to an agency.
 */
export async function sendTravelRequestLeadEmail({
  to,
  agencyName,
  contactPerson,
  requestId,
  destination,
  travelStartDate,
  travelEndDate,
  numberOfTravellers,
  budgetEstimate,
  tripType,
}) {
  const config = getEmailConfig();
  const { html, text } = getAgencyNewTripLeadTemplate({
    agencyName,
    contactPerson,
    requestId,
    destination,
    travelStartDate,
    travelEndDate,
    numberOfTravellers,
    budgetEstimate,
    tripType,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `New Travel Lead #${requestId} — QuoteMeTrip`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send travel request lead email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 2. Send travel request submission confirmation notice to the traveller.
 */
export async function sendTravelRequestConfirmationEmail({
  to,
  travellerName,
  requestId,
  destination,
  tripType,
  travelStartDate,
  travelEndDate,
  numberOfTravellers,
}) {
  const config = getEmailConfig();
  const { html, text } = getTravellerRequestSubmittedTemplate({
    travellerName,
    requestId,
    destination,
    tripType,
    travelStartDate,
    travelEndDate,
    numberOfTravellers,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `Travel Request Received #${requestId} — QuoteMeTrip`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send request confirmation email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 3. Send quotation received or revised notice to the traveller.
 */
export async function sendQuotationNotificationEmail({
  to,
  travellerName,
  agencyName,
  quotationId,
  requestId,
  destination,
  price,
  currency,
  isRevision = false,
}) {
  const config = getEmailConfig();
  const { html, text } = getTravellerNewQuotationTemplate({
    travellerName,
    agencyName,
    quotationId,
    requestId,
    destination,
    price,
    currency,
    isRevision,
  });

  const subject = isRevision
    ? `Revised Quotation #${quotationId} from ${agencyName || 'Agency'} — QuoteMeTrip`
    : `New Quotation #${quotationId} from ${agencyName || 'Agency'} — QuoteMeTrip`;

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send quotation notification email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 4. Send booking confirmation receipt to the traveller.
 */
export async function sendBookingConfirmationTravellerEmail({
  to,
  travellerName,
  agencyName,
  jobId,
  quotationId,
  destination,
  travelStartDate,
  travelEndDate,
  totalAmount,
  currency,
  agencyContact,
}) {
  const config = getEmailConfig();
  const { html, text } = getTravellerBookingConfirmationTemplate({
    travellerName,
    agencyName,
    jobId,
    quotationId,
    destination,
    travelStartDate,
    travelEndDate,
    totalAmount,
    currency,
    agencyContact,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `Booking Confirmed #${jobId || quotationId} — QuoteMeTrip`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send traveller booking confirmation to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 5. Send booking notification with revealed traveller contact details to the agency.
 */
export async function sendBookingNotificationAgencyEmail({
  to,
  agencyName,
  contactPerson,
  jobId,
  quotationId,
  destination,
  totalAmount,
  currency,
  travellerContact,
}) {
  const config = getEmailConfig();
  const { html, text } = getAgencyBookingNotificationTemplate({
    agencyName,
    contactPerson,
    jobId,
    quotationId,
    destination,
    totalAmount,
    currency,
    travellerContact,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `Quotation Accepted! Booking #${jobId || quotationId} — QuoteMeTrip`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send agency booking notification to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 6. Send genuine payment receipt notice to an agency.
 */
export async function sendPaymentConfirmationEmail({
  to,
  agencyName,
  paymentReference,
  amount,
  currency,
  planName,
  paymentDate,
}) {
  const config = getEmailConfig();
  const { html, text } = getAgencyPaymentConfirmationTemplate({
    agencyName,
    paymentReference,
    amount,
    currency,
    planName,
    paymentDate,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `Payment Receipt: ${paymentReference || 'QuoteMeTrip'} — Confirmed`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send payment confirmation email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 7. Send membership activation confirmation notice to an agency.
 */
export async function sendMembershipActivatedEmail({
  to,
  agencyName,
  planName,
  quotaLimit,
  expiresAt,
}) {
  const config = getEmailConfig();
  const { html, text } = getAgencyMembershipActivatedTemplate({
    agencyName,
    planName,
    quotaLimit,
    expiresAt,
  });

  try {
    const result = await sendEmail({
      to,
      subject: `Membership Activated: ${planName} — QuoteMeTrip`,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send membership activated email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 8. Send agency lifecycle status update (approved, rejected, suspended) with reason.
 */
export async function sendAgencyStatusEmail({
  to,
  agencyName,
  contactPerson,
  status,
  reason,
}) {
  const config = getEmailConfig();
  const { html, text } = getAgencyStatusTemplate({
    agencyName,
    contactPerson,
    status,
    reason,
  });

  const normalizedStatus = String(status || '').toLowerCase();
  let subjectPrefix = 'Agency Account Update';
  if (normalizedStatus === 'approved') subjectPrefix = 'Agency Approved! Welcome to QuoteMeTrip';
  else if (normalizedStatus === 'rejected') subjectPrefix = 'QuoteMeTrip Agency Application Update';
  else if (normalizedStatus === 'suspended') subjectPrefix = 'Important Notice: QuoteMeTrip Agency Account Suspended';

  try {
    const result = await sendEmail({
      to,
      subject: subjectPrefix,
      html,
      text,
      from: config.from,
    });
    return { success: true, messageId: result?.messageId };
  } catch (err) {
    console.error(`[EmailService] Failed to send agency status update to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}
