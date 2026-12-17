import { useState, useEffect, useRef } from 'react';
import { useI18n } from '@troublefree/i18n';

const OTP_PATTERN = /^\d{6}$/;
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Universal Email Verification Modal (Traveller & Agency)
 *
 * Implements:
 * - 6-digit OTP code verification
 * - 60-second resend cooldown timer
 * - Resend code trigger
 * - Error alerts with attempt counters
 * - Success state with onVerified callback
 */
export function EmailVerificationModal({
  isOpen,
  onClose,
  email: initialEmail = '',
  role = 'traveller',
  authApi,
  onVerified,
  autoSendOnOpen = false,
}) {
  const { t } = useI18n();

  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingInitial, setSendingInitial] = useState(false);
  const [otpSent, setOtpSent] = useState(!autoSendOnOpen);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(autoSendOnOpen ? 0 : RESEND_COOLDOWN_SECONDS);
  const [success, setSuccess] = useState(false);

  const timerRef = useRef(null);
  const inFlightSendRef = useRef(false);
  const lastSentAtRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (initialEmail) {
      setEmail(initialEmail);
    }
  }, [initialEmail]);

  const startCooldown = (initialSeconds = RESEND_COOLDOWN_SECONDS) => {
    setCooldown(initialSeconds);
    if (timerRef.current) clearInterval(timerRef.current);
    if (initialSeconds <= 0) return;
    timerRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    if (!isOpen) return;

    setOtp('');
    setError('');
    setSuccess(false);

    if (!autoSendOnOpen) {
      setSendingInitial(false);
      setOtpSent(true);
      startCooldown(RESEND_COOLDOWN_SECONDS);
      return;
    }

    const targetEmail = (initialEmail || email || '').trim();
    const elapsedSec = lastSentAtRef.current
      ? Math.floor((Date.now() - lastSentAtRef.current) / 1000)
      : RESEND_COOLDOWN_SECONDS;

    if (lastSentAtRef.current && elapsedSec < RESEND_COOLDOWN_SECONDS) {
      setSendingInitial(false);
      setOtpSent(true);
      startCooldown(RESEND_COOLDOWN_SECONDS - elapsedSec);
      return;
    }

    const sendFn = authApi?.resendVerification || authApi?.sendVerificationOtp;
    if (!sendFn || !targetEmail || inFlightSendRef.current) {
      return;
    }

    inFlightSendRef.current = true;
    setSendingInitial(true);
    setOtpSent(false);
    setCooldown(0);

    Promise.resolve(sendFn({ email: targetEmail }))
      .then(() => {
        if (!isMountedRef.current) return;
        lastSentAtRef.current = Date.now();
        setOtpSent(true);
        startCooldown(RESEND_COOLDOWN_SECONDS);
      })
      .catch((err) => {
        if (!isMountedRef.current) return;
        const isCooldownError =
          err?.code === 'AUTH_OTP_COOLDOWN' || err?.status === 429 || err?.statusCode === 429;
        if (isCooldownError) {
          setOtpSent(true);
          startCooldown(RESEND_COOLDOWN_SECONDS);
        } else {
          setOtpSent(false);
          setCooldown(0);
        }
        setError(
          err?.message || t('auth.sendFailed', 'Failed to send verification code. Please try again.'),
        );
      })
      .finally(() => {
        inFlightSendRef.current = false;
        if (isMountedRef.current) {
          setSendingInitial(false);
        }
      });
  }, [isOpen, autoSendOnOpen]);

  const handleVerifyOtp = async (e) => {
    e?.preventDefault();
    const cleanOtp = otp.trim();

    if (!OTP_PATTERN.test(cleanOtp)) {
      setError(t('auth.invalidOtpLength', 'Please enter a valid 6-digit verification code.'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      if (authApi?.verifyEmail) {
        const res = await authApi.verifyEmail({ email: email.trim(), otp: cleanOtp });
        setSuccess(true);
        if (onVerified) {
          onVerified(res?.user || res?.data?.user);
        }
      } else {
        setSuccess(true);
      }
    } catch (err) {
      setError(err?.message || t('auth.verifyFailed', 'Invalid or expired verification code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending || sendingInitial || inFlightSendRef.current) return;
    inFlightSendRef.current = true;
    setResending(true);
    setError('');

    try {
      if (authApi?.resendVerification) {
        await authApi.resendVerification({ email: email.trim() });
      } else if (authApi?.sendVerificationOtp) {
        await authApi.sendVerificationOtp({ email: email.trim() });
      }
      lastSentAtRef.current = Date.now();
      setOtpSent(true);
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err?.message || t('auth.resendFailed', 'Failed to resend code. Please try again.'));
    } finally {
      inFlightSendRef.current = false;
      setResending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          border: '1px solid #E2E8F0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header Banner */}
        <div
          style={{
            backgroundColor: role === 'agency' ? '#0F172A' : '#147D33',
            padding: '24px 28px',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, letterSpacing: '-0.02em' }}>
              {t('auth.verifyEmailTitle', 'Verify Your Email')}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'rgba(255, 255, 255, 0.85)' }}>
              {role === 'agency'
                ? t('auth.agencyVerifySubtitle', 'Corporate Email Confirmation')
                : t('auth.travellerVerifySubtitle', 'Activate Your Traveller Account')}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '20px',
                cursor: 'pointer',
                padding: '4px 8px',
                borderRadius: '8px',
                opacity: 0.85,
              }}
            >
              ✕
            </button>
          )}
        </div>

        {/* Content Body */}
        <div style={{ padding: '28px' }}>
          {success ? (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  backgroundColor: '#DCFCE7',
                  color: '#166534',
                  fontSize: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px',
                  fontWeight: 800,
                }}
              >
                ✓
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: '#0F172A' }}>
                {t('auth.emailVerifiedSuccess', 'Email Verified Successfully!')}
              </h3>
              <p style={{ margin: '0 0 24px', fontSize: '14px', color: '#64748B', lineHeight: 1.5 }}>
                {role === 'agency'
                  ? t(
                      'auth.agencyVerifiedNextStep',
                      'Your corporate email has been verified. You can now complete your agency profile and compliance documents.',
                    )
                  : t(
                      'auth.travellerVerifiedNextStep',
                      'Your account is now fully active. You can create customized trip requests and receive proposals.',
                    )}
              </p>
              <button
                type="button"
                onClick={onClose}
                style={{
                  width: '100%',
                  padding: '12px 20px',
                  backgroundColor: '#147D33',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '14px',
                  border: 'none',
                  borderRadius: '10px',
                  cursor: 'pointer',
                }}
              >
                {t('common.continue', 'Continue')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtp}>
              <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#475569', lineHeight: 1.6 }}>
                {sendingInitial
                  ? t(
                      'auth.otpSendingNotice',
                      'Sending a 6-digit verification code to your email...',
                    )
                  : otpSent
                    ? t(
                        'auth.otpSentNotice',
                        'We sent a 6-digit verification code to your email. Enter it below to confirm your address:',
                      )
                    : t(
                        'auth.otpSendFailedNotice',
                        'Enter your 6-digit verification code below or request a new code:',
                      )}
              </p>

              {email && (
                <div
                  style={{
                    backgroundColor: '#F1F5F9',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    color: '#334155',
                    fontWeight: 600,
                    marginBottom: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <span>✉</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  style={{
                    backgroundColor: '#FEF2F2',
                    borderLeft: '4px solid #EF4444',
                    color: '#991B1B',
                    padding: '10px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    lineHeight: 1.4,
                    marginBottom: '16px',
                  }}
                >
                  {error}
                </div>
              )}

              {/* 6-Digit OTP Field */}
              <div style={{ marginBottom: '20px' }}>
                <label
                  htmlFor="verification-otp-input"
                  style={{
                    display: 'block',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: '#334155',
                    marginBottom: '8px',
                  }}
                >
                  {t('auth.enterOtpCode', '6-Digit Verification Code')}
                </label>
                <input
                  id="verification-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '12px',
                    fontSize: '26px',
                    fontWeight: 800,
                    letterSpacing: '8px',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                    borderRadius: '10px',
                    border: '1.5px solid #CBD5E1',
                    outline: 'none',
                    backgroundColor: '#F8FAFC',
                    color: '#0F172A',
                  }}
                />
                <span style={{ display: 'block', fontSize: '12px', color: '#64748B', marginTop: '6px' }}>
                  {t('auth.otpExpiryHint', 'Code valid for 15 minutes.')}
                </span>
              </div>

              {/* Action Buttons */}
              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                style={{
                  width: '100%',
                  padding: '12px 20px',
                  backgroundColor: '#147D33',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '14.5px',
                  border: 'none',
                  borderRadius: '10px',
                  cursor: loading || otp.length !== 6 ? 'not-allowed' : 'pointer',
                  opacity: loading || otp.length !== 6 ? 0.65 : 1,
                  boxShadow: '0 2px 4px rgba(20, 125, 51, 0.2)',
                  marginBottom: '16px',
                  transition: 'background 0.15s ease',
                }}
              >
                {loading ? t('common.verifying', 'Verifying...') : t('auth.verifyCodeBtn', 'Verify Email')}
              </button>

              {/* Resend Cooldown */}
              <div style={{ textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={cooldown > 0 || resending || sendingInitial}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '13px',
                    color: cooldown > 0 || sendingInitial ? '#94A3B8' : '#147D33',
                    fontWeight: 600,
                    cursor: cooldown > 0 || resending || sendingInitial ? 'not-allowed' : 'pointer',
                    textDecoration: cooldown > 0 || sendingInitial ? 'none' : 'underline',
                  }}
                >
                  {sendingInitial || resending
                    ? t('common.sending', 'Sending...')
                    : cooldown > 0
                      ? `${t('auth.resendCodeIn', 'Resend code in')} ${cooldown}s`
                      : t('auth.resendCode', 'Didn\'t receive a code? Resend')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

