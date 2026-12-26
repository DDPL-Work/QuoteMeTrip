import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FiArrowRight, FiBookmark, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useI18n } from '@troublefree/i18n';
import { HeroSearchPanel } from './HeroSearchPanel.jsx';
import './HomeHero.css';

const HERO_DESTINATIONS = [
  {
    id: 'cappadocia',
    region: 'CENTRAL ANATOLIA',
    name: 'Cappadocia',
    tagline: 'Fairy Chimneys & Balloons',
    image: '/images/route1.avif',
    href: '/destinations/cappadocia',
  },
  {
    id: 'istanbul',
    region: 'MARMARA',
    name: 'Istanbul',
    tagline: 'Where East Meets West',
    image: '/images/route2.avif',
    href: '/destinations/istanbul',
  },
  {
    id: 'antalya',
    region: 'MEDITERRANEAN',
    name: 'Antalya',
    tagline: 'Turquoise Coast & Bays',
    image: '/images/route3.avif',
    href: '/destinations/antalya',
  },
  {
    id: 'bodrum',
    region: 'AEGEAN COAST',
    name: 'Bodrum',
    tagline: 'Blue Cruise & Yachts',
    image: '/images/route4.avif',
    href: '/book/blue-cruise',
  },
  {
    id: 'pamukkale',
    region: 'AEGEAN',
    name: 'Pamukkale',
    tagline: 'Thermal Travertine Pools',
    image: '/images/route5.avif',
    href: '/destinations/pamukkale',
  },
  {
    id: 'ephesus',
    region: 'IZMIR',
    name: 'Ephesus',
    tagline: 'Ancient Marble Wonders',
    image: '/images/route6.avif',
    href: '/destinations/ephesus',
  },
];

const BOOKMARKS_KEY = 'qmt_hero_saved_destinations';

/**
 * HomeHero Component — VOYAGE-inspired cinematic destination showcase hero
 * styled strictly with QuoteMeTrip emerald green (#0C4E28), warm orange (#FC7C00), and cream (#FFFBF3).
 */
export function HomeHero({ trip, setTrip, scope, setScope, onSubmit, isSubmitting }) {
  const { t } = useI18n();
  const shouldReduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [savedIds, setSavedIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem(BOOKMARKS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const activeDest = HERO_DESTINATIONS[activeIndex] || HERO_DESTINATIONS[0];

  useEffect(() => {
    if (shouldReduceMotion) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_DESTINATIONS.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  const toggleBookmark = (e, id) => {
    e.stopPropagation();
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + HERO_DESTINATIONS.length) % HERO_DESTINATIONS.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % HERO_DESTINATIONS.length);
  };

  return (
    <section className="qmt-cinema-hero" aria-label="Featured destinations hero">
      {/* Cross-fading full-bleed destination background */}
      <AnimatePresence mode="wait">
        <motion.img
          key={activeDest.id}
          src={activeDest.image}
          alt=""
          aria-hidden="true"
          className="qmt-cinema-bg-img"
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0.35, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0.25 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.75, ease: 'easeOut' }}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/images/hero.avif';
          }}
        />
      </AnimatePresence>

      <div className="qmt-cinema-scrim" aria-hidden="true" />

      <div className="qmt-cinema-inner">
        <div className="qmt-cinema-grid">
          {/* Vertical slide progress rail */}
          <div className="qmt-cinema-rail" aria-hidden="true">
            {HERO_DESTINATIONS.map((dest, idx) => (
              <button
                key={dest.id}
                type="button"
                className={`qmt-rail-dot ${idx === activeIndex ? 'is-active' : ''}`}
                onClick={() => setActiveIndex(idx)}
                tabIndex={-1}
              />
            ))}
            <span className="qmt-rail-count">
              {String(activeIndex + 1).padStart(2, '0')} / {String(HERO_DESTINATIONS.length).padStart(2, '0')}
            </span>
          </div>

          {/* Left Editorial Headline */}
          <div className="qmt-cinema-copy">
            <span className="qmt-cinema-eyebrow">
              {t('home.hero.eyebrow', 'Day-by-day holidays · verified local agencies')}
            </span>

            <h1 className="qmt-cinema-title">
              <span>{t('home.hero.headline1', 'WONDERS')}</span>{' '}
              <span className="qmt-cinema-title-italic">of</span>{' '}
              <span style={{ display: 'block' }}>
                {t('home.hero.headline2', 'TURKEY')}
              </span>
            </h1>

            <p className="qmt-cinema-lead">
              {t(
                'home.hero.lead',
                'Plan each day of your trip — dates, destinations, hotels, guides and activities. Verified agencies send you their offers to compare.',
              )}
            </p>

            <div className="qmt-cinema-actions">
              <button
                type="button"
                className="qmt-cinema-cta"
                onClick={() => onSubmit?.()}
                disabled={isSubmitting}
              >
                <span>{t('home.hero.planCta', 'Plan Your Trip')}</span>
                <FiArrowRight size={17} aria-hidden="true" />
              </button>

              <Link to="/destinations" className="qmt-cinema-ghost">
                {t('home.hero.exploreDestinations', 'Explore Destinations')}
              </Link>
            </div>
          </div>

          {/* Right Destination Showcase Carousel */}
          <div className="qmt-cinema-showcase">
            <div className="qmt-dest-track" role="region" aria-label="Destination carousel">
              {HERO_DESTINATIONS.map((dest, idx) => {
                const isActive = idx === activeIndex;
                const isSaved = savedIds.includes(dest.id);
                return (
                  <div
                    key={dest.id}
                    className={`qmt-dest-slide ${isActive ? 'is-active' : ''}`}
                    onClick={() => setActiveIndex(idx)}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isActive}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveIndex(idx);
                      }
                    }}
                  >
                    <img
                      src={dest.image}
                      alt={dest.name}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = '/images/route.png';
                      }}
                    />
                    <button
                      type="button"
                      className={`qmt-dest-bookmark ${isSaved ? 'is-saved' : ''}`}
                      onClick={(e) => toggleBookmark(e, dest.id)}
                      aria-label={isSaved ? `Remove ${dest.name} from saved` : `Save ${dest.name}`}
                    >
                      <FiBookmark size={15} />
                    </button>
                    <div className="qmt-dest-info">
                      <span className="qmt-dest-region">{dest.region}</span>
                      <span className="qmt-dest-name">{dest.name}</span>
                      <span className="qmt-dest-tagline">{dest.tagline}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="qmt-cinema-controls">
              <div className="qmt-cinema-nav-btns">
                <button
                  type="button"
                  className="qmt-cinema-arrow"
                  onClick={handlePrev}
                  aria-label="Previous destination"
                >
                  <FiChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  className="qmt-cinema-arrow"
                  onClick={handleNext}
                  aria-label="Next destination"
                >
                  <FiChevronRight size={18} />
                </button>
              </div>
              <span className="qmt-cinema-counter">
                {String(activeIndex + 1).padStart(2, '0')} — {String(HERO_DESTINATIONS.length).padStart(2, '0')}
              </span>
            </div>
          </div>
        </div>

        {/* Working Search & Service Selector Panel (preserves all booking CTAs & mobile icon grid) */}
        <div className="qmt-cinema-search-wrap">
          <HeroSearchPanel
            trip={trip}
            setTrip={setTrip}
            scope={scope}
            setScope={setScope}
            onSubmit={onSubmit}
            isSubmitting={isSubmitting}
          />
        </div>
      </div>
    </section>
  );
}

export default HomeHero;
