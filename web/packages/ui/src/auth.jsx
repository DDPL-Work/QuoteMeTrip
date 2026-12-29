// @troublefree/ui — shared authentication primitives (Phase 3).
//
// Reusable, unbranded auth UI used by the Traveller, Agency, and Admin
// apps: layout, form field, password input, loading button, and error
// display. Application-specific forms and pages stay in each app.

import { useState } from 'react';
import './auth-premium.css';

export function AuthLayout({ title, subtitle, children, brand }) {
  return (
    <main className="auth-shell">
      <div className="auth-bg-media" aria-hidden="true" />
      <div className="auth-bg-overlay" aria-hidden="true" />
      <div className="auth-orb auth-orb-1" aria-hidden="true" />
      <div className="auth-orb auth-orb-2" aria-hidden="true" />

      <div className="auth-stage">
        <aside className="auth-showcase" aria-hidden="true">
          <div className="auth-showcase-pill">
            <span className="auth-showcase-dot" />
            Verified Travel Marketplace
          </div>
          <p className="auth-showcase-heading">
            Curated journeys, crafted by <span>local experts</span>.
          </p>
          <p className="auth-showcase-copy">
            Connect directly with verified travel agencies, compare bespoke multi-service quotes, and manage every booking in one seamless workspace.
          </p>
          <div className="auth-showcase-features">
            <div className="auth-showcase-feat">
              <span className="auth-showcase-feat-icon">✦</span>
              <div>
                <strong>Verified Partners</strong>
                <span>Manually reviewed &amp; licensed agencies</span>
              </div>
            </div>
            <div className="auth-showcase-feat">
              <span className="auth-showcase-feat-icon">✦</span>
              <div>
                <strong>Custom Proposals</strong>
                <span>Side-by-side itineraries &amp; pricing</span>
              </div>
            </div>
            <div className="auth-showcase-feat">
              <span className="auth-showcase-feat-icon">✦</span>
              <div>
                <strong>End-to-End Tracking</strong>
                <span>From request to confirmed journey</span>
              </div>
            </div>
          </div>
          <div className="auth-showcase-destinations">
            <span>Istanbul</span>
            <span>Cappadocia</span>
            <span>Bodrum</span>
            <span>Antalya</span>
          </div>
        </aside>

        <section className="auth-card" aria-label={title}>
          {brand ? brand : null}
          {title ? <h1>{title}</h1> : null}
          {subtitle ? <p className="auth-subtitle">{subtitle}</p> : null}
          {children}
        </section>
      </div>
    </main>
  );
}

export function FormField({ id, label, error, children }) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="auth-field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PasswordInput({
  id,
  name,
  autoComplete = 'current-password',
  required = true,
  disabled = false,
  ...props
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-password">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        minLength={8}
        {...props}
      />
      <button
        type="button"
        className="auth-password-toggle"
        onClick={() => setVisible((value) => !value)}
        aria-pressed={visible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        disabled={disabled}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export function LoadingButton({ loading, children, ...props }) {
  return (
    <button type="submit" className="auth-submit" disabled={loading || props.disabled} {...props}>
      {loading ? 'Please wait…' : children}
    </button>
  );
}

export function AuthError({ error }) {
  if (!error) return null;
  return (
    <p className="auth-error" role="alert">
      {error}
    </p>
  );
}
