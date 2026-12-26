/**
 * Travel Services Directory Page (/travel-services) — QuoteMeTrip.
 *
 * Showcases the 5 verified travel service offerings:
 * Private Tours, Private Transfers, Minibus with Driver, Licensed Guides, and Hot Air Balloons.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@troublefree/i18n';
import { SectionHeading, CTASection } from '@troublefree/ui';
import { getTravelServices } from '../../services/public-api.js';
import { usePageMetadata } from '../../hooks/usePageMetadata.js';
import { PublicBreadcrumbs } from '../../components/public/PublicBreadcrumbs.jsx';
import { useAuth } from '../../features/auth/auth-context.js';

function getServiceName(svc, t) {
  const map = {
    'private-tours': 'services.service.privateTours.name',
    'private-transfer': 'services.service.privateTransfer.name',
    'minibus-with-driver': 'services.service.minibusWithDriver.name',
    guide: 'services.service.guide.name',
    'hot-air-balloon': 'services.service.hotAirBalloon.name',
  };
  const key = map[svc.slug];
  return key ? t(key, svc.name) : svc.name;
}

function getServiceSummary(svc, t) {
  const map = {
    'private-tours': 'services.service.privateTours.tagline',
    'private-transfer': 'services.service.privateTransfer.tagline',
    'minibus-with-driver': 'services.service.minibusWithDriver.tagline',
    guide: 'services.service.guide.tagline',
    'hot-air-balloon': 'services.service.hotAirBalloon.tagline',
  };
  const key = map[svc.slug];
  return key ? t(key, svc.summary || svc.tagline) : svc.summary || svc.tagline;
}

export function TravelServicesPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [services, setServices] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  usePageMetadata(
    t('services.title', 'Travel Services in Turkey'),
    t(
      'services.subtitle',
      'Explore verified travel services in Turkey: private tours, airport transfers, minibus with driver, licensed tour guides, and Cappadocia hot air balloon flights.',
    ),
  );

  const planTripHref = user ? '/plan-trip' : '/login?redirect=/plan-trip';

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await getTravelServices({ search });
        if (active) setServices(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search]);

  return (
    <div className="tf-public-container">
      <PublicBreadcrumbs items={[{ label: t('header.travelServices', 'Travel Services') }]} />

      <SectionHeading
        title={t('services.title', 'Travel Services in Turkey')}
        subtitle={t(
          'services.subtitle',
          'Customizable services delivered by licensed, verified local travel agencies.',
        )}
      />

      <div className="tf-filter-bar" style={{ maxWidth: '36rem', margin: '0 auto 2.5rem' }}>
        <input
          type="text"
          className="tf-input tf-search-input"
          placeholder={t(
            'services.searchPlaceholder',
            'Search travel services (tours, transfer, guide, balloon)...',
          )}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search travel services"
        />
      </div>

      {loading ? (
        <div className="tf-grid-3" aria-label="Loading travel services" style={{ marginBottom: '4rem' }}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="tf-portal-skeleton"
              style={{ height: '290px', borderRadius: '16px' }}
            />
          ))}
        </div>
      ) : services.length === 0 ? (
        <div className="tf-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <h3>{t('services.noMatch', 'No travel services matched your search.')}</h3>
          <button
            type="button"
            className="tf-btn tf-btn-ghost"
            onClick={() => setSearch('')}
            style={{ marginTop: '1rem' }}
          >
            {t('services.resetSearch', 'Reset Search')}
          </button>
        </div>
      ) : (
        <div className="tf-grid-3" style={{ marginBottom: '4rem' }}>
          {services.map((svc) => (
            <div
              key={svc.id}
              className="tf-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                borderRadius: '16px',
                padding: 0,
                border: '1px solid #e2dcd1',
                boxShadow: '0 4px 16px rgba(12, 78, 40, 0.06)',
              }}
            >
              <div
                style={{
                  aspectRatio: '16 / 10',
                  width: '100%',
                  position: 'relative',
                  overflow: 'hidden',
                  background: '#0c4e28',
                }}
              >
                <img
                  src={svc.featuredImage || svc.image || '/images/hero.png'}
                  alt={getServiceName(svc, t)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = '/images/hero.png';
                  }}
                />
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(9,45,24,0.68) 100%)',
                    pointerEvents: 'none',
                  }}
                />
                <span
                  className="tf-card-badge"
                  style={{
                    position: 'absolute',
                    top: '10px',
                    left: '10px',
                    background: 'rgba(12, 78, 40, 0.92)',
                    color: '#ffffff',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: '999px',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  {t('services.verifiedService', 'Verified')}
                </span>
              </div>
              <div
                style={{
                  padding: '0.95rem 1rem 1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <h3
                  style={{
                    margin: '0 0 0.35rem',
                    fontSize: 'clamp(0.96rem, 1.4vw, 1.15rem)',
                    fontWeight: 800,
                    color: '#13291c',
                    lineHeight: 1.25,
                  }}
                >
                  {getServiceName(svc, t)}
                </h3>
                <p
                  style={{
                    margin: '0 0 0.75rem',
                    fontSize: '0.84rem',
                    color: '#4e5754',
                    lineHeight: 1.45,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    flex: 1,
                  }}
                >
                  {getServiceSummary(svc, t)}
                </p>

                <div style={{ margin: '0 0 0.85rem' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {(svc.destinations || ['Istanbul', 'Cappadocia', 'Antalya']).slice(0, 2).map((d) => (
                      <span
                        key={d}
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          background: '#e5f2ea',
                          color: '#0c4e28',
                          padding: '2px 7px',
                          borderRadius: '999px',
                        }}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.45rem',
                    marginTop: 'auto',
                  }}
                >
                  <Link
                    to={`/travel-services/${svc.slug}`}
                    className="tf-btn tf-btn-ghost tf-btn-sm"
                    style={{ textAlign: 'center', flex: '1 1 70px', padding: '0.45rem 0.6rem', fontSize: '0.8rem' }}
                  >
                    {t('services.viewDetails', 'Details')}
                  </Link>
                  <Link
                    to={
                      svc.slug?.includes('cruise') ? '/book/blue-cruise' :
                      svc.slug?.includes('hotel') ? '/book/hotels' :
                      svc.slug?.includes('vehicle') || svc.slug?.includes('driver') ? '/book/vehicle-driver' :
                      svc.slug?.includes('guide') || svc.slug?.includes('activit') ? '/book/guide-activities' :
                      svc.slug?.includes('transfer') || svc.slug?.includes('airport') ? '/book/airport-transfer' :
                      svc.slug?.includes('full') || svc.slug?.includes('package') ? '/book/full-turkey' :
                      '/book/multi-service'
                    }
                    className="tf-btn tf-btn-primary tf-btn-sm"
                    style={{ flex: '2 1 110px', textAlign: 'center', padding: '0.45rem 0.65rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                  >
                    {t('services.requestQuote', 'Request Quote →')}
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <CTASection
        title={t('home.cta.title', 'Ready to Plan Your Trip?')}
        subtitle={t(
          'home.cta.subtitle',
          'Build your route now and start receiving competitive agency quotations.',
        )}
        ctaHref={planTripHref}
      />
    </div>
  );
}

export default TravelServicesPage;
