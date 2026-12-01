import React, { useState, useEffect, useRef } from 'react';
import { FiGlobe, FiX, FiCheck, FiLoader } from 'react-icons/fi';
import { isGoogleMapsLoaded, loadGoogleMaps } from '../lib/googleMapsLoader.js';

export const POPULAR_COUNTRIES = [
  { name: 'Türkiye', countryCode: 'TR', formattedAddress: 'Türkiye (Turkey)', placeId: 'ChIJj7j0E6FexxQR3hU9eW60G-4' },
  { name: 'Greece', countryCode: 'GR', formattedAddress: 'Greece', placeId: 'ChIJ7bxp65foXhMRsGo2uhgu9-U' },
  { name: 'Italy', countryCode: 'IT', formattedAddress: 'Italy', placeId: 'ChIJA9qaAubvNBMRt38-e6-7t5A' },
  { name: 'Spain', countryCode: 'ES', formattedAddress: 'Spain', placeId: 'ChIJi8HilAwppBIRxAQ3x7AcCwM' },
  { name: 'France', countryCode: 'FR', formattedAddress: 'France', placeId: 'ChIJMVd4Mng65kcRQIilIAudpaQ' },
  { name: 'Portugal', countryCode: 'PT', formattedAddress: 'Portugal', placeId: 'ChIJ1SZCvy0kMgsRQfHQVpk9qi4' },
  { name: 'Croatia', countryCode: 'HR', formattedAddress: 'Croatia', placeId: 'ChIJwf1e_u3zZUcR3qEa6k-W3W4' },
  { name: 'Egypt', countryCode: 'EG', formattedAddress: 'Egypt', placeId: 'ChIJL-N_Wn9uWBQRj2Zg0j7m6uU' },
  { name: 'United Arab Emirates', countryCode: 'AE', formattedAddress: 'United Arab Emirates', placeId: 'ChIJvRegion0X2r0ARv734nFh71aY' },
  { name: 'United Kingdom', countryCode: 'GB', formattedAddress: 'United Kingdom', placeId: 'ChIJqZHHQhE7WgIRe9jh67OQ9t8' },
  { name: 'Germany', countryCode: 'DE', formattedAddress: 'Germany', placeId: 'ChIJa76xwhMoqEcRLvd92xSTf-U' },
  { name: 'United States', countryCode: 'US', formattedAddress: 'United States', placeId: 'ChIJCzYAh5w6-ogRMgYqPg4pZ-U' },
  { name: 'Switzerland', countryCode: 'CH', formattedAddress: 'Switzerland', placeId: 'ChIJqb6a-p9kjEcR5-q7W1P-v0w' },
  { name: 'Austria', countryCode: 'AT', formattedAddress: 'Austria', placeId: 'ChIJ9T66am1tbUcR_4v_iV1l-6w' },
  { name: 'Japan', countryCode: 'JP', formattedAddress: 'Japan', placeId: 'ChIJLxl-95pAmV8RcwXnN1t6tQo' },
  { name: 'Morocco', countryCode: 'MA', formattedAddress: 'Morocco', placeId: 'ChIJb6e9uV8r9g0Rk-k4L3e-f1w' },
  { name: 'Cyprus', countryCode: 'CY', formattedAddress: 'Cyprus', placeId: 'ChIJd_6wXW7Y3hQR7u7-yv4_mGg' },
  { name: 'Jordan', countryCode: 'JO', formattedAddress: 'Jordan', placeId: 'ChIJ_zX1U3l-HBURh_5v5tF6L6w' },
  { name: 'Netherlands', countryCode: 'NL', formattedAddress: 'Netherlands', placeId: 'ChIJE9PfuhSWxUcRSNnK3-c-L3Y' },
];

