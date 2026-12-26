import { useEffect, useRef, useState } from 'react';
import { FiLoader, FiMapPin, FiSearch } from 'react-icons/fi';
import {
  isGoogleMapsLoaded,
  loadGoogleMaps,
  onGoogleMapsAuthFailure,
} from '../lib/googleMapsLoader.js';

/**
 * Google Places-backed Operating Area / Geographic Coverage autocomplete
 * for agency partners. Supports cities, provinces, regions, and countries
 * with graceful fallback to local destination suggestions when offline or
 * when VITE_GOOGLE_MAPS_API_KEY is not configured.
 */
export function OperatingAreaAutocomplete({
  value = '',
  onChange = () => {},
  onSelect = () => {},
  fallbackDestinations = [],
  selectedLocations = [],
  placeholder = 'Search city, region, or country (Google Places)...',
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleStatusMsg, setGoogleStatusMsg] = useState(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const wrapperRef = useRef(null);
  const serviceRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    let active = true;

    const unsubscribe = onGoogleMapsAuthFailure(() => {
      if (active) {
        serviceRef.current = null;
        setLoading(false);
        setGoogleReady(false);
        setGoogleStatusMsg(
          'Google Maps API authentication failed — add http://localhost:5174/* to your key referrer restrictions in Google Cloud Console.',
        );
      }
    });

    async function init() {
      try {
        if (!isGoogleMapsLoaded()) {
          await loadGoogleMaps();
        }
        if (
          active &&
          typeof window.google?.maps?.importLibrary === 'function' &&
          !window.google?.maps?.places?.AutocompleteService
        ) {
          await window.google.maps.importLibrary('places');
        }
        if (active && window.google?.maps?.places?.AutocompleteService) {
          serviceRef.current = new window.google.maps.places.AutocompleteService();
          setGoogleReady(true);
          setGoogleStatusMsg(null);
        }
      } catch (err) {
        if (active) {
          setGoogleReady(false);
          setGoogleStatusMsg(
            err?.message ||
              'Google Places unavailable — add VITE_GOOGLE_MAPS_API_KEY to web/apps/agency/.env.',
          );
        }
      }
    }

    init();
    return () => {
      active = false;
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchLocalFallback = (query) => {
    const q = query.toLowerCase().trim();
    const selectedLower = new Set(selectedLocations.map((l) => l.toLowerCase()));
    const matches = fallbackDestinations
      .filter(
        (d) => d.toLowerCase().includes(q) && !selectedLower.has(d.toLowerCase()),
      )
      .slice(0, 8)
      .map((name) => ({
        id: `local-${name}`,
        mainText: name,
        secondaryText: 'Suggested region',
        description: name,
        isGoogle: false,
      }));
    setLoading(false);
    setSuggestions(matches);
    setIsOpen(matches.length > 0);
  };

  const fetchPredictions = (query) => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    if (serviceRef.current && window.google?.maps?.places) {
      try {
        serviceRef.current.getPlacePredictions(
          {
            input: trimmed,
            types: ['(regions)'],
          },
          (predictions, status) => {
            if (
              status === window.google.maps.places.PlacesServiceStatus.OK &&
              Array.isArray(predictions) &&
              predictions.length > 0
            ) {
              const selectedLower = new Set(selectedLocations.map((l) => l.toLowerCase()));
              const formatted = predictions
                .map((p) => ({
                  id: p.place_id,
                  mainText: p.structured_formatting?.main_text || p.description,
                  secondaryText: p.structured_formatting?.secondary_text || '',
                  description: p.description,
                  isGoogle: true,
                }))
                .filter((item) => !selectedLower.has(item.mainText.toLowerCase()));
              setLoading(false);
              setSuggestions(formatted);
              setIsOpen(formatted.length > 0);
            } else {
              searchLocalFallback(trimmed);
            }
          },
        );
        return;
      } catch {
        // Fall through to local suggestions
      }
    }

    searchLocalFallback(trimmed);
  };

  const handleChange = (e) => {
    const next = e.target.value;
    onChange(next);
    setHighlightedIndex(-1);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => fetchPredictions(next), 280);
  };

  const handleSelect = (item) => {
    setIsOpen(false);
    setSuggestions([]);
    setHighlightedIndex(-1);
    onSelect(item.mainText, item);
    onChange('');
  };

  const handleKeyDown = (e) => {
    if (!isOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
      e.preventDefault();
      handleSelect(suggestions[highlightedIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} style={{ position: 'relative', flex: 1 }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <FiSearch
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '0.85rem',
            color: 'var(--agency-text-muted)',
            pointerEvents: 'none',
            fontSize: '0.95rem',
          }}
        />
        <input
          type="text"
          className="agency-input"
          placeholder={placeholder}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          style={{
            width: '100%',
            paddingLeft: '2.35rem',
            paddingRight: loading ? '2.4rem' : '0.9rem',
          }}
        />
        {loading && (
          <FiLoader
            className="agency-spin"
            aria-label="Searching locations"
            style={{
              position: 'absolute',
              right: '0.85rem',
              color: 'var(--agency-secondary)',
              fontSize: '0.95rem',
            }}
          />
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            zIndex: 50,
            listStyle: 'none',
            margin: 0,
            padding: '0.35rem',
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            boxShadow: '0 14px 32px rgba(15, 23, 42, 0.14)',
            maxHeight: '280px',
            overflowY: 'auto',
          }}
        >
          {suggestions.map((item, idx) => {
            const active = idx === highlightedIndex;
            return (
              <li
                key={item.id}
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  background: active ? '#F0FDF4' : 'transparent',
                  transition: 'background 0.12s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                  <FiMapPin
                    size={15}
                    style={{
                      color: item.isGoogle ? '#15803D' : '#64748B',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        color: '#0F172A',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.mainText}
                    </div>
                    {item.secondaryText && (
                      <div
                        style={{
                          fontSize: '0.76rem',
                          color: '#64748B',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.secondaryText}
                      </div>
                    )}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: item.isGoogle ? '#DCFCE7' : '#F1F5F9',
                    color: item.isGoogle ? '#166534' : '#64748B',
                    flexShrink: 0,
                  }}
                >
                  {item.isGoogle ? 'Google Places' : 'Suggested'}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {googleReady ? (
        <div
          style={{
            marginTop: '0.35rem',
            fontSize: '0.72rem',
            color: '#15803D',
            fontWeight: 600,
          }}
        >
          ✓ Powered by Google Places — search any city, region, or country
        </div>
      ) : (
        googleStatusMsg && (
          <div
            style={{
              marginTop: '0.35rem',
              fontSize: '0.74rem',
              color: '#B45309',
              fontWeight: 500,
            }}
          >
            {googleStatusMsg}
          </div>
        )
      )}
    </div>
  );
}

export default OperatingAreaAutocomplete;
