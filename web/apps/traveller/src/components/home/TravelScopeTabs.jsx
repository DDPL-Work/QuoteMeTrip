import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiMapPin,
  FiNavigation,
  FiSun,
  FiCamera,
  FiAward,
  FiAnchor,
  FiGlobe,
} from 'react-icons/fi';
import { travelServicesApi } from '../../lib/api.js';

const ICON_MAP = {
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiMapPin,
  FiNavigation,
  FiSun,
  FiCamera,
  FiAward,
  FiAnchor,
  FiGlobe,
};

const DEFAULT_SCOPE_OPTIONS = [
  { label: 'Blue Cruise', iconName: 'FiCompass', code: 'BLUE_CRUISE', destinationUrl: '/book/blue-cruise' },
  { label: 'Full Turkey Package', iconName: 'FiBriefcase', code: 'FULL_PACKAGE', destinationUrl: '/book/full-turkey' },
  { label: 'Hotel Reservation', iconName: 'FiHome', code: 'HOTEL_ONLY', destinationUrl: '/book/hotels' },
  { label: 'Vehicle + Driver', iconName: 'FiTruck', code: 'VEHICLE_DRIVER', destinationUrl: '/book/vehicle-driver' },
  { label: 'Guide & Activities', iconName: 'FiMapPin', code: 'GUIDE_ACTIVITIES', destinationUrl: '/book/guide-activities' },
  { label: 'Airport Transfer', iconName: 'FiNavigation', code: 'AIRPORT_TRANSFER', destinationUrl: '/book/airport-transfer' },
];

/**
 * TravelScopeTabs Component
 * Dynamically fetches Hero CTAs from the database / CMS API with graceful static fallback.
 * Renders scope selection buttons with animated active background indicator.
 */
export function TravelScopeTabs({ activeScope, onSelectScope }) {
  const [tabs, setTabs] = useState(DEFAULT_SCOPE_OPTIONS);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const liveCtas = await travelServicesApi.getHeroCtas();
        if (active && Array.isArray(liveCtas) && liveCtas.length > 0) {
          const mapped = liveCtas
            .filter((c) => c.isVisible && c.isActive)
            .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
            .map((c) => ({
              label: c.label,
              code: c.ctaCode,
              badgeText: c.badgeText,
              destinationUrl: c.destinationUrl,
              iconName: c.service?.icon || 'FiCompass',
            }));

          if (mapped.length > 0) {
            setTabs(mapped);
          }
        }
      } catch (_err) {
        // Graceful fallback to DEFAULT_SCOPE_OPTIONS
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="g-tabs" role="group" aria-label="What do you need?">
      {tabs.map((tab) => {
        const { label, iconName } = tab;
        const Icon = ICON_MAP[iconName] || FiCompass;
        const isSelected =
          activeScope?.toLowerCase() === label.toLowerCase() ||
          (activeScope === 'Blue Cruise' && label === 'Blue Cruise') ||
          (activeScope === 'Full package' && label === 'Full package');

        return (
          <button
            key={label}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelectScope(tab)}
            style={{ position: 'relative', zIndex: 1 }}
          >
            <Icon
              size={17}
              style={{
                color: isSelected ? '#147D33' : '#66716B',
                transition: 'color 0.2s ease',
              }}
            />
            <span>{label}</span>
            {isSelected && (
              <motion.div
                layoutId="activeScopeTab"
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#E5F2EA',
                  borderRadius: '10px',
                  zIndex: -1,
                }}
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export default TravelScopeTabs;
