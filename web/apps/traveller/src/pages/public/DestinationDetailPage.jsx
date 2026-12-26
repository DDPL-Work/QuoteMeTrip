/**
 * Destination Detail Page (/destinations/:countrySlug/:destinationSlug) — QuoteMeTrip.
 * Luxury Destination Explorer layout (Reference 3) strictly using QuoteMeTrip brand colours:
 * Emerald Green (#0C4E28), Secondary Emerald (#147D33), Warm Orange (#FC7C00), Cream (#FFFBF3).
 */

import { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  FiArrowRight,
  FiBookmark,
  FiCalendar,
  FiChevronLeft,
  FiChevronRight,
  FiMapPin,
  FiShare2,
  FiSun,
} from 'react-icons/fi';
import { useI18n, useDynamicTranslation } from '@troublefree/i18n';
import { GuideCard, CTASection } from '@troublefree/ui';
import { getDestinationBySlug } from '../../services/public-api.js';
import { useAuth } from '../../features/auth/auth-context.js';
import { usePageMetadata } from '../../hooks/usePageMetadata.js';
import { PublicBreadcrumbs } from '../../components/public/PublicBreadcrumbs.jsx';
import { resolveDestinationImage } from '../../components/portal/destinationMedia.js';

const HIGHLIGHTS_TR = {
  'Hagia Sophia': 'Ayasofya Camii',
  'Bosphorus Cruise': 'Boğaz Turu',
  'Grand Bazaar': 'Kapalıçarşı',
  'Topkapi Palace': 'Topkapı Sarayı',
  'Galata Tower': 'Galata Kulesi',
  'Sultanahmet Square': 'Sultanahmet Meydanı',
  'Goreme Open Air Museum': 'Göreme Açık Hava Müzesi',
  'Love Valley & Rose Valley': 'Aşk Vadisi ve Güllüdere Vadisi',
  'Derinkuyu Underground City': 'Derinkuyu Yeraltı Şehri',
  'Uchisar Castle': 'Uçhisar Kalesi',
  'Pigeon Valley': 'Güvercinlik Vadisi',
  'Kaleici Old Town': 'Kaleiçi Tarihi Merkez',
  'Duden Waterfalls': 'Düden Şelaleleri',
  'Aspendos Roman Theater': 'Aspendos Roma Tiyatrosu',
  'Perge Ancient City': 'Perge Antik Kenti',
  'Konyaalti Beach': 'Konyaaltı Plajı',
  'White Travertine Terraces': 'Beyaz Traverten Terasları',
  'Hierapolis Ancient City': 'Hierapolis Antik Kenti',
  'Cleopatra Antique Pool': 'Kleopatra Antik Havuzu',
  'Hierapolis Roman Amphitheater': 'Hierapolis Roma Amfitiyatrosu',
  'Hierapolis Archaeology Museum': 'Hierapolis Arkeoloji Müzesi',
  'Library of Celsus': 'Celsus Kütüphanesi',
  'Great Theatre of Ephesus': 'Büyük Efes Tiyatrosu',
  'Terraced Houses': 'Yamaç Evleri',
  'Temple of Hadrian': 'Hadrian Tapınağı',
  'House of the Virgin Mary': 'Meryem Ana Evi',
  'Sirince Hilltop Village': 'Şirince Köyü',
  'Bodrum Castle': 'Bodrum Kalesi',
  'Yalikavak Marina': 'Yalıkavak Marina',
  'Bodrum Amphitheater': 'Bodrum Amfitiyatrosu',
  'Gumusluk Bay': 'Gümüşlük Koyu',
  'Sumela Monastery': 'Sümela Manastırı',
  'Uzungol Lake': 'Uzungöl',
  'Ayder Plateau': 'Ayder Yaylası',
  'Zilkale Castle': 'Zilkale',
};

const WISHLIST_KEY = 'qmt_hero_saved_destinations';
const DOW_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const BUDGET_TIERS = ['Budget', 'Standard', 'Luxury'];

