import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useI18n } from '@troublefree/i18n';
import { FiCheck, FiSliders, FiHelpCircle, FiCalendar, FiArrowRight } from 'react-icons/fi';
import { TravelScopeTabs } from './TravelScopeTabs.jsx';

/**
 * HeroSearchPanel Component
 * Floating service-selection bar with 3D depth, custom checkboxes with React Icons,
 * and service tabs that trigger dedicated service modals.
 */
export function HeroSearchPanel({
  trip,
  setTrip,
  scope,
  setScope,
  onSubmit,
}) {
  const { t } = useI18n();
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  return (
    <motion.div
      className="g-search g-search-modal-only"
      aria-label="Select a travel service"
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
      style={{
        perspective: '1400px',
        transformStyle: 'preserve-3d',
        transition: 'box-shadow 0.3s ease, border-color 0.3s ease',
        boxShadow: isHovered
          ? '0 28px 60px -20px rgba(19, 41, 28, 0.35), 0 4px 12px rgba(19, 41, 28, 0.08)'
          : '0 24px 50px -24px rgba(19, 41, 28, 0.25), 0 2px 6px rgba(19, 41, 28, 0.06)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '4px 8px 10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', position: 'relative' }}>
          <motion.div
            aria-hidden="true"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.35 }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              pointerEvents: 'none',
            }}
          >
            <motion.svg
              width="34"
              height="28"
              viewBox="0 0 34 28"
              fill="none"
              animate={shouldReduceMotion ? {} : { y: [0, 3, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            >
              <motion.path
                d="M4 4 C14 4, 22 10, 23 22"
                stroke="#D96A00"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeDasharray="1 0"
                initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, delay: 0.45, ease: 'easeOut' }}
              />
              <motion.path
                d="M17 17 L23 23 L28 16"
                stroke="#D96A00"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.4, delay: 1.05, ease: 'easeOut' }}
              />
            </motion.svg>
          </motion.div>
          <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#13291C' }}>
            {t('home.hero.chooseServicePrompt', 'Select a service below to open your quote request form:')}
          </span>
          <span
            style={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: '#0C4E28',
              background: '#E5F2EA',
              padding: '2px 8px',
              borderRadius: '999px',
            }}
          >
            {t('home.hero.freeQuotesBadge', 'Click any option to start')}
          </span>
        </div>
        <a
          href="#g-how"
          style={{
            fontSize: '13px',
            color: '#147D33',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <FiHelpCircle size={15} />
          {t('home.search.howItWorks', 'How does it work?')}
        </a>
      </div>

      <TravelScopeTabs activeScope={scope} onSelectScope={setScope} />

      <div
        className="g-sub"
        style={{
          borderTop: 'none',
          padding: '12px 14px 6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Custom Checkbox: Flexible Dates */}
          <button
            type="button"
            role="checkbox"
            aria-checked={Boolean(trip.flexible)}
            onClick={() => setTrip({ ...trip, flexible: !trip.flexible })}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 600,
              color: trip.flexible ? '#147D33' : '#4A5568',
              cursor: 'pointer',
            }}
          >
            <div
              style={{
                width: '18px',
                height: '18px',
                borderRadius: '5px',
                border: trip.flexible ? '2px solid #147D33' : '2px solid #CBD5E1',
                backgroundColor: trip.flexible ? '#147D33' : '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              {trip.flexible && <FiCheck size={13} strokeWidth={3} />}
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <FiCalendar size={14} style={{ color: trip.flexible ? '#147D33' : '#718096' }} />
              {t('home.search.flexibleDates', 'My dates are flexible')}
            </span>
          </button>

          {/* Custom Checkbox: Suggest Route */}
          <button
            type="button"
            role="checkbox"
            aria-checked={Boolean(trip.suggest)}
            onClick={() => setTrip({ ...trip, suggest: !trip.suggest })}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 600,
              color: trip.suggest ? '#147D33' : '#4A5568',
              cursor: 'pointer',
            }}
          >
            <div
              style={{
                width: '18px',
                height: '18px',
                borderRadius: '5px',
                border: trip.suggest ? '2px solid #147D33' : '2px solid #CBD5E1',
                backgroundColor: trip.suggest ? '#147D33' : '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              {trip.suggest && <FiCheck size={13} strokeWidth={3} />}
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <FiSliders size={14} style={{ color: trip.suggest ? '#147D33' : '#718096' }} />
              {t('home.search.suggestRoute', 'Let agencies suggest the route')}
            </span>
          </button>
        </div>

        {onSubmit && (
          <button
            type="button"
            onClick={onSubmit}
            style={{
              background: '#D96A00',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              padding: '9px 16px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 12px rgba(217, 106, 0, 0.25)',
            }}
          >
            <span>{t('home.hero.openPlanTripBtn', 'Plan Custom Route & Request Quotes')}</span>
            <FiArrowRight size={15} />
          </button>
        )}
      </div>
    </motion.div>
  );
}

export default HeroSearchPanel;