export function CountryAutocomplete({
  value = '',
  onChange = () => {},
  onSelect = () => {},
  placeholder = 'Search destination country (e.g. Türkiye, Greece, Italy)...',
  disabled = false,
  id = 'destination-country-autocomplete',
  'aria-label': ariaLabel = 'Destination Country',
}) {
  const [inputValue, setInputValue] = useState(value);
  const [suggestions, setSuggestions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const autocompleteServiceRef = useRef(null);
  const placesServiceRef = useRef(null);
  const debounceTimerRef = useRef(null);

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  useEffect(() => {
    let active = true;

    async function initGooglePlaces() {
      try {
        if (!isGoogleMapsLoaded()) {
          await loadGoogleMaps().catch(() => {});
        }
        if (active && window.google?.maps?.places) {
          if (!autocompleteServiceRef.current) {
            autocompleteServiceRef.current = new window.google.maps.places.AutocompleteService();
          }
          if (!placesServiceRef.current) {
            const dummyElem = document.createElement('div');
            placesServiceRef.current = new window.google.maps.places.PlacesService(dummyElem);
          }
        }
      } catch {
        // Fallback to presets
      }
    }

    initGooglePlaces();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchLocalPresets = (query) => {
    setLoading(false);
    const q = (query || '').toLowerCase().trim();
    if (!q) {
      setSuggestions(
        POPULAR_COUNTRIES.slice(0, 8).map((c) => ({
          id: c.countryCode,
          placeId: c.placeId,
          mainText: c.name,
          secondaryText: c.formattedAddress,
          countryCode: c.countryCode,
          isGoogle: false,
        })),
      );
      setIsOpen(true);
      return;
    }

    const matches = POPULAR_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.formattedAddress.toLowerCase().includes(q) ||
        c.countryCode.toLowerCase() === q,
    ).map((c) => ({
      id: c.countryCode,
      placeId: c.placeId,
      mainText: c.name,
      secondaryText: c.formattedAddress,
      countryCode: c.countryCode,
      isGoogle: false,
    }));

    setSuggestions(matches);
    setIsOpen(matches.length > 0);
  };

  const fetchSuggestions = (query) => {
    if (!query || query.trim().length === 0) {
      searchLocalPresets('');
      return;
    }

    setLoading(true);

    if (autocompleteServiceRef.current && window.google?.maps?.places) {
      try {
        autocompleteServiceRef.current.getPlacePredictions(
          {
            input: query,
            types: ['country'],
          },
          (predictions, status) => {
            setLoading(false);
            if (
              status === window.google.maps.places.PlacesServiceStatus.OK &&
              Array.isArray(predictions) &&
              predictions.length > 0
            ) {
              const formatted = predictions.map((p) => ({
                id: p.place_id,
                placeId: p.place_id,
                mainText: p.structured_formatting?.main_text || p.description,
                secondaryText: p.structured_formatting?.secondary_text || '',
                description: p.description,
                isGoogle: true,
              }));
              setSuggestions(formatted);
              setIsOpen(true);
            } else {
              searchLocalPresets(query);
            }
          },
        );
        return;
      } catch (err) {
        console.warn('[CountryAutocomplete] Google Places error, using fallback:', err);
      }
    }

    searchLocalPresets(query);
  };

  const handleInputChange = (e) => {
    const nextVal = e.target.value;
    setInputValue(nextVal);
    onChange(nextVal);
    setHighlightedIndex(-1);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      fetchSuggestions(nextVal);
    }, 250);
  };

  const handleSelectSuggestion = (suggestion) => {
    setIsOpen(false);
    const countryName = suggestion.mainText;
    setInputValue(countryName);
    onChange(countryName);

    if (suggestion.countryCode) {
      onSelect({
        name: countryName,
        countryCode: suggestion.countryCode,
        placeId: suggestion.placeId,
        formattedAddress: suggestion.secondaryText,
      });
      return;
    }

    // Resolve country code via PlacesService if Google suggestion
    if (suggestion.placeId && placesServiceRef.current) {
      setLoading(true);
      placesServiceRef.current.getDetails(
        {
          placeId: suggestion.placeId,
          fields: ['name', 'address_components', 'formatted_address'],
        },
        (place, status) => {
          setLoading(false);
          let resolvedCode = '';
          let resolvedName = countryName;
          if (status === window.google.maps.places.PlacesServiceStatus.OK && place) {
            resolvedName = place.name || countryName;
            if (Array.isArray(place.address_components)) {
              for (const comp of place.address_components) {
                if (comp.types?.includes('country')) {
                  resolvedCode = comp.short_name;
                  resolvedName = comp.long_name || resolvedName;
                  break;
                }
              }
            }
          }
          setInputValue(resolvedName);
          onChange(resolvedName);
          onSelect({
            name: resolvedName,
            countryCode: resolvedCode,
            placeId: suggestion.placeId,
            formattedAddress: place?.formatted_address || countryName,
          });
        },
      );
    } else {
      onSelect({
        name: countryName,
        countryCode: '',
        placeId: suggestion.placeId || null,
        formattedAddress: countryName,
      });
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'ArrowDown') {
        fetchSuggestions(inputValue);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
        handleSelectSuggestion(suggestions[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const handleClear = () => {
    setInputValue('');
    onChange('');
    setSuggestions([]);
    setIsOpen(false);
    onSelect(null);
    inputRef.current?.focus();
  };

  return (
    <div
      ref={wrapperRef}
      style={{
        position: 'relative',
        width: '100%',
        fontFamily: 'inherit',
      }}
    >
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%',
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: '12px',
            color: '#15803D',
            display: 'flex',
            alignItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <FiGlobe size={17} />
        </span>

        <input
          ref={inputRef}
          id={id}
          type="text"
          value={inputValue}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          onChange={handleInputChange}
          onFocus={() => {
            if (!isOpen) fetchSuggestions(inputValue);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          style={{
            width: '100%',
            padding: '0.65rem 2.4rem 0.65rem 2.3rem',
            fontSize: '0.92rem',
            borderRadius: '10px',
            border: isOpen ? '1.5px solid #15803D' : '1.5px solid #CBD5E1',
            backgroundColor: '#FFFFFF',
            color: '#0F172A',
            outline: 'none',
            boxSizing: 'border-box',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            boxShadow: isOpen ? '0 0 0 3px rgba(21, 128, 61, 0.12)' : 'none',
          }}
        />

        <div
          style={{
            position: 'absolute',
            right: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {loading && (
            <span style={{ color: '#94A3B8', display: 'flex', animation: 'spin 1s linear infinite' }}>
              <FiLoader size={15} />
            </span>
          )}
          {inputValue && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear country"
              style={{
                background: 'none',
                border: 'none',
                padding: '4px',
                cursor: 'pointer',
                color: '#94A3B8',
                display: 'flex',
                borderRadius: '50%',
              }}
            >
              <FiX size={15} />
            </button>
          )}
        </div>
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 9999,
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            border: '1.5px solid #E2E8F0',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
            maxHeight: '260px',
            overflowY: 'auto',
            padding: '6px',
            margin: 0,
            listStyle: 'none',
          }}
        >
          {suggestions.map((suggestion, index) => {
            const isHighlighted = index === highlightedIndex;
            return (
              <li
                key={suggestion.id || index}
                role="option"
                aria-selected={isHighlighted}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => handleSelectSuggestion(suggestion)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  backgroundColor: isHighlighted ? '#F0FDF4' : 'transparent',
                  color: isHighlighted ? '#15803D' : '#1E293B',
                  transition: 'background-color 0.1s ease',
                  fontSize: '0.9rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FiGlobe size={14} color={isHighlighted ? '#15803D' : '#94A3B8'} />
                  <div>
                    <span style={{ fontWeight: 600 }}>{suggestion.mainText}</span>
                    {suggestion.secondaryText && suggestion.secondaryText !== suggestion.mainText && (
                      <span style={{ fontSize: '0.78rem', color: '#64748B', marginLeft: '6px' }}>
                        ({suggestion.secondaryText})
                      </span>
                    )}
                  </div>
                </div>
                {suggestion.isGoogle && (
                  <span
                    style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      color: '#059669',
                      backgroundColor: '#ECFDF5',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                    }}
                  >
                    Google Place
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default CountryAutocomplete;
