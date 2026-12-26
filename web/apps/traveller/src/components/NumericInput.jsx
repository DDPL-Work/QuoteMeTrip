import { useState, useEffect } from 'react';

/**
 * Mobile- and desktop-friendly controlled numeric input.
 * Allows clearing the field while typing (preventing "1" -> backspace -> "1"
 * -> type "2" -> "12") and clamps/falls back cleanly on blur.
 */
export function NumericInput({
  value,
  onValueChange,
  min = 0,
  max,
  defaultValue,
  allowDecimal = false,
  onBlur,
  onFocus,
  ...rest
}) {
  const formatVal = (v) => (v === null || v === undefined || Number.isNaN(v) ? '' : String(v));
  const [draft, setDraft] = useState(() => formatVal(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, focused]);

  const parseVal = (raw) => (allowDecimal ? parseFloat(raw) : parseInt(raw, 10));

  const clamp = (num) => {
    let next = num;
    if (typeof min === 'number' && next < min) next = min;
    if (typeof max === 'number' && next > max) next = max;
    return next;
  };

  const handleFocus = (e) => {
    setFocused(true);
    if (typeof e.target.select === 'function') {
      try {
        e.target.select();
      } catch {
        // Some mobile browsers ignore select() on number inputs
      }
    }
    onFocus?.(e);
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    setDraft(raw);
    if (raw === '' || raw === '-' || raw === '.') return;
    const parsed = parseVal(raw);
    if (!Number.isFinite(parsed)) return;
    onValueChange?.(clamp(parsed));
  };

  const handleBlur = (e) => {
    setFocused(false);
    const parsed = parseVal(draft);
    if (draft === '' || !Number.isFinite(parsed)) {
      const fallback =
        defaultValue !== undefined ? defaultValue : typeof min === 'number' ? min : 0;
      setDraft(String(fallback));
      onValueChange?.(fallback);
    } else {
      const clamped = clamp(parsed);
      setDraft(String(clamped));
      onValueChange?.(clamped);
    }
    onBlur?.(e);
  };

  return (
    <input
      type="number"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      min={min}
      max={max}
      value={draft}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      {...rest}
    />
  );
}
