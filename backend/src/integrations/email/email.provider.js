/**
 * Centralized Email Provider Abstraction for QuoteMeTrip.
 *
 * Supports:
 * - Resend provider (official @resend Node.js SDK)
 * - SMTP provider (Nodemailer)
 * - Mock provider (Safe simulated delivery for development and tests)
 *
 * Selection driven by `EMAIL_PROVIDER=resend | smtp | mock`.
 */
import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { getEmailConfig } from './email.config.js';

let customProvider = null;
let activeProviderInstance = null;

export function setCustomProvider(provider) {
  customProvider = provider;
}

export function resetProvider() {
  customProvider = null;
  activeProviderInstance = null;
}

export function createMockProvider() {
  const history = [];
  return {
    name: 'mock',
    history,
    clearHistory: () => {
      history.length = 0;
    },
    sendMail: async (options) => {
      history.push({ ...options, timestamp: new Date() });
      const maskedTo = options.to ? String(options.to).replace(/(.{2})(.*)(@.*)/, '$1***$3') : 'unknown';
      console.log(`[EmailProvider:Mock] Email simulated: to=${maskedTo}, subject="${options.subject}"`);
      return {
        success: true,
        messageId: `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        provider: 'mock',
      };
    },
    verify: async () => true,
  };
}

export function createSmtpProvider(config = {}) {
  const smtp = config.smtp || config;
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.auth?.user,
      pass: smtp.auth?.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  return {
    name: 'smtp',
    transporter,
    sendMail: async (options) => {
      const info = await transporter.sendMail({
        from: options.from || smtp.from || config.from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        replyTo: options.replyTo,
      });
      return {
        success: true,
        messageId: info?.messageId || `smtp-${Date.now()}`,
        provider: 'smtp',
      };
    },
    verify: async () => transporter.verify(),
  };
}

export function createResendProvider(config = {}) {
  const resendConfig = config.resend || config;
  const apiKey = resendConfig.apiKey;
  const timeoutMs = Number(resendConfig.timeoutMs ?? config.timeoutMs ?? 15000);
  const resend = new Resend(apiKey);

  return {
    name: 'resend',
    client: resend,
    sendMail: async (options) => {
      const recipientList = Array.isArray(options.to) ? options.to : [options.to];
      const payload = {
        from: options.from || resendConfig.from || config.from,
        to: recipientList,
        subject: options.subject,
        html: options.html,
        text: options.text,
      };
      if (options.replyTo) payload.reply_to = options.replyTo;
      if (options.tags) payload.tags = options.tags;

      const controller = new AbortController();
      const timer = setTimeout(() => {
        const timeoutErr = new Error(`[Resend Error] Request timed out after ${timeoutMs}ms`);
        timeoutErr.code = 'ETIMEDOUT';
        controller.abort(timeoutErr);
      }, timeoutMs);

      let data;
      let error;
      try {
        ({ data, error } = await resend.emails.send(payload, { signal: controller.signal }));
      } finally {
        clearTimeout(timer);
      }

      if (error) {
        const err = new Error(`[Resend Error] ${error.name || 'APIError'}: ${error.message}`);
        if (error.statusCode !== undefined) err.statusCode = error.statusCode;
        else if (error.status !== undefined) err.statusCode = error.status;
        if (error.code !== undefined) err.code = error.code;
        else if (error.name !== undefined) err.code = error.name;
        throw err;
      }

      return {
        success: true,
        messageId: data?.id || `resend-${Date.now()}`,
        provider: 'resend',
      };
    },
    verify: async () => Boolean(apiKey),
  };
}

export function getProvider() {
  if (customProvider) {
    return customProvider;
  }

  if (activeProviderInstance) {
    return activeProviderInstance;
  }

  const config = getEmailConfig();
  const isProduction = process.env.NODE_ENV === 'production';

  if (config.provider === 'resend') {
    if (config.resend.isConfigured) {
      activeProviderInstance = createResendProvider(config);
    } else if (isProduction) {
      throw new Error('[EmailProvider] Critical: Production cannot fall back to Mock provider. RESEND_API_KEY is missing.');
    } else {
      console.warn('[EmailProvider] Resend selected but RESEND_API_KEY is not configured. Falling back to mock provider in non-production.');
      activeProviderInstance = createMockProvider();
    }
  } else if (config.provider === 'smtp') {
    if (config.smtp.isConfigured) {
      activeProviderInstance = createSmtpProvider(config);
    } else if (isProduction) {
      throw new Error('[EmailProvider] Critical: Production cannot fall back to Mock provider. SMTP configuration is missing.');
    } else {
      console.warn('[EmailProvider] SMTP selected but SMTP_HOST/SMTP_USER is not configured. Falling back to mock provider in non-production.');
      activeProviderInstance = createMockProvider();
    }
  } else if (config.provider === 'mock') {
    if (isProduction) {
      throw new Error('[EmailProvider] Critical: Mock email provider (EMAIL_PROVIDER=mock) is forbidden in production.');
    }
    activeProviderInstance = createMockProvider();
  } else {
    if (isProduction) {
      throw new Error('[EmailProvider] Critical: A valid production email provider must be configured.');
    }
    activeProviderInstance = createMockProvider();
  }

  return activeProviderInstance;
}
