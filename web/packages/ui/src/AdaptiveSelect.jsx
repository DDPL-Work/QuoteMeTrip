import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiChevronDown, FiSearch, FiX } from 'react-icons/fi';
import './AdaptiveSelect.css';

const MOBILE_QUERY = '(max-width: 767px)';

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(MOBILE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isMobile;
}

/**
 * AdaptiveSelect — Accessible select component.
 * - Desktop (>= 768px): renders a crisp styled native <select>.
 * - Mobile (< 768px): renders a 44px+ touch trigger opening a bottom-sheet picker
 *   with check/radio indicators, optional search, scroll lock, and Escape close.
 */
export function AdaptiveSelect({
  value,
  onChange,
  onValueChange,
  options = [],
  label,
  placeholder = 'Select an option',
  searchable,
  disabled = false,
  className = '',
  style,
  id,
  name,
  'aria-label': ariaLabel,
}) {
  const isMobile = useIsMobileViewport();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const triggerRef = useRef(null);
  const sheetRef = useRef(null);
  const closeBtnRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);
  const wasOpenRef = useRef(false);

  const normalized = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'string'
          ? { value: opt, label: opt }
          : {
              value: opt.value,
              label: opt.label ?? String(opt.value),
              description: opt.description,
              disabled: Boolean(opt.disabled),
            },
      ),
    [options],
  );

  const selectedOption = normalized.find((o) => String(o.value) === String(value));
  const showSearch = searchable !== undefined ? searchable : normalized.length > 6;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter(
      (o) =>
        String(o.label).toLowerCase().includes(q) ||
        String(o.description || '').toLowerCase().includes(q),
    );
  }, [normalized, query]);

  const emitChange = (nextVal) => {
    if (onValueChange) {
      onValueChange(nextVal);
    }
    if (onChange) {
      onChange({ target: { value: nextVal, name } });
    }
  };

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const focusTarget = showSearch ? searchInputRef.current : closeBtnRef.current;
      focusTarget?.focus?.();
      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
          return;
        }
        if (e.key === 'Tab' && sheetRef.current) {
          const focusables = Array.from(
            sheetRef.current.querySelectorAll(
              'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.getAttribute('aria-hidden') !== 'true');
          if (focusables.length === 0) {
            e.preventDefault();
            return;
          }
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement;
          if (!sheetRef.current.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
          } else if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', onKeyDown);
      };
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus?.();
    }
    return undefined;
  }, [open, showSearch]);

  const moveOptionFocus = (direction) => {
    const enabled = optionRefs.current.filter((el) => el && !el.disabled);
    if (enabled.length === 0) return;
    const currentIdx = enabled.indexOf(document.activeElement);
    let nextIdx = 0;
    if (direction === 'first') nextIdx = 0;
    else if (direction === 'last') nextIdx = enabled.length - 1;
    else if (direction === 'next') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % enabled.length;
    else if (direction === 'prev')
      nextIdx = currentIdx <= 0 ? enabled.length - 1 : currentIdx - 1;
    enabled[nextIdx]?.focus?.();
  };

  const handleListboxKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveOptionFocus('next');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveOptionFocus('prev');
    } else if (e.key === 'Home') {
      e.preventDefault();
      moveOptionFocus('first');
    } else if (e.key === 'End') {
      e.preventDefault();
      moveOptionFocus('last');
    }
  };

  if (!isMobile) {
    return (
      <select
        id={id}
        name={name}
        aria-label={ariaLabel || label}
        disabled={disabled}
        value={value}
        onChange={(e) => emitChange(e.target.value)}
        className={`qmt-adaptive-select-native ${className}`.trim()}
        style={{ cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
      >
        {!selectedOption && placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {normalized.map((opt) => (
          <option key={String(opt.value)} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  const sheetTitle = label || ariaLabel || placeholder;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
        className={`qmt-adaptive-trigger ${className}`.trim()}
        style={style}
      >
        <span className={selectedOption ? 'qmt-adaptive-value' : 'qmt-adaptive-placeholder'}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <FiChevronDown size={18} className="qmt-adaptive-chevron" aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="qmt-sheet-backdrop"
              role="presentation"
              onClick={() => setOpen(false)}
            >
              <div
                ref={sheetRef}
                className="qmt-sheet-panel"
                role="dialog"
                aria-modal="true"
                aria-label={sheetTitle}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="qmt-sheet-handle" aria-hidden="true" />
                <div className="qmt-sheet-header">
                  <h3 className="qmt-sheet-title">{sheetTitle}</h3>
                  <button
                    ref={closeBtnRef}
                    type="button"
                    className="qmt-sheet-close"
                    aria-label="Close"
                    onClick={() => setOpen(false)}
                  >
                    <FiX size={20} />
                  </button>
                </div>

                {showSearch && (
                  <div className="qmt-sheet-search-wrap">
                    <FiSearch size={16} className="qmt-sheet-search-icon" aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      type="search"
                      className="qmt-sheet-search"
                      placeholder="Search options..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          moveOptionFocus('first');
                        }
                      }}
                    />
                  </div>
                )}

                <div
                  className="qmt-sheet-list"
                  role="listbox"
                  aria-label={sheetTitle}
                  onKeyDown={handleListboxKeyDown}
                >
                  {filteredOptions.length === 0 ? (
                    <div className="qmt-sheet-empty">No matching options found.</div>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = String(opt.value) === String(value);
                      return (
                        <button
                          key={String(opt.value)}
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          className={`qmt-sheet-option ${isSelected ? 'is-selected' : ''}`}
                          onClick={() => {
                            emitChange(opt.value);
                            setOpen(false);
                          }}
                        >
                          <div className="qmt-sheet-option-text">
                            <span className="qmt-sheet-option-label">{opt.label}</span>
                            {opt.description && (
                              <span className="qmt-sheet-option-desc">{opt.description}</span>
                            )}
                          </div>
                          <span className={`qmt-sheet-check ${isSelected ? 'is-selected' : ''}`}>
                            {isSelected ? <FiCheck size={14} strokeWidth={3} /> : null}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
