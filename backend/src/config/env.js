/**
 * Environment configuration & startup validator (Phase 9).
 *
 * Validates required configuration at boot time without exposing secrets.
 * Supports graceful degraded mode for optional third-party providers.
 */
import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { isLoopbackHost } from './database.js';
import { assertStagingDatabaseSafety } from './staging-guard.js';
dotenv.config();

const BASE_REQUIRED_IN_PRODUCTION = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
];

export function validateEnvironment() {
  const isProduction = process.env.NODE_ENV === 'production';
  const isStaging = process.env.NODE_ENV === 'staging';
  const missing = [];

  if (isStaging) {
    // 1. Invoke centralized staging database safety guard
    assertStagingDatabaseSafety(process.env);

    // 2. Validate essential staging credentials
    const stagingRequired = [
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'DB_USER',
      'DB_PASSWORD',
    ];
    for (const key of stagingRequired) {
      if (!process.env[key] || process.env[key].trim() === '') {
        missing.push(key);
      }
    }

    if (missing.length > 0) {
      const errorMsg = `[CRITICAL] Server startup failed. Missing required staging environment variables: ${missing.join(', ')}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    // 3. JWT Secret Length & Randomness Verification (minimum 32 chars)
    if ((process.env.JWT_ACCESS_SECRET || '').trim().length < 32) {
      const errorMsg = '[CRITICAL] Staging security requirement: JWT_ACCESS_SECRET must be at least 32 characters in staging.';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }
    if ((process.env.JWT_REFRESH_SECRET || '').trim().length < 32) {
      const errorMsg = '[CRITICAL] Staging security requirement: JWT_REFRESH_SECRET must be at least 32 characters in staging.';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    // 4. CORS Origin Configuration Verification
    const corsOrigins = [process.env.WEB_TRAVELLER_URL, process.env.WEB_AGENCY_URL, process.env.WEB_ADMIN_URL];
    for (const origin of corsOrigins) {
      if (origin && origin.trim() !== '') {
        try {
          new URL(origin);
        } catch {
          const errorMsg = `[CRITICAL] Staging configuration error: Invalid CORS origin URL "${origin}".`;
          console.error(errorMsg);
          throw new Error(errorMsg);
        }
      }
    }
  }

  if (isProduction) {
    const isLoopback = isLoopbackHost(process.env.DB_HOST);
    const required = [...BASE_REQUIRED_IN_PRODUCTION];
    if (!isLoopback) {
      required.push('DB_SSL_CA_PATH');
    }

    for (const key of required) {
      if (!process.env[key] || process.env[key].trim() === '') {
        missing.push(key);
      }
    }

    if (missing.length > 0) {
      const errorMsg = `[CRITICAL] Server startup failed. Missing required production environment variables: ${missing.join(', ')}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    const dbPort = Number(process.env.DB_PORT);
    if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
      const errorMsg = `[CRITICAL] Server startup failed. DB_PORT must be a valid integer between 1 and 65535, received: ${process.env.DB_PORT}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    if (process.env.DB_SSL_CA_PATH && process.env.DB_SSL_CA_PATH.trim() !== '') {
      const caPath = process.env.DB_SSL_CA_PATH.trim();
      if (!existsSync(caPath)) {
        const errorMsg = `[CRITICAL] Server startup failed. DB_SSL_CA_PATH file does not exist: ${caPath}`;
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
    }

    // Production Email Provider Configuration Validation
    const emailProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
    const effectiveProvider = emailProvider || (process.env.RESEND_API_KEY ? 'resend' : (process.env.SMTP_HOST ? 'smtp' : ''));

    if (effectiveProvider === 'mock') {
      const errorMsg = '[CRITICAL] Server startup failed. Mock email provider (EMAIL_PROVIDER=mock) is strictly forbidden in production.';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    if (effectiveProvider === 'resend') {
      if (!process.env.RESEND_API_KEY || process.env.RESEND_API_KEY.trim() === '') {
        const errorMsg = '[CRITICAL] Server startup failed. RESEND_API_KEY is required when EMAIL_PROVIDER=resend in production.';
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
    } else if (effectiveProvider === 'smtp') {
      const smtpMissing = [];
      if (!process.env.SMTP_HOST || process.env.SMTP_HOST.trim() === '') smtpMissing.push('SMTP_HOST');
      if (!process.env.SMTP_USER || process.env.SMTP_USER.trim() === '') smtpMissing.push('SMTP_USER');
      if (!process.env.SMTP_PASS || process.env.SMTP_PASS.trim() === '') smtpMissing.push('SMTP_PASS');
      if (smtpMissing.length > 0) {
        const errorMsg = `[CRITICAL] Server startup failed. Missing required SMTP configuration in production: ${smtpMissing.join(', ')}`;
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
    } else {
      const errorMsg = '[CRITICAL] Server startup failed. A production email provider must be configured (set EMAIL_PROVIDER=resend with RESEND_API_KEY, or EMAIL_PROVIDER=smtp with SMTP credentials).';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Validate Sender Address Format in production
    const senderAddress = process.env.RESEND_FROM_EMAIL || process.env.SMTP_FROM || 'QuoteMeTrip <noreply@quotemetrip.com>';
    const rawEmailMatch = senderAddress.match(/<([^>]+)>/) || [null, senderAddress.trim()];
    const emailToCheck = rawEmailMatch[1] ? rawEmailMatch[1].trim() : '';
    const SENDER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!SENDER_EMAIL_REGEX.test(emailToCheck)) {
      const errorMsg = `[CRITICAL] Server startup failed. Invalid sender email format: "${senderAddress}". Expected valid email or "Name <email@domain.com>".`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }
  }

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '5001', 10),
    isProduction,
    isStaging,
    providers: {
      weather: Boolean(process.env.WEATHER_API_KEY),
      googleAuth: Boolean(process.env.GOOGLE_CLIENT_ID),
      email: Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST),
      sms: Boolean(process.env.SMS_API_KEY),
      firebase: Boolean(process.env.FIREBASE_PROJECT_ID),
    },
  };
}
