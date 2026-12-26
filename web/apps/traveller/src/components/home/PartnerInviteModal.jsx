import React, { useEffect, useState, useCallback } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  FiBriefcase,
  FiGlobe,
  FiTrendingUp,
  FiZap,
  FiX,
  FiArrowRight,
  FiShield,
} from 'react-icons/fi';
import './PartnerInviteModal.css';

const STORAGE_KEY = 'qmt_partner_invite_dismissed';
const DEFAULT_DELAY_MS = 2800;

function getAgencyRegisterUrl() {
  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AGENCY_URL) ||
    (typeof window !== 'undefined' && window.location?.hostname === 'localhost'
      ? 'http://localhost:5174'
      : 'https://agency.quotemetrip.com');
  return `${baseUrl.replace(/\/+$/, '')}/register`;
}

const BENEFITS = [
  {
    icon: FiGlobe,
    tone: 'is-green',
    title: 'Qualified global travel requests',
    desc: 'Custom itineraries, hotels, transfers & multi-service trips.',
  },
  {
    icon: FiTrendingUp,
    tone: 'is-orange',
    title: 'Flexible revenue models',
    desc: 'Choose fixed membership or commission per confirmed booking.',
  },
  {
    icon: FiZap,
    tone: 'is-teal',
    title: 'Built-in quotation studio',
    desc: 'Send itemized proposals & chat with travellers in real time.',
  },
];

export function PartnerInviteModal({
  user = null,
  delayMs = DEFAULT_DELAY_MS,
  partnerUrl = null,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const isPartnerOrAdmin =
    user?.role === 'agency' || user?.role === 'admin' || user?.role === 'super_admin';

  const dismiss = useCallback(() => {
    setIsOpen(false);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors (private browsing, etc.)
    }
  }, []);

  useEffect(() => {
    if (isPartnerOrAdmin) return undefined;
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY) === '1') {
        return undefined;
      }
    } catch {
      // Ignore storage errors
    }

    const timer = window.setTimeout(() => {
      setIsOpen(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [delayMs, isPartnerOrAdmin]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        dismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dismiss, isOpen]);

  if (isPartnerOrAdmin) return null;

  const targetHref = partnerUrl || getAgencyRegisterUrl();

  const listVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: shouldReduceMotion ? 0 : 0.08,
        delayChildren: shouldReduceMotion ? 0 : 0.14,
      },
    },
  };

  const itemVariants = shouldReduceMotion
    ? { hidden: { opacity: 1 }, visible: { opacity: 1 } }
    : {
        hidden: { opacity: 0, y: 12 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
        },
      };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="qmt-partner-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qmt-partner-modal-title"
          aria-describedby="qmt-partner-modal-desc"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: 'easeOut' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          <motion.div
            className="qmt-partner-modal-card"
            initial={
              shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.92, y: 26 }
            }
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 16 }
            }
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 320, damping: 26, mass: 0.85 }
            }
          >
            <div className="qmt-partner-modal-hero">
              <div className="qmt-partner-orb qmt-partner-orb-one" aria-hidden="true" />
              <div className="qmt-partner-orb qmt-partner-orb-two" aria-hidden="true" />

              <button
                type="button"
                onClick={dismiss}
                aria-label="Close partner invitation"
                className="qmt-partner-close-btn"
              >
                <FiX size={18} aria-hidden="true" />
              </button>

              <motion.div
                className="qmt-partner-badge-row"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.32, ease: 'easeOut' }}
              >
                <span className="qmt-partner-badge-icon" aria-hidden="true">
                  <FiBriefcase size={18} />
                </span>
                <span className="qmt-partner-badge-pill">For Travel Agencies</span>
              </motion.div>

              <motion.h2
                id="qmt-partner-modal-title"
                className="qmt-partner-modal-title"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14, duration: 0.36, ease: 'easeOut' }}
              >
                Grow Your Business With QuoteMeTrip
              </motion.h2>

              <motion.p
                id="qmt-partner-modal-desc"
                className="qmt-partner-modal-subtitle"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.36, ease: 'easeOut' }}
              >
                Connect with ready-to-book travellers and turn curated inquiries into confirmed
                trips effortlessly.
              </motion.p>

              <svg
                className="qmt-partner-modal-wave"
                viewBox="0 0 500 28"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M0,18 C120,32 230,2 360,18 C425,26 470,12 500,14 L500,28 L0,28 Z"
                  fill="#ffffff"
                />
              </svg>
            </div>

            <div className="qmt-partner-modal-body">
              <motion.ul
                className="qmt-partner-benefits"
                variants={listVariants}
                initial="hidden"
                animate="visible"
              >
                {BENEFITS.map(({ icon: Icon, tone, title, desc }) => (
                  <motion.li
                    key={title}
                    className="qmt-partner-benefit-item"
                    variants={itemVariants}
                  >
                    <span className={`qmt-partner-benefit-icon ${tone}`} aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <div>
                      <span className="qmt-partner-benefit-title">{title}</span>
                      <span className="qmt-partner-benefit-desc">{desc}</span>
                    </div>
                  </motion.li>
                ))}
              </motion.ul>

              <motion.div
                className="qmt-partner-actions"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.34, duration: 0.32, ease: 'easeOut' }}
              >
                <motion.a
                  href={targetHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={dismiss}
                  className="qmt-partner-cta-primary"
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                >
                  <span>Become a Partner</span>
                  <FiArrowRight
                    size={17}
                    className="qmt-partner-cta-arrow"
                    aria-hidden="true"
                  />
                </motion.a>

                <button
                  type="button"
                  onClick={dismiss}
                  className="qmt-partner-cta-secondary"
                >
                  Maybe Later
                </button>
              </motion.div>

              <div className="qmt-partner-reassurance">
                <FiShield size={13} color="#16a34a" aria-hidden="true" />
                <span>Free to apply</span>
                <span className="qmt-partner-reassurance-dot" aria-hidden="true" />
                <span>Verified partner portal</span>
                <span className="qmt-partner-reassurance-dot" aria-hidden="true" />
                <span>Direct bookings</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default PartnerInviteModal;
