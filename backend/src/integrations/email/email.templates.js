/**
 * Email templates for QuoteMeTrip transactional communications.
 *
 * Provides responsive, high-contrast, professional HTML email templates
 * with clean plaintext fallbacks.
 *
 * Covers:
 * - Password reset OTP security challenge.
 * - Password reset success confirmation notice.
 * - Traveller registration email verification OTP.
 * - Agency registration email verification OTP.
 * - Email verification success confirmation.
 * - Phase 2 Category 1: Travel request notifications (Agency lead + Traveller submission).
 * - Phase 2 Category 2: Quotation notifications (New quotation + Revised quotation).
 * - Phase 2 Category 3: Booking confirmations (Traveller receipt + Agency booking notice).
 * - Phase 2 Category 4: Payment & Membership confirmations.
 * - Phase 2 Category 5: Agency lifecycle notices (Approved, Rejected, Suspended).
 */

/**
 * HTML escape helper to prevent XSS / markup injection in email templates.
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

/* ================================================================== */
/* 1. Password Reset Templates                                        */
/* ================================================================== */

export function getPasswordResetOtpTemplate({ name, otp, expiresInMinutes = 10 }) {
  const safeName = name ? escapeHtml(String(name).slice(0, 80)) : 'Traveler';

  const text = `Hello ${safeName},

We received a request to reset your QuoteMeTrip account password.

Your verification code is: ${otp}

This code will expire in ${expiresInMinutes} minutes.

Security Notice:
- Never share this code with anyone. QuoteMeTrip staff will never ask for your verification code.
- If you did not request this password reset, please ignore this message or contact support if you suspect unauthorized activity.

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your QuoteMeTrip Password</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 28px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 22px; font-weight: 800; letter-spacing: -0.02em;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 13px;">
                Account Security & Password Recovery
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeName}</strong>,
              </p>
              <p style="margin: 0 0 24px; font-size: 14.5px; line-height: 1.6; color: #475569;">
                We received a request to reset your password. Use the verification code below to verify your identity and set a new password:
              </p>
              <div style="background-color: #F1F5F9; border: 1px solid #CBD5E1; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px;">
                <span style="display: block; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #64748B; margin-bottom: 8px;">
                  Your Verification Code
                </span>
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #0F172A; display: inline-block;">
                  ${otp}
                </span>
                <span style="display: block; font-size: 12.5px; color: #64748B; margin-top: 8px;">
                  Expires in <strong>${expiresInMinutes} minutes</strong>
                </span>
              </div>
              <div style="background-color: #FEF3C7; border-left: 4px solid #D97706; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="margin: 0; font-size: 12.5px; line-height: 1.5; color: #92400E;">
                  <strong>Security Reminder:</strong> Never share this code with anyone. QuoteMeTrip staff will never ask for your verification code.
                </p>
              </div>
              <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #64748B;">
                If you did not request a password reset, you can safely ignore this email. Your password will not change until you verify this code and create a new one.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0 0 4px;">QuoteMeTrip (Troublefree Holiday) · All rights reserved.</p>
              <p style="margin: 0;">This is an automated security transmission. Please do not reply directly to this email.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

export function getPasswordResetSuccessTemplate({ name }) {
  const safeName = name ? escapeHtml(String(name).slice(0, 80)) : 'Traveler';

  const text = `Hello ${safeName},

Your QuoteMeTrip account password was successfully reset.

For your security, all active sessions on other devices and browsers have been signed out. You can now sign in using your new password.

If you did not perform this change, please contact QuoteMeTrip support immediately to protect your account.

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset Successful</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <div style="width: 48px; height: 48px; background-color: #DCFCE7; color: #166534; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 24px; margin-bottom: 20px;">
                ✓
              </div>
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                Password Reset Successful
              </h2>
              <p style="margin: 0 0 16px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeName}</strong>, your account password was successfully updated.
              </p>
              <p style="margin: 0 0 20px; font-size: 13.5px; line-height: 1.6; color: #475569;">
                All active browser and mobile sessions have been invalidated as a security precaution. You may now sign in using your new password.
              </p>
              <div style="background-color: #FEF2F2; border-left: 4px solid #EF4444; padding: 12px 16px; border-radius: 6px;">
                <p style="margin: 0; font-size: 12.5px; line-height: 1.5; color: #991B1B;">
                  <strong>Did not make this change?</strong> If you did not reset your password, your account may be compromised. Please contact support immediately.
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip · Security & Protection</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* 2. Registration Email Verification Templates                       */
/* ================================================================== */

export function getTravellerVerificationOtpTemplate({ name, otp, expiresInMinutes = 15 }) {
  const safeName = name ? escapeHtml(String(name).slice(0, 80)) : 'Traveller';

  const text = `Hello ${safeName},

Welcome to QuoteMeTrip!

Please confirm your email address to complete your traveller account registration.

Your 6-digit verification code is: ${otp}

This code will expire in ${expiresInMinutes} minutes.

Security Notice:
- Never share this code with anyone. QuoteMeTrip staff will never ask for your verification code.
- If you did not create an account on QuoteMeTrip, please disregard this email.

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verify Your QuoteMeTrip Email</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 28px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 22px; font-weight: 800; letter-spacing: -0.02em;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 13px;">
                Welcome to Custom Turkey Travel & Tours
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeName}</strong>,
              </p>
              <p style="margin: 0 0 24px; font-size: 14.5px; line-height: 1.6; color: #475569;">
                Thank you for joining QuoteMeTrip! To activate your traveller account and start receiving custom quotation proposals from verified local agencies, please enter the verification code below:
              </p>
              <div style="background-color: #F1F5F9; border: 1px solid #CBD5E1; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px;">
                <span style="display: block; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #64748B; margin-bottom: 8px;">
                  Your Verification Code
                </span>
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #0F172A; display: inline-block;">
                  ${otp}
                </span>
                <span style="display: block; font-size: 12.5px; color: #64748B; margin-top: 8px;">
                  Expires in <strong>${expiresInMinutes} minutes</strong>
                </span>
              </div>
              <div style="background-color: #ECFDF5; border-left: 4px solid #10B981; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="margin: 0; font-size: 12.5px; line-height: 1.5; color: #065F46;">
                  <strong>Tip:</strong> Keep this code confidential. QuoteMeTrip will never ask for your verification code by phone or social media.
                </p>
              </div>
              <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #64748B;">
                If you did not register for an account on QuoteMeTrip, you can safely ignore this message.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0 0 4px;">QuoteMeTrip (Troublefree Holiday) · All rights reserved.</p>
              <p style="margin: 0;">This is an automated transmission. Please do not reply directly to this email.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

export function getAgencyVerificationOtpTemplate({ agencyName, contactPerson, otp, expiresInMinutes = 15 }) {
  const safeAgency = escapeHtml(agencyName || 'Agency Partner');
  const safeContact = escapeHtml(contactPerson || safeAgency);

  const text = `Hello ${safeContact},

Welcome to the QuoteMeTrip Agency Network!

Please confirm your agency account email address to proceed with the verification and onboarding process.

Agency: ${agencyName || 'Agency Partner'}
Verification Code: ${otp}
Expires in: ${expiresInMinutes} minutes

Security Notice:
- This code verifies ownership of your agency contact address.
- Never share your code outside your authorized team.
- QuoteMeTrip staff will never ask for this code.

Best regards,
The QuoteMeTrip Partner Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verify Agency Email — QuoteMeTrip</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #0F172A; padding: 28px 32px; text-align: left; border-bottom: 3px solid #147D33;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 22px; font-weight: 800; letter-spacing: -0.02em;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: #94A3B8; font-size: 13px;">
                Agency Partner Network Registration
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeContact}</strong>,
              </p>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #475569;">
                Thank you for applying to partner with QuoteMeTrip on behalf of <strong>${safeAgency}</strong>. Please confirm your email address using the code below:
              </p>
              <div style="background-color: #F8FAFC; border: 2px dashed #CBD5E1; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px;">
                <span style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #64748B; margin-bottom: 8px;">
                  Agency Verification Code
                </span>
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #0F172A; display: inline-block;">
                  ${otp}
                </span>
                <span style="display: block; font-size: 12.5px; color: #64748B; margin-top: 8px;">
                  Expires in <strong>${expiresInMinutes} minutes</strong>
                </span>
              </div>
              <div style="background-color: #EFF6FF; border-left: 4px solid #3B82F6; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="margin: 0; font-size: 12.5px; line-height: 1.5; color: #1E40AF;">
                  <strong>Next step:</strong> After email verification, complete your agency profile and compliance document submission for admin review.
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0 0 4px;">QuoteMeTrip Partner Portal · All rights reserved.</p>
              <p style="margin: 0;">This email was sent to ${safeAgency}. Please do not reply directly.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

export function getVerificationSuccessTemplate({ name, role = 'traveller' }) {
  const safeName = name ? escapeHtml(String(name).slice(0, 80)) : 'User';
  const isAgency = role === 'agency';

  const text = `Hello ${safeName},

Your email address has been verified successfully on QuoteMeTrip.

${isAgency
  ? 'Your agency email is now verified. You can now access your partner portal to upload compliance documents and view available travel requests.'
  : 'Your traveller account is fully activated. You can now post custom travel requests and receive tailored proposals from verified local agencies.'}

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Email Verified Successfully</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                Email Verified Successfully
              </h2>
              <p style="margin: 0 0 16px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeName}</strong>, your email address is now confirmed.
              </p>
              <p style="margin: 0 0 20px; font-size: 13.5px; line-height: 1.6; color: #475569;">
                ${isAgency
                  ? 'Your agency account email has been verified. You may proceed with profile onboarding and document verification.'
                  : 'Your account is ready! Create travel requests, explore destinations, and receive personalized quotes from reputable local agencies.'}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip · Welcome to seamless holiday planning</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* Phase 2: Category 1 — Travel Request Notifications                 */
/* ================================================================== */

/**
 * Agency New Trip Lead Notification Template
 */
export function getAgencyNewTripLeadTemplate({
  agencyName,
  contactPerson,
  requestId,
  destination,
  travelStartDate,
  travelEndDate,
  numberOfTravellers = 1,
  budgetEstimate = null,
  tripType = 'Custom Tour',
  portalUrl = 'https://agency.quotemetrip.com',
}) {
  const safeAgency = escapeHtml(agencyName || 'Partner Agency');
  const safeContact = escapeHtml(contactPerson || safeAgency);
  const safeDest = escapeHtml(destination || 'Turkey Tour');
  const safeType = escapeHtml(tripType);
  const safeDates = travelStartDate && travelEndDate
    ? `${escapeHtml(travelStartDate)} to ${escapeHtml(travelEndDate)}`
    : 'Dates Flexible';
  const safeBudget = budgetEstimate ? escapeHtml(budgetEstimate) : 'Standard / Competitive';
  const targetUrl = `${portalUrl}/requests/${encodeURIComponent(requestId)}`;

  const text = `Hello ${safeContact},

A new travel request matching your agency coverage has been submitted on QuoteMeTrip!

Request ID: #${requestId}
Destination: ${destination || 'Custom Tour'}
Trip Type: ${tripType}
Dates: ${safeDates}
Travellers: ${numberOfTravellers}
Budget Estimate: ${budgetEstimate || 'Flexible'}

Review the itinerary and submit your quotation:
${targetUrl}

Best regards,
The QuoteMeTrip Partner Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Matched Travel Request — #${requestId}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 540px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #0F172A; padding: 24px 32px; border-bottom: 3px solid #147D33;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip <span style="font-size: 13px; font-weight: 500; color: #10B981; margin-left: 6px;">Partner Network</span>
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                New Travel Lead Available
              </h2>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeContact}</strong> (${safeAgency}), a traveller just submitted a request that matches your operational areas:
              </p>
              <table role="presentation" width="100%" style="background-color: #F1F5F9; border-radius: 10px; padding: 16px; margin: 0 0 24px; font-size: 14px;">
                <tr>
                  <td style="padding: 6px 12px; color: #64748B; width: 35%;">Request ID:</td>
                  <td style="padding: 6px 12px; color: #0F172A; font-weight: 700;">#${requestId}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Destination:</td>
                  <td style="padding: 6px 12px; color: #0F172A; font-weight: 600;">${safeDest}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Trip Type:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeType}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Travel Dates:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeDates}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Group Size:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${numberOfTravellers} traveller(s)</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Budget:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeBudget}</td>
                </tr>
              </table>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${targetUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  View Request & Submit Quote
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip Partner Lead Dispatch</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/**
 * Traveller Request Submitted Confirmation Template
 */
export function getTravellerRequestSubmittedTemplate({
  travellerName,
  requestId,
  destination,
  tripType = 'Custom Tour',
  travelStartDate,
  travelEndDate,
  numberOfTravellers = 1,
  portalUrl = 'https://quotemetrip.com',
}) {
  const safeName = escapeHtml(travellerName || 'Traveller');
  const safeDest = escapeHtml(destination || 'Turkey Tour');
  const safeType = escapeHtml(tripType);
  const safeDates = travelStartDate && travelEndDate
    ? `${escapeHtml(travelStartDate)} to ${escapeHtml(travelEndDate)}`
    : 'Dates Flexible';
  const targetUrl = `${portalUrl}/requests/${encodeURIComponent(requestId)}`;

  const text = `Hello ${safeName},

Your custom travel request #${requestId} has been published successfully on QuoteMeTrip!

Destination: ${destination || 'Custom Tour'}
Trip Type: ${tripType}
Dates: ${safeDates}
Travellers: ${numberOfTravellers}

What happens next:
1. Verified local travel agencies review your itinerary preferences.
2. Agencies submit competitive, customized quotation proposals.
3. You will receive an email as soon as each quote arrives.

View your request status:
${targetUrl}

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Travel Request Received — #${requestId}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                Travel Request Published
              </h2>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeName}</strong>, we have received your request <strong>#${requestId}</strong> and notified our verified local travel agencies.
              </p>
              <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin: 0 0 24px; font-size: 14px;">
                <p style="margin: 4px 0;"><strong>Destination:</strong> ${safeDest}</p>
                <p style="margin: 4px 0;"><strong>Trip Type:</strong> ${safeType}</p>
                <p style="margin: 4px 0;"><strong>Travel Dates:</strong> ${safeDates}</p>
                <p style="margin: 4px 0;"><strong>Group Size:</strong> ${numberOfTravellers} traveller(s)</p>
              </div>
              <p style="margin: 0 0 20px; font-size: 13.5px; line-height: 1.6; color: #475569;">
                Local verified agencies are now preparing custom proposals for you. We will notify you whenever an agency submits a quotation.
              </p>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${targetUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  Track Your Request
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip · Travel planning made simple</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* Phase 2: Category 2 — Quotation Notifications                      */
/* ================================================================== */

/**
 * Traveller Quotation Received / Revised Template
 */
export function getTravellerNewQuotationTemplate({
  travellerName,
  agencyName,
  quotationId,
  requestId,
  destination,
  price,
  currency = 'EUR',
  isRevision = false,
  portalUrl = 'https://quotemetrip.com',
}) {
  const safeTraveller = escapeHtml(travellerName || 'Traveller');
  const safeAgency = escapeHtml(agencyName || 'A Partner Agency');
  const safeDest = escapeHtml(destination || 'Your trip');
  const safeCurrency = escapeHtml(currency || 'EUR');
  const formattedPrice = price ? `${safeCurrency} ${Number(price).toLocaleString()}` : 'Price details in quote';
  const actionWord = isRevision ? 'Revised' : 'New';
  const targetUrl = `${portalUrl}/requests/${encodeURIComponent(requestId)}?quote=${encodeURIComponent(quotationId)}`;

  const text = `Hello ${safeTraveller},

${safeAgency} has submitted a ${actionWord.toLowerCase()} quotation proposal for your trip: "${destination || 'Custom Tour'}"!

Proposal Details:
- Quote ID: #${quotationId}
- Agency: ${agencyName || 'Partner Agency'}
- Total Price: ${formattedPrice}

Review the full proposal, inclusions, and itinerary:
${targetUrl}

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${actionWord} Quotation from ${safeAgency}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                ${actionWord} Quotation Received
              </h2>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeTraveller}</strong>, <strong>${safeAgency}</strong> has sent you a ${actionWord.toLowerCase()} quotation proposal for <strong>${safeDest}</strong>:
              </p>
              <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px;">
                <span style="display: block; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #166534; margin-bottom: 6px;">
                  Quoted Price
                </span>
                <span style="font-size: 28px; font-weight: 800; color: #14532D; display: inline-block;">
                  ${formattedPrice}
                </span>
                <span style="display: block; font-size: 12px; color: #15803D; margin-top: 6px;">
                  Offered by <strong>${safeAgency}</strong>
                </span>
              </div>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${targetUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  Review Quotation & Inclusions
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip · Helping you find the perfect trip</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* Phase 2: Category 3 — Booking Confirmations                        */
/* ================================================================== */

/**
 * Traveller Booking Confirmation Template
 */
export function getTravellerBookingConfirmationTemplate({
  travellerName,
  agencyName,
  jobId,
  quotationId,
  destination,
  travelStartDate,
  travelEndDate,
  totalAmount,
  currency = 'EUR',
  agencyContact = {},
  portalUrl = 'https://quotemetrip.com',
}) {
  const safeTraveller = escapeHtml(travellerName || 'Traveller');
  const safeAgency = escapeHtml(agencyName || 'Partner Agency');
  const safeDest = escapeHtml(destination || 'Custom Tour');
  const safeDates = travelStartDate && travelEndDate
    ? `${escapeHtml(travelStartDate)} to ${escapeHtml(travelEndDate)}`
    : 'Confirmed with Agency';
  const safeCurrency = escapeHtml(currency || 'EUR');
  const formattedTotal = totalAmount ? `${safeCurrency} ${Number(totalAmount).toLocaleString()}` : 'Confirmed';
  const agencyPhone = agencyContact.phone ? escapeHtml(agencyContact.phone) : null;
  const agencyEmail = agencyContact.email ? escapeHtml(agencyContact.email) : null;
  const targetUrl = `${portalUrl}/bookings/${encodeURIComponent(jobId || quotationId)}`;

  const text = `Hello ${safeTraveller},

Congratulations! Your booking with ${safeAgency} has been confirmed on QuoteMeTrip.

Booking Reference: #${jobId || quotationId}
Agency: ${agencyName || 'Partner Agency'}
Destination: ${destination || 'Custom Tour'}
Dates: ${safeDates}
Agreed Total: ${formattedTotal}

Agency Direct Contact:
${agencyPhone ? `- Phone: ${agencyPhone}\n` : ''}${agencyEmail ? `- Email: ${agencyEmail}\n` : ''}

View your booking details:
${targetUrl}

Best regards,
The QuoteMeTrip Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Booking Confirmed — #${jobId || quotationId}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 540px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 28px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 22px; font-weight: 800;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 13px;">
                Booking Confirmation & Receipt
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <div style="background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 10px; padding: 16px; margin: 0 0 24px; text-align: center;">
                <span style="font-size: 24px; display: block; margin-bottom: 4px;">🎉</span>
                <strong style="color: #065F46; font-size: 16px;">Booking Confirmed!</strong>
                <p style="margin: 4px 0 0; color: #047857; font-size: 13px;">Reference: #${jobId || quotationId}</p>
              </div>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeTraveller}</strong>, your quotation with <strong>${safeAgency}</strong> has been successfully accepted!
              </p>
              <table role="presentation" width="100%" style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin: 0 0 24px; font-size: 14px;">
                <tr>
                  <td style="padding: 6px 12px; color: #64748B; width: 40%;">Service Provider:</td>
                  <td style="padding: 6px 12px; color: #0F172A; font-weight: 700;">${safeAgency}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Destination:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeDest}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Travel Dates:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeDates}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Agreed Total:</td>
                  <td style="padding: 6px 12px; color: #147D33; font-weight: 700; font-size: 15px;">${formattedTotal}</td>
                </tr>
              </table>
              ${(agencyPhone || agencyEmail) ? `
              <div style="background-color: #EFF6FF; border-left: 4px solid #3B82F6; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="margin: 0 0 6px; font-size: 12.5px; font-weight: 700; color: #1E40AF;">Direct Agency Contact:</p>
                ${agencyPhone ? `<p style="margin: 2px 0; font-size: 13px; color: #1E3A8A;">📞 Phone: <strong>${agencyPhone}</strong></p>` : ''}
                ${agencyEmail ? `<p style="margin: 2px 0; font-size: 13px; color: #1E3A8A;">✉️ Email: <strong>${agencyEmail}</strong></p>` : ''}
              </div>` : ''}
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${targetUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  View Booking Hub
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip · Have a wonderful trip!</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/**
 * Agency Booking Notification Template (Authorized Contact Revealed)
 */
export function getAgencyBookingNotificationTemplate({
  agencyName,
  contactPerson,
  jobId,
  quotationId,
  destination,
  totalAmount,
  currency = 'EUR',
  travellerContact = {},
  portalUrl = 'https://agency.quotemetrip.com',
}) {
  const safeAgency = escapeHtml(agencyName || 'Agency Partner');
  const safeContact = escapeHtml(contactPerson || safeAgency);
  const safeDest = escapeHtml(destination || 'Custom Tour');
  const safeCurrency = escapeHtml(currency || 'EUR');
  const formattedTotal = totalAmount ? `${safeCurrency} ${Number(totalAmount).toLocaleString()}` : 'Confirmed';
  const travellerName = escapeHtml(travellerContact.name || 'Traveller');
  const travellerEmail = travellerContact.email ? escapeHtml(travellerContact.email) : null;
  const travellerPhone = travellerContact.phone ? escapeHtml(travellerContact.phone) : null;
  const targetUrl = `${portalUrl}/jobs/${encodeURIComponent(jobId || quotationId)}`;

  const text = `Hello ${safeContact},

Great news! Your quotation for "${destination || 'Custom Tour'}" has been accepted by the traveller.

Job Reference: #${jobId || quotationId}
Quotation Reference: #${quotationId}
Confirmed Value: ${formattedTotal}

Authorized Traveller Contact Details:
- Name: ${travellerContact.name || 'Traveller'}
${travellerEmail ? `- Email: ${travellerEmail}\n` : ''}${travellerPhone ? `- Phone: ${travellerPhone}\n` : ''}

Access the job workspace to coordinate logistics:
${targetUrl}

Best regards,
The QuoteMeTrip Partner Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Quotation Accepted — Booking #${jobId || quotationId}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 540px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #0F172A; padding: 24px 32px; border-bottom: 3px solid #147D33;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip <span style="font-size: 13px; font-weight: 500; color: #10B981; margin-left: 6px;">Partner Network</span>
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                Booking Confirmed!
              </h2>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeContact}</strong>, the traveller has accepted your quotation for <strong>${safeDest}</strong>.
              </p>
              <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px; padding: 16px; margin: 0 0 20px;">
                <p style="margin: 4px 0; font-size: 14px;"><strong>Job ID:</strong> #${jobId || quotationId}</p>
                <p style="margin: 4px 0; font-size: 14px;"><strong>Confirmed Amount:</strong> ${formattedTotal}</p>
              </div>
              <div style="background-color: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 10px; padding: 16px; margin: 0 0 24px;">
                <h3 style="margin: 0 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #1E40AF;">
                  Revealed Traveller Contacts
                </h3>
                <p style="margin: 4px 0; font-size: 13.5px; color: #1E3A8A;"><strong>Name:</strong> ${travellerName}</p>
                ${travellerEmail ? `<p style="margin: 4px 0; font-size: 13.5px; color: #1E3A8A;"><strong>Email:</strong> ${travellerEmail}</p>` : ''}
                ${travellerPhone ? `<p style="margin: 4px 0; font-size: 13.5px; color: #1E3A8A;"><strong>Phone:</strong> ${travellerPhone}</p>` : ''}
              </div>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${targetUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  Manage Job & Itinerary
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip Partner Portal</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* Phase 2: Category 4 — Payment & Membership Notifications           */
/* ================================================================== */

/**
 * Genuine Payment Confirmation / Receipt Template
 */
export function getAgencyPaymentConfirmationTemplate({
  agencyName,
  paymentReference,
  amount,
  currency = 'EUR',
  planName = 'Partner Membership',
  paymentDate = null,
  portalUrl = 'https://agency.quotemetrip.com',
}) {
  const safeAgency = escapeHtml(agencyName || 'Agency Partner');
  const safeRef = escapeHtml(paymentReference || `REC-${Date.now()}`);
  const safePlan = escapeHtml(planName || 'Partner Membership');
  const safeCurrency = escapeHtml(currency || 'EUR');
  const formattedAmount = amount ? `${safeCurrency} ${Number(amount).toLocaleString()}` : 'Confirmed';
  const dateStr = paymentDate ? escapeHtml(paymentDate) : new Date().toLocaleDateString('en-GB');

  const text = `Hello ${safeAgency},

Payment received! Your payment for "${planName}" has been successfully confirmed.

Receipt / Reference: ${paymentReference || 'N/A'}
Date: ${dateStr}
Plan: ${planName}
Amount Paid: ${formattedAmount}

You can view your invoices and subscription details in your billing dashboard:
${portalUrl}/billing

Best regards,
The QuoteMeTrip Accounts Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Payment Receipt — ${safeRef}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #147D33; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 13px;">
                Official Payment Receipt
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeAgency}</strong>, we have received your payment:
              </p>
              <table role="presentation" width="100%" style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin: 0 0 24px; font-size: 14px;">
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Receipt Reference:</td>
                  <td style="padding: 6px 12px; color: #0F172A; font-weight: 700;">${safeRef}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Date:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${dateStr}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Item / Plan:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safePlan}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Total Amount:</td>
                  <td style="padding: 6px 12px; color: #147D33; font-weight: 800;">${formattedAmount}</td>
                </tr>
              </table>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${portalUrl}/billing" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  View Billing History
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip Billing & Finance</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/**
 * Agency Membership Activation Confirmation Template
 */
export function getAgencyMembershipActivatedTemplate({
  agencyName,
  planName = 'Partner Plan',
  quotaLimit = 'Standard',
  expiresAt = null,
  portalUrl = 'https://agency.quotemetrip.com',
}) {
  const safeAgency = escapeHtml(agencyName || 'Agency Partner');
  const safePlan = escapeHtml(planName || 'Partner Plan');
  const safeQuota = escapeHtml(String(quotaLimit));
  const safeExpiry = expiresAt ? escapeHtml(expiresAt) : 'Active / Auto-renewing';

  const text = `Hello ${safeAgency},

Your QuoteMeTrip agency membership plan "${planName}" is now active!

Plan Details:
- Plan: ${planName}
- Lead Quota: ${quotaLimit}
- Expiration / Renewal: ${safeExpiry}

You can now submit proposals for travel leads across Turkey.

Visit your partner portal:
${portalUrl}

Best regards,
The QuoteMeTrip Partner Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Membership Activated — ${safePlan}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: #0F172A; padding: 24px 32px; border-bottom: 3px solid #147D33;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip <span style="font-size: 13px; font-weight: 500; color: #10B981; margin-left: 6px;">Partner Network</span>
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                Membership Plan Activated
              </h2>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeAgency}</strong>, your membership is active and your lead quotes are enabled:
              </p>
              <table role="presentation" width="100%" style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin: 0 0 24px; font-size: 14px;">
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Current Tier:</td>
                  <td style="padding: 6px 12px; color: #0F172A; font-weight: 700;">${safePlan}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Lead Allowance:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeQuota}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 12px; color: #64748B;">Valid Until:</td>
                  <td style="padding: 6px 12px; color: #0F172A;">${safeExpiry}</td>
                </tr>
              </table>
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${portalUrl}/leads" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  Explore Available Leads
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip Partner Network</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

/* ================================================================== */
/* Phase 2: Category 5 — Agency Lifecycle (Approved / Rejected / Suspended) */
/* ================================================================== */

/**
 * Agency Status Update Template (Approved, Rejected, Suspended)
 */
export function getAgencyStatusTemplate({
  agencyName,
  contactPerson,
  status, // 'approved', 'rejected', 'suspended'
  reason = null,
  portalUrl = 'https://agency.quotemetrip.com',
}) {
  const safeAgency = escapeHtml(agencyName || 'Agency Partner');
  const safeContact = escapeHtml(contactPerson || safeAgency);
  const normalizedStatus = String(status || '').toLowerCase();
  const safeReason = reason ? escapeHtml(reason) : null;

  let title = 'Agency Account Update';
  let bannerColor = '#0F172A';
  let heading = 'Account Status Notification';
  let bodyMessage = '';

  if (normalizedStatus === 'approved') {
    title = 'Agency Approved — QuoteMeTrip Partner Network';
    bannerColor = '#147D33';
    heading = 'Congratulations! Your Agency is Approved';
    bodyMessage = `We are pleased to inform you that <strong>${safeAgency}</strong> has been verified and approved as an official partner on QuoteMeTrip. You may now log in to review travel leads and submit quotations.`;
  } else if (normalizedStatus === 'rejected') {
    title = 'Agency Application Notice — QuoteMeTrip';
    bannerColor = '#991B1B';
    heading = 'Agency Application Update';
    bodyMessage = `After careful review, we regret to inform you that we cannot approve the partner application for <strong>${safeAgency}</strong> at this time.`;
  } else if (normalizedStatus === 'suspended') {
    title = 'Agency Account Notice — QuoteMeTrip';
    bannerColor = '#B45309';
    heading = 'Agency Account Suspended';
    bodyMessage = `This is to notify you that the partner account for <strong>${safeAgency}</strong> has been temporarily suspended pending administrative review.`;
  } else {
    bodyMessage = `Your agency account status has been updated to: <strong>${escapeHtml(normalizedStatus)}</strong>.`;
  }

  const text = `Hello ${safeContact},

${heading}

${bodyMessage.replace(/<[^>]+>/g, '')}
${reason ? `\nReason / Notes:\n${reason}\n` : ''}
${normalizedStatus === 'approved' ? `\nAccess your partner portal:\n${portalUrl}\n` : ''}

If you have questions regarding this decision, please contact partner support at support@quotemetrip.com.

Best regards,
The QuoteMeTrip Partner Team
`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); border: 1px solid #E2E8F0;">
          <tr>
            <td style="background-color: ${bannerColor}; padding: 24px 32px; text-align: left;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 20px; font-weight: 800;">
                QuoteMeTrip
              </h1>
              <p style="margin: 4px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 13px;">
                Agency Partner Network
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 32px 24px;">
              <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0F172A;">
                ${heading}
              </h2>
              <p style="margin: 0 0 16px; font-size: 14.5px; line-height: 1.6; color: #334155;">
                Hello <strong>${safeContact}</strong>,
              </p>
              <p style="margin: 0 0 20px; font-size: 14.5px; line-height: 1.6; color: #475569;">
                ${bodyMessage}
              </p>
              ${safeReason ? `
              <div style="background-color: #FEF2F2; border-left: 4px solid #EF4444; padding: 12px 16px; border-radius: 6px; margin: 0 0 24px;">
                <p style="margin: 0 0 4px; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #991B1B;">Details / Reason:</p>
                <p style="margin: 0; font-size: 13.5px; line-height: 1.5; color: #7F1D1D;">${safeReason}</p>
              </div>` : ''}
              ${normalizedStatus === 'approved' ? `
              <div style="text-align: center; margin: 0 0 24px;">
                <a href="${portalUrl}" style="background-color: #147D33; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
                  Go to Partner Portal
                </a>
              </div>` : ''}
              <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #64748B;">
                Need help or clarification? Contact us at <a href="mailto:support@quotemetrip.com" style="color: #147D33;">support@quotemetrip.com</a>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #F1F5F9; text-align: center; font-size: 12px; color: #94A3B8;">
              <p style="margin: 0;">QuoteMeTrip Partner Governance</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}
