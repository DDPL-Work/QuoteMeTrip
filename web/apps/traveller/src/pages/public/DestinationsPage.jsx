/**
 * Destinations List Page (/destinations) — QuoteMeTrip.
 *
 * Searchable & filterable destination directory with country links,
 * loading, empty, and error states.
 */

import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useI18n, useBatchDynamicTranslation } from '@troublefree/i18n';
import { SectionHeading, DestinationCard } from '@troublefree/ui';
import { getDestinations } from '../../services/public-api.js';
import { usePageMetadata } from '../../hooks/usePageMetadata.js';
import { PublicBreadcrumbs } from '../../components/public/PublicBreadcrumbs.jsx';

export function DestinationsPage() {
  const { t, locale } = useI18n();
  const [destinations, setDestinations] = useState([]);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  usePageMetadata(
    t('destinations.title', 'Explore Destinations in Turkey'),
    t(
      'destinations.subtitle',
      'Discover inspiring destinations across Turkey including Istanbul, Cappadocia, Antalya, Pamukkale, and Ephesus. Build your custom travel route.',
    ),
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const list = await getDestinations({ search, region });
        if (active) setDestinations(list);
      } catch (err) {
        if (active) setError(err?.message || t('common.error', 'Failed to load content.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search, region, t]);

  const batchItems = useMemo(
    () =>
      destinations.flatMap((d) => [
        {
          contentType: 'travel_guide_destination',
          contentId: d.slug || d.id,
          fieldName: 'name',
          sourceText: d.name,
        },
        {
          contentType: 'travel_guide_destination',
          contentId: d.slug || d.id,
          fieldName: 'tagline',
          sourceText: d.tagline || d.description,
        },
      ]),
    [destinations],
  );

  const { translationsMap = {}, getTranslated } = useBatchDynamicTranslation({ items: batchItems });

  return (
    <div className="tf-public-container">
      <PublicBreadcrumbs items={[{ label: t('header.destinations', 'Destinations') }]} />

      <SectionHeading
        title={t('destinations.title', 'Explore Destinations')}
        subtitle={t(
          'destinations.subtitle',
          'Discover inspiring places and start planning your custom travel route.',
        )}
      />

      {/* Featured Country Hub Banner — MMT-inspired rich emerald showcase */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '1.35rem 1.5rem',
          marginBottom: '1.5rem',
          borderRadius: '18px',
          background: 'linear-gradient(135deg, #093d20 0%, #0f6234 65%, #168044 100%)',
          color: '#ffffff',
          boxShadow: '0 14px 32px -18px rgba(12, 78, 40, 0.55)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ maxWidth: '580px', minWidth: 0 }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: '0.72rem',
              fontWeight: 700,
              color: '#ffdfb8',
              background: 'rgba(252, 124, 0, 0.24)',
              border: '1px solid rgba(255, 179, 102, 0.5)',
              padding: '3px 10px',
              borderRadius: '999px',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              marginBottom: '0.5rem',
            }}
          >
            {t('destinations.featuredRegion', 'Featured Region')}
          </span>
          <h3 style={{ margin: '0 0 0.25rem', fontSize: 'clamp(1.15rem, 2.5vw, 1.4rem)', color: '#ffffff', fontWeight: 800 }}>
            {t('destinations.turkeyGuide', 'Turkey (Türkiye) Country Guide')}
          </h3>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'rgba(236, 253, 245, 0.9)', lineHeight: 1.45 }}>
            {t(
              'destinations.turkeyGuideDesc',
              'View national travel essentials, popular holiday circuits, and regional services.',
            )}
          </p>
        </div>
        <Link
          to="/destinations/turkey"
          className="tf-btn"
          style={{
            background: 'linear-gradient(135deg, #ff8f1f 0%, #e06d00 100%)',
            color: '#ffffff',
            fontWeight: 700,
            padding: '0.65rem 1.2rem',
            borderRadius: '10px',
            boxShadow: '0 8px 20px -8px rgba(252, 124, 0, 0.65)',
            whiteSpace: 'nowrap',
            textDecoration: 'none',
          }}
        >
          {t('destinations.exploreTurkey', 'Explore Turkey Hub →')}
        </Link>
      </div>

      {/* Quick Region Filter Pill Rail */}
      <div
        className="qmt-scroll-rail"
        role="tablist"
        aria-label="Filter destinations by region"
        style={{ marginBottom: '1.1rem', paddingBottom: '4px' }}
      >
        {[
          { key: 'all', label: t('destinations.allRegions', 'All Regions') },
          { key: 'marmara', label: t('destinations.region.marmara', 'Marmara') },
          { key: 'central anatolia', label: t('destinations.region.centralAnatolia', 'Central Anatolia') },
          { key: 'mediterranean', label: t('destinations.region.mediterranean', 'Mediterranean') },
          { key: 'aegean', label: t('destinations.region.aegean', 'Aegean') },
          { key: 'black sea', label: t('destinations.region.blackSea', 'Black Sea') },
        ].map((item) => {
          const active = region === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRegion(item.key)}
              style={{
                flex: '0 0 auto',
                padding: '0.48rem 0.95rem',
                borderRadius: '999px',
                border: active ? '1.5px solid #147d33' : '1px solid #d5e0d9',
                background: active ? '#e5f2ea' : '#ffffff',
                color: active ? '#0c4e28' : '#334155',
                fontWeight: active ? 700 : 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="tf-filter-bar">
        <input
          type="text"
          className="tf-input tf-search-input"
          placeholder={t(
            'destinations.searchPlaceholder',
            'Search destinations by name or region...',
          )}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search destinations"
        />
        <select
          className="tf-input"
          style={{ width: 'auto' }}
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label="Filter by region"
        >
          <option value="all">{t('destinations.allRegions', 'All Regions')}</option>
          <option value="marmara">{t('destinations.region.marmara', 'Marmara')}</option>
          <option value="central anatolia">{t('destinations.region.centralAnatolia', 'Central Anatolia')}</option>
          <option value="mediterranean">{t('destinations.region.mediterranean', 'Mediterranean')}</option>
          <option value="aegean">{t('destinations.region.aegean', 'Aegean')}</option>
          <option value="black sea">{t('destinations.region.blackSea', 'Black Sea')}</option>
        </select>
      </div>

      {loading && (
        <div className="tf-grid-3" aria-label="Loading destinations">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="tf-portal-skeleton"
              style={{ height: '240px', borderRadius: '16px' }}
            />
          ))}
        </div>
      )}

      {error && (
        <div className="tf-error" style={{ textAlign: 'center', margin: '2rem 0' }}>
          <p>{error}</p>
          <button type="button" className="tf-btn tf-btn-ghost" onClick={() => setSearch('')}>
            {t('common.retry', 'Try Again')}
          </button>
        </div>
      )}

      {!loading && !error && destinations.length === 0 && (
        <div className="tf-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <h3>{t('common.empty', 'No results found matching your query.')}</h3>
          <p className="tf-card-text">{t('guide.adjustSearch', 'Try adjusting your search terms or filters.')}</p>
          <button
            type="button"
            className="tf-btn tf-btn-ghost"
            onClick={() => {
              setSearch('');
              setRegion('all');
            }}
          >
            {t('guide.clearFilters', 'Clear Filters')}
          </button>
        </div>
      )}

      {!loading && !error && destinations.length > 0 && (
        <div className="tf-grid-3">
          {destinations.map((dest) => (
            <DestinationCard
              key={dest.id}
              destination={dest}
              translatedName={getTranslated ? getTranslated('travel_guide_destination', dest.slug || dest.id, 'name', dest.name) : (translationsMap && translationsMap[`travel_guide_destination:${dest.slug || dest.id}:name`])}
              translatedTagline={getTranslated ? getTranslated('travel_guide_destination', dest.slug || dest.id, 'tagline', dest.tagline) : (translationsMap && translationsMap[`travel_guide_destination:${dest.slug || dest.id}:tagline`])}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default DestinationsPage;