function buildMonthGrid(year, month) {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, iso: `${year}-${mm}-${dd}` });
  }
  return cells;
}

export function DestinationDetailPage() {
  const params = useParams();
  const slug = params.destinationSlug || params.slug;
  const countrySlug = params.countrySlug || 'turkey';

  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [budgetTier, setBudgetTier] = useState('Standard');
  const [copied, setCopied] = useState(false);

  const now = new Date();
  const [calMonth, setCalMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [startIso, setStartIso] = useState('');
  const [endIso, setEndIso] = useState('');

  const [savedIds, setSavedIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem(WISHLIST_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setActivePhotoIdx(0);
    (async () => {
      try {
        const res = await getDestinationBySlug(slug, countrySlug);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err?.message || 'Destination not found.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, countrySlug]);

  const destination = data?.destination;
  const destName = destination?.name || 'Destination';
  usePageMetadata(
    `${destName} Travel Guide & Highlights`,
    destination?.tagline || destination?.description,
  );

  const { text: translatedName } = useDynamicTranslation({
    contentType: 'travel_guide_destination',
    contentId: destination?.id || slug,
    fieldName: 'name',
    sourceText: destination?.name || '',
  });

  const { text: translatedTagline } = useDynamicTranslation({
    contentType: 'travel_guide_destination',
    contentId: destination?.id || slug,
    fieldName: 'tagline',
    sourceText: destination?.shortDescription || destination?.tagline || '',
  });

  const { text: translatedDescription } = useDynamicTranslation({
    contentType: 'travel_guide_destination',
    contentId: destination?.id || slug,
    fieldName: 'description',
    sourceText: destination?.description || '',
  });

  const localizedRegion = useMemo(() => {
    if (!destination?.region) return '';
    const keyMap = {
      aegean: 'destinations.region.aegean',
      ege: 'destinations.region.aegean',
      'central anatolia': 'destinations.region.centralAnatolia',
      'iç anadolu': 'destinations.region.centralAnatolia',
      mediterranean: 'destinations.region.mediterranean',
      akdeniz: 'destinations.region.mediterranean',
      marmara: 'destinations.region.marmara',
      'black sea': 'destinations.region.blackSea',
      karadeniz: 'destinations.region.blackSea',
    };
    const key = keyMap[destination.region.toLowerCase().trim()];
    return key ? t(key, destination.region) : destination.region;
  }, [destination?.region, t]);

  const localizedCountry = useMemo(() => {
    if (
      locale === 'tr' &&
      (destination?.country?.toLowerCase() === 'turkey' ||
        destination?.country?.toLowerCase() === 'türkiye')
    ) {
      return 'Türkiye';
    }
    return destination?.country || 'Turkey';
  }, [destination?.country, locale]);

  const localizedBestTime = useMemo(() => {
    if (!destination?.bestTimeToVisit || typeof destination.bestTimeToVisit !== 'string') {
      return destination?.bestTimeToVisit || 'April - October';
    }
    if (locale !== 'tr') return destination.bestTimeToVisit;
    const months = {
      January: 'Ocak',
      February: 'Şubat',
      March: 'Mart',
      April: 'Nisan',
      May: 'Mayıs',
      June: 'Haziran',
      July: 'Temmuz',
      August: 'Ağustos',
      September: 'Eylül',
      October: 'Ekim',
      November: 'Kasım',
      December: 'Aralık',
    };
    let result = destination.bestTimeToVisit;
    for (const [en, tr] of Object.entries(months)) {
      result = result.replace(new RegExp(`\\b${en}\\b`, 'g'), tr);
    }
    return result;
  }, [destination?.bestTimeToVisit, locale]);

  const planTripQuery = useMemo(() => {
    const q = new URLSearchParams();
    q.set('destination', destName);
    if (startIso) q.set('startDate', startIso);
    if (endIso) q.set('endDate', endIso);
    if (budgetTier) q.set('tier', budgetTier.toLowerCase());
    return `/plan-trip?${q.toString()}`;
  }, [destName, startIso, endIso, budgetTier]);

  const planTripHref = user
    ? planTripQuery
    : `/login?redirect=${encodeURIComponent(planTripQuery)}`;

  const isSaved = savedIds.includes(slug);
  const toggleSave = () => {
    setSavedIds((prev) => {
      const next = prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug];
      try {
        window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleShare = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDayClick = (iso) => {
    if (!startIso || (startIso && endIso)) {
      setStartIso(iso);
      setEndIso('');
    } else if (iso < startIso) {
      setStartIso(iso);
    } else {
      setEndIso(iso);
    }
  };

  const shiftMonth = (delta) => {
    setCalMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const monthLabel = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(
    locale === 'tr' ? 'tr-TR' : 'en-US',
    { month: 'long', year: 'numeric' },
  );
  const monthCells = buildMonthGrid(calMonth.year, calMonth.month);

  if (loading) {
    return (
      <div className="tf-public-container" style={{ textAlign: 'center', padding: '5rem 0' }}>
        <p>{t('common.loading', 'Loading...')}</p>
      </div>
    );
  }

  if (error || !destination) {
    return (
      <div className="tf-public-container" style={{ textAlign: 'center', padding: '5rem 1.5rem' }}>
        <h2>{t('destinations.notFound', 'Destination Not Found')}</h2>
        <p className="tf-card-text">
          {error || t('destinations.notFoundDesc', 'The requested destination does not exist.')}
        </p>
        <Link to="/destinations" className="tf-btn tf-btn-primary">
          {t('destinations.backToDestinations', 'Back to Destinations')}
        </Link>
      </div>
    );
  }

  const { relatedGuides = [], relevantServices = [] } = data || {};
  const displayName = translatedName || destination.name;
  const displayTagline = translatedTagline || destination.shortDescription || destination.tagline;

  const gallery = [
    destination.image || resolveDestinationImage(slug, 0),
    resolveDestinationImage('cappadocia', 0),
    resolveDestinationImage('istanbul', 1),
    resolveDestinationImage('antalya', 2),
  ].filter((src, idx, arr) => Boolean(src) && arr.indexOf(src) === idx);
  const activeHeroImg = gallery[activePhotoIdx] || gallery[0];

  const places = Array.isArray(destination?.popularPlaces) ? destination.popularPlaces : [];

  return (
    <div className="tf-public-container" style={{ paddingTop: '1.25rem', paddingBottom: '2.5rem' }}>
      <PublicBreadcrumbs
        items={[
          { label: t('header.destinations', 'Destinations'), to: '/destinations' },
          { label: localizedCountry, to: `/destinations/${destination.countrySlug || 'turkey'}` },
          { label: displayName },
        ]}
      />

      {/* Reference 3 Cinematic Destination Hero Banner */}
      <section className="qmt-dest-hero-banner" aria-label={`${displayName} hero`}>
        <img
          src={activeHeroImg}
          alt={displayName}
          className="qmt-dest-main-img"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/images/route1.avif';
          }}
        />
        <div className="qmt-dest-hero-scrim" aria-hidden="true" />

        <div className="qmt-dest-hero-top">
          <div className="qmt-dest-thumbs" role="group" aria-label="Destination gallery thumbnails">
            {gallery.map((src, idx) => (
              <button
                key={src}
                type="button"
                className={`qmt-dest-thumb-btn ${idx === activePhotoIdx ? 'is-active' : ''}`}
                onClick={() => setActivePhotoIdx(idx)}
                aria-label={`View photo ${idx + 1}`}
              >
                <img src={src} alt="" />
              </button>
            ))}
          </div>

          <span className="qmt-pill" style={{ background: 'rgba(7,51,26,0.68)', color: '#fff', backdropFilter: 'blur(6px)' }}>
            <FiMapPin size={13} color="#FFDFB8" /> {localizedRegion}, {localizedCountry}
          </span>
        </div>

        <div className="qmt-dest-hero-bottom">
          <div style={{ maxWidth: '640px' }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(2rem, 4.5vw, 3.3rem)', fontWeight: 800, lineHeight: 1.05, color: '#fff' }}>
              {displayName}
            </h1>
            <p style={{ margin: '0.5rem 0 0', fontSize: 'clamp(0.95rem, 1.5vw, 1.1rem)', color: 'rgba(236,253,245,0.92)', lineHeight: 1.45 }}>
              {displayTagline}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className="qmt-btn-glass"
              onClick={handleShare}
              aria-label="Share destination link"
              style={{ minHeight: '40px', padding: '0 14px', fontSize: '0.82rem' }}
            >
              <FiShare2 size={15} /> {copied ? 'Copied!' : 'Share'}
            </button>
            <button
              type="button"
              className={isSaved ? 'qmt-btn-orange' : 'qmt-btn-glass'}
              onClick={toggleSave}
              aria-label={isSaved ? 'Remove from wishlist' : 'Save destination'}
              style={{ minHeight: '40px', padding: '0 14px', fontSize: '0.82rem' }}
            >
              <FiBookmark size={15} /> {isSaved ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>
      </section>

      {/* Reference 3 Multi-Column Explorer Bento Grid */}
      <section className="qmt-explorer-grid" aria-label="Destination explorer details">
        {/* Left Column: Must-See Places */}
        <div className="qmt-explorer-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
              {t('destinations.highlights', `Must-See in ${displayName}`)}
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: 'var(--qmt-muted)' }}>
              Curated landmarks and highlights across the region.
            </p>
          </div>

          {places.length > 0 ? (
            places.slice(0, 4).map((place, idx) => {
              const label = locale === 'tr' && HIGHLIGHTS_TR[place] ? HIGHLIGHTS_TR[place] : place;
              return (
                <div key={place} className="qmt-place-card">
                  <img src={gallery[idx % gallery.length] || resolveDestinationImage(place, idx)} alt={label} loading="lazy" />
                  <div className="qmt-place-label">{label}</div>
                </div>
              );
            })
          ) : (
            <p style={{ fontSize: '0.86rem', color: 'var(--qmt-muted)', margin: 0 }}>
              Local agencies can recommend top highlights tailored to your schedule.
            </p>
          )}
        </div>

        {/* Center Column: Overview, Best Time & Services */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
            <div className="qmt-explorer-card" style={{ background: 'linear-gradient(135deg, #FFF4E6 0%, #FFFBF3 100%)' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#E06D00', fontWeight: 800, fontSize: '0.78rem' }}>
                <FiSun size={15} /> BEST TIME TO VISIT
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--qmt-text)', marginTop: '6px' }}>
                {localizedBestTime}
              </div>
            </div>

            <div className="qmt-explorer-card" style={{ background: 'linear-gradient(135deg, #E5F2EA 0%, #FFFFFF 100%)' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#0C4E28', fontWeight: 800, fontSize: '0.78rem' }}>
                <FiMapPin size={15} /> REGION
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--qmt-text)', marginTop: '6px' }}>
                {localizedRegion}, {localizedCountry}
              </div>
            </div>
          </div>

          <div className="qmt-explorer-card">
            <h2 style={{ margin: '0 0 0.65rem', fontSize: '1.25rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
              {t('destinations.overview', 'Overview')}
            </h2>
            <p style={{ margin: 0, fontSize: '0.96rem', lineHeight: 1.7, color: 'var(--qmt-muted)' }}>
              {translatedDescription || destination.description}
            </p>
          </div>

          {relevantServices.length > 0 && (
            <div className="qmt-explorer-card">
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '1.08rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                {t('destination.availableServices', { name: displayName }, `Available Services in ${displayName}`)}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                {relevantServices.map((svc) => (
                  <div
                    key={svc.id}
                    style={{
                      padding: '1rem',
                      borderRadius: '14px',
                      background: 'var(--qmt-cream)',
                      border: '1px solid var(--qmt-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <strong style={{ color: 'var(--qmt-emerald)', fontSize: '0.96rem' }}>{svc.name}</strong>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--qmt-muted)', flex: 1 }}>
                      {svc.tagline}
                    </p>
                    <Link
                      to={`/travel-services/${svc.slug}`}
                      style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--qmt-orange-dark)', textDecoration: 'none' }}
                    >
                      {t('services.viewDetails', 'Service Details →')}
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Interactive Date Calendar & Budget Planner (Ref 3) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="qmt-explorer-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--qmt-text)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <FiCalendar size={15} color="#FC7C00" /> Choose Your Dates
              </h3>
            </div>
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.78rem', color: 'var(--qmt-muted)' }}>
              {startIso && endIso
                ? `${startIso} → ${endIso}`
                : startIso
                  ? `Start: ${startIso} (pick return date)`
                  : 'Select arrival and departure dates.'}
            </p>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
              <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--qmt-emerald)', padding: '4px' }}>
                <FiChevronLeft size={16} />
              </button>
              <strong style={{ fontSize: '0.86rem', color: 'var(--qmt-text)' }}>{monthLabel}</strong>
              <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--qmt-emerald)', padding: '4px' }}>
                <FiChevronRight size={16} />
              </button>
            </div>

            <div className="qmt-cal-grid">
              {DOW_LABELS.map((d, i) => (
                <div key={i} className="qmt-cal-dow">
                  {d}
                </div>
              ))}
              {monthCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const isSelected = cell.iso === startIso || cell.iso === endIso;
                const isInRange = startIso && endIso && cell.iso > startIso && cell.iso < endIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={`qmt-cal-day ${isSelected ? 'is-selected' : ''} ${isInRange ? 'is-in-range' : ''}`}
                    onClick={() => handleDayClick(cell.iso)}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="qmt-explorer-card">
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
              Budget Planner
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--qmt-muted)' }}>
              Choose your preferred comfort level for agency quotations.
            </p>
            <div className="qmt-budget-pills">
              {BUDGET_TIERS.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={`qmt-budget-pill ${budgetTier === tier ? 'is-active' : ''}`}
                  onClick={() => setBudgetTier(tier)}
                >
                  {tier}
                </button>
              ))}
            </div>

            <a
              href={planTripHref}
              className="qmt-btn-orange"
              style={{ width: '100%', boxSizing: 'border-box', marginTop: '1.1rem' }}
            >
              {locale === 'tr'
                ? `${displayName} İçin Rota Planla`
                : `${t('destinations.planCTA', 'Plan a Trip to')} ${displayName}`}{' '}
              <FiArrowRight size={15} />
            </a>
          </div>
        </div>
      </section>

      {/* Related Guides */}
      {relatedGuides.length > 0 && (
        <section style={{ marginBottom: '3rem' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '1.25rem', color: 'var(--qmt-text)' }}>
            {t('destinations.relatedGuides', 'Travel Guides for')} {displayName}
          </h2>
          <div className="tf-grid-3">
            {relatedGuides.map((guide) => (
              <GuideCard key={guide.id} guide={guide} />
            ))}
          </div>
        </section>
      )}

      <CTASection
        title={
          locale === 'tr'
            ? `${displayName} İçin Seyahat Planlayın`
            : `${t('destinations.planCTA', 'Plan a Trip to')} ${displayName}`
        }
        subtitle={t(
          'destinations.ctaSubtitle',
          'Build your route including this destination and get custom agency quotations.',
        )}
        ctaHref={planTripHref}
      />
    </div>
  );
}

export default DestinationDetailPage;
