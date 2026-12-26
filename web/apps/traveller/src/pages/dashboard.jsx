import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowRight,
  FiBookmark,
  FiBriefcase,
  FiCalendar,
  FiCompass,
  FiFileText,
  FiGlobe,
  FiInbox,
  FiLayers,
  FiMapPin,
  FiMessageSquare,
  FiRefreshCw,
} from 'react-icons/fi';
import { useAuth } from '../features/auth/auth-context.js';
import { useI18n } from '@troublefree/i18n';
import { useTravellerDashboard } from '../features/dashboard/useTravellerDashboard.js';
import { travellerApi, getMediaUrl } from '../lib/api.js';
import {
  StatusBadge,
  Skeleton,
  EmptyState,
  ErrorState,
  getTravelRequestDisplayName,
  formatRequestIdentifier,
} from '@troublefree/ui';
import { MotionPage } from '../components/motion/MotionPage.jsx';
import { BookingProgressTimeline } from '../components/portal/BookingProgressTimeline.jsx';
import {
  resolveDestinationImage,
  INSPIRATION_DESTINATIONS,
} from '../components/portal/destinationMedia.js';

const WISHLIST_KEY = 'qmt_hero_saved_destinations';

function getTimeOfDay(t) {
  const hour = new Date().getHours();
  if (hour < 12) return t('dashboard.welcome.time.morning', 'morning');
  if (hour < 18) return t('dashboard.welcome.time.afternoon', 'afternoon');
  return t('dashboard.welcome.time.evening', 'evening');
}

export function DashboardPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { data, loading, error, actions } = useTravellerDashboard();

  const [profile, setProfile] = useState(user?.profile || null);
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
    async function loadProfile() {
      try {
        const res = await travellerApi.getMe();
        const prof = res?.profile || res?.data?.profile || res?.data || res;
        if (active && prof) {
          setProfile(prof);
        }
      } catch {
        // Fall back gracefully to user?.profile
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = async () => {
    actions.refreshAll();
    try {
      const res = await travellerApi.getMe();
      const prof = res?.profile || res?.data?.profile || res?.data || res;
      if (prof) setProfile(prof);
    } catch {
      // Ignore refresh error
    }
  };

  const toggleWishlist = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const { requests, jobs, conversations, quotations, totalQuotationsCount, draftRequest } = data;
  const effectiveQuotationsCount =
    typeof totalQuotationsCount === 'number' ? totalQuotationsCount : quotations.length;
  const unreadMsgCount = (conversations || []).reduce(
    (sum, c) => sum + Number(c?.unreadCount || 0),
    0,
  );

  const isInitialLoading =
    loading.requests && loading.jobs && loading.conversations && loading.notifications;

  // Next action logic driven by real backend state
  let actionBadge = 'NEXT STEP';
  let actionTitle = t('dashboard.action.empty.title', 'Ready to plan your next trip?');
  let actionDesc = t(
    'dashboard.action.empty.desc',
    'Tell us your dates and destinations — verified local agencies will send you custom offers to compare.',
  );
  let actionBtn = t('dashboard.action.empty.btn', 'Plan Your Trip');
  let actionLink = '/plan-trip';

  if (draftRequest) {
    actionBadge = 'DRAFT SAVED';
    actionTitle = t('dashboard.action.draft.title', 'Finish your saved trip draft');
    actionDesc = t(
      'dashboard.action.draft.desc',
      'Your itinerary is ready to submit to verified agencies whenever you are.',
    );
    actionBtn = t('dashboard.action.draft.btn', 'Continue Draft');
    actionLink = `/travel-requests/${draftRequest.id}`;
  } else if (jobs.length > 0) {
    actionBadge = 'ACTIVE TRIP';
    actionTitle = t('dashboard.action.job.title', 'View your active trip details');
    actionDesc = t(
      'dashboard.action.job.desc',
      'Stay in touch with your agency and track every step of your upcoming journey.',
    );
    actionBtn = t('dashboard.action.job.btn', 'Open Trip');
    actionLink = `/jobs/${jobs[0].id}`;
  } else if (effectiveQuotationsCount > 0) {
    actionBadge = `${effectiveQuotationsCount} OFFER${effectiveQuotationsCount === 1 ? '' : 'S'} READY`;
    actionTitle = t('dashboard.action.quote.title', 'Compare your received quotations');
    actionDesc = t(
      'dashboard.action.quote.desc',
      'Verified agencies sent you custom proposals. Review inclusions, prices and pick the best fit.',
    );
    actionBtn = t('dashboard.action.quote.btn', 'Compare Offers');
    actionLink = '/travel-requests?status=quoted';
  }

  const rawAvatar =
    profile?.profilePicture ||
    profile?.avatarUrl ||
    user?.profile?.profilePicture ||
    user?.profile?.avatarUrl ||
    user?.profilePicture ||
    user?.avatarUrl;

  const rawCover =
    profile?.coverImage ||
    profile?.coverImageUrl ||
    user?.profile?.coverImage ||
    user?.profile?.coverImageUrl ||
    user?.coverImage;

  const avatarUrl = getMediaUrl(rawAvatar);
  const coverImageUrl = getMediaUrl(rawCover) || '/images/route1.avif';

  const welcomeTime = getTimeOfDay(t);
  const firstName =
    profile?.firstName ||
    user?.firstName ||
    user?.name?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'Traveller';
  const welcomeRaw = t('dashboard.welcome', { timeOfDay: welcomeTime, name: firstName });
  const welcomeText =
    welcomeRaw && welcomeRaw !== 'dashboard.welcome'
      ? welcomeRaw.replace('{timeOfDay}', welcomeTime).replace('{name}', firstName)
      : `Good ${welcomeTime}, ${firstName}`;
  const initials = (firstName[0] || 'T').toUpperCase();

  if (isInitialLoading) {
    return (
      <div className="qmt-portal-wrap">
        <Skeleton height="250px" borderRadius="22px" />
        <div className="qmt-stat-grid">
          <Skeleton height="92px" borderRadius="16px" />
          <Skeleton height="92px" borderRadius="16px" />
          <Skeleton height="92px" borderRadius="16px" />
          <Skeleton height="92px" borderRadius="16px" />
        </div>
        <div className="qmt-trip-rail">
          <Skeleton height="260px" borderRadius="18px" />
          <Skeleton height="260px" borderRadius="18px" />
        </div>
      </div>
    );
  }

  return (
    <MotionPage>
      <div className="qmt-portal-wrap">
        {/* Top Breadcrumb */}
        <div className="qmt-portal-breadcrumb">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <FiGlobe size={14} /> Public Portal
            </Link>
            <span>/</span>
            <span style={{ fontWeight: 700, color: 'var(--qmt-text)' }}>Dashboard</span>
          </div>
          <Link to="/" className="qmt-portal-home-chip">
            Explore Portal Home <FiArrowRight size={13} />
          </Link>
        </div>

        {/* Stippl-inspired Cinematic Traveller Hero */}
        <section className="qmt-traveller-hero" aria-label="Traveller welcome hero">
          <img
            src={coverImageUrl}
            alt=""
            aria-hidden="true"
            className="qmt-traveller-hero-bg"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = '/images/route1.avif';
            }}
          />
          <div className="qmt-traveller-hero-scrim" aria-hidden="true" />
          <div className="qmt-traveller-hero-body">
            <div className="qmt-traveller-hero-left">
              <Link
                to="/profile"
                className="qmt-traveller-avatar"
                title="View or edit profile"
                aria-label="Open traveller profile"
              >
                {avatarUrl ? <img src={avatarUrl} alt={firstName} /> : <span>{initials}</span>}
              </Link>
              <div style={{ minWidth: 0 }}>
                <span className="qmt-hero-eyebrow">
                  <FiCompass size={12} /> Personal Travel Concierge
                </span>
                <h1 className="qmt-hero-title">{welcomeText}</h1>
                <p className="qmt-hero-subtitle">
                  {t(
                    'dashboard.planNextTrip',
                    'Track your trips, compare verified agency quotations, and plan your next adventure.',
                  )}
                </p>
              </div>
            </div>

            <div className="qmt-hero-actions">
              <Link to="/plan-trip" className="qmt-btn-orange">
                <FiCompass size={16} /> Plan Your Next Trip
              </Link>
              <Link to="/destinations" className="qmt-btn-glass">
                Explore Destinations
              </Link>
              <button
                type="button"
                onClick={handleRefresh}
                className="qmt-btn-glass"
                aria-label={t('dashboard.refresh', 'Refresh dashboard')}
                title="Refresh"
                style={{ padding: '0.68rem 0.85rem' }}
              >
                <FiRefreshCw size={15} />
              </button>
            </div>
          </div>
        </section>

        {/* Contextual Next Action Banner */}
        <section className="qmt-action-banner" aria-label="Recommended next action">
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <span className="qmt-sec-badge is-orange">{actionBadge}</span>
            <h2
              style={{
                margin: '4px 0 4px',
                fontSize: 'clamp(1.05rem, 2vw, 1.3rem)',
                fontWeight: 800,
                color: 'var(--qmt-text)',
              }}
            >
              {actionTitle}
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--qmt-muted)' }}>
              {actionDesc}
            </p>
          </div>
          <Link to={actionLink} className="qmt-btn-emerald">
            {actionBtn} <FiArrowRight size={15} />
          </Link>
        </section>

        {/* 4-Column Travel Overview KPI Strip */}
        <section aria-label="Travel overview statistics">
          <div className="qmt-stat-grid">
            <Link to="/travel-requests" className="qmt-stat-card">
              <div className="qmt-stat-icon">
                <FiInbox size={20} />
              </div>
              <div>
                <div className="qmt-stat-value">{loading.requests ? '—' : requests.length}</div>
                <div className="qmt-stat-label">
                  {t('dashboard.summary.requests', 'Travel Requests')}
                </div>
              </div>
            </Link>

            <Link to="/travel-requests?status=quoted" className="qmt-stat-card">
              <div className="qmt-stat-icon is-orange">
                <FiLayers size={20} />
              </div>
              <div>
                <div className="qmt-stat-value">{loading.requests ? '—' : effectiveQuotationsCount}</div>
                <div className="qmt-stat-label">
                  {t('dashboard.summary.quotations', 'Quotations')}
                </div>
              </div>
            </Link>

            <Link to="/bookings" className="qmt-stat-card">
              <div className="qmt-stat-icon">
                <FiBriefcase size={20} />
              </div>
              <div>
                <div className="qmt-stat-value">{loading.jobs ? '—' : jobs.length}</div>
                <div className="qmt-stat-label">
                  {t('dashboard.summary.jobs', 'Active Trips')}
                </div>
              </div>
            </Link>

            <Link to="/messages" className="qmt-stat-card">
              <div className="qmt-stat-icon is-orange">
                <FiMessageSquare size={20} />
              </div>
              <div>
                <div className="qmt-stat-value">
                  {loading.conversations ? '—' : unreadMsgCount > 0 ? unreadMsgCount : conversations.length}
                </div>
                <div className="qmt-stat-label">
                  {unreadMsgCount > 0
                    ? 'Unread Messages'
                    : t('dashboard.summary.messages', 'Conversations')}
                </div>
              </div>
            </Link>
          </div>
        </section>

        {/* Current & Upcoming Trips (Stippl-inspired image-led cards) */}
        <section aria-label="Current and upcoming trips">
          <div className="qmt-sec-head">
            <div>
              <span className="qmt-sec-badge">
                {jobs.length > 0 ? 'NOW & UPCOMING' : 'YOUR JOURNEYS'}
              </span>
              <h2 className="qmt-sec-title">{t('dashboard.section.jobs', 'Active & Upcoming Trips')}</h2>
              <p className="qmt-sec-sub">Confirmed trips with verified local agencies.</p>
            </div>
            <Link to="/bookings" className="qmt-sec-link">
              View all bookings <FiArrowRight size={14} />
            </Link>
          </div>

          {error.jobs ? (
            <ErrorState message={error.jobs.message} onRetry={actions.fetchJobs} />
          ) : jobs.length === 0 ? (
            <div className="qmt-explorer-card">
              <EmptyState
                title={t('dashboard.empty.jobs', 'No active trips yet')}
                message="Accept an agency quotation to unlock your confirmed trip itinerary and timeline."
                action={
                  <Link to="/travel-requests" className="qmt-btn-outline-emerald">
                    Review Travel Requests
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="qmt-trip-rail">
              {jobs.slice(0, 3).map((job, idx) => {
                const title =
                  job.travelRequest?.route?.title ||
                  job.route?.title ||
                  job.destination ||
                  `Trip #${job.id}`;
                const agencyName = job.agency?.agencyName || 'Verified Agency';
                const img = resolveDestinationImage(title, idx);
                return (
                  <article key={job.id} className="qmt-trip-card">
                    <div className="qmt-trip-media">
                      <img src={img} alt={title} loading="lazy" />
                      <div className="qmt-media-pills">
                        <span className="qmt-pill is-emerald">#{job.id}</span>
                        <StatusBadge status={job.status} label={t(`status.${job.status}`, job.status)} />
                      </div>
                    </div>
                    <div className="qmt-trip-body">
                      <h3 className="qmt-trip-title">{title}</h3>
                      <div className="qmt-trip-meta">
                        <span>
                          <FiBriefcase size={13} /> {agencyName}
                        </span>
                        {job.startDate && (
                          <span>
                            <FiCalendar size={13} /> {job.startDate}
                          </span>
                        )}
                      </div>
                      <div className="qmt-trip-footer">
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--qmt-emerald)' }}>
                          Local agency assigned
                        </span>
                        <Link to={`/jobs/${job.id}`} className="qmt-btn-outline-emerald" style={{ minHeight: '34px', padding: '4px 12px' }}>
                          View Trip
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Travel Requests */}
        <section aria-label="Recent travel requests">
          <div className="qmt-sec-head">
            <div>
              <span className="qmt-sec-badge is-orange">QUOTATION MARKETPLACE</span>
              <h2 className="qmt-sec-title">{t('dashboard.section.requests', 'Recent Travel Requests')}</h2>
              <p className="qmt-sec-sub">Track progress and compare offers from local partners.</p>
            </div>
            <Link to="/travel-requests" className="qmt-sec-link">
              {t('dashboard.viewAll', 'View all')} <FiArrowRight size={14} />
            </Link>
          </div>

          {error.requests ? (
            <ErrorState message={error.requests.message} onRetry={actions.fetchRequests} />
          ) : requests.length === 0 ? (
            <div className="qmt-explorer-card">
              <EmptyState
                title={t('dashboard.empty.requests', 'No travel requests yet')}
                message="Start by describing your route, dates, and travel style to receive custom quotes."
                action={
                  <Link to="/plan-trip" className="qmt-btn-orange">
                    <FiCompass size={15} /> Create First Request
                  </Link>
                }
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {requests.slice(0, 3).map((req, idx) => {
                const displayName = req.route?.title || getTravelRequestDisplayName(req);
                const refId = formatRequestIdentifier(req.id);
                const qCount = req.Quotations?.length ?? req.quotesCount ?? req.quotationsCount ?? 0;
                const img = resolveDestinationImage(displayName, idx + 1);
                return (
                  <article key={req.id} className="qmt-req-card">
                    <div className="qmt-req-thumb">
                      <img src={img} alt={displayName} loading="lazy" />
                      <div className="qmt-media-pills">
                        <span className="qmt-pill">{refId}</span>
                      </div>
                    </div>
                    <div className="qmt-req-body">
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                        <div>
                          <h3 className="qmt-trip-title" style={{ fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiMapPin size={16} color="#147D33" /> {displayName}
                          </h3>
                          <div className="qmt-trip-meta" style={{ marginTop: '4px' }}>
                            <span>Request #{req.id}</span>
                            <span>
                              <FiFileText size={13} /> {qCount} quotation{qCount === 1 ? '' : 's'}
                            </span>
                            {(req.startDate || req.travelStartDate) && (
                              <span>
                                <FiCalendar size={13} /> {req.startDate || req.travelStartDate}
                              </span>
                            )}
                          </div>
                        </div>
                        <StatusBadge status={req.status} label={t(`status.${req.status}`, req.status)} />
                      </div>

                      <BookingProgressTimeline
                        mode="request"
                        status={req.status}
                        quotesCount={qCount}
                        compact
                      />

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {qCount > 0 && (
                          <Link
                            to={`/travel-requests/${req.id}/compare`}
                            className="qmt-btn-orange"
                            style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.84rem' }}
                          >
                            Compare Offers ({qCount})
                          </Link>
                        )}
                        <Link
                          to={`/travel-requests/${req.id}`}
                          className="qmt-btn-outline-emerald"
                          style={{ minHeight: '38px', padding: '6px 14px' }}
                        >
                          Open Workspace <FiArrowRight size={14} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Travel Inspiration Carousel (Ref 1 + Ref 3) */}
        <section aria-label="Travel inspiration">
          <div className="qmt-sec-head">
            <div>
              <span className="qmt-sec-badge">DISCOVER TURKEY</span>
              <h2 className="qmt-sec-title">Travel Inspiration</h2>
              <p className="qmt-sec-sub">Save your favourite regions and plan your next escape.</p>
            </div>
            <Link to="/destinations" className="qmt-sec-link">
              View all destinations <FiArrowRight size={14} />
            </Link>
          </div>

          <div className="qmt-inspo-rail">
            {INSPIRATION_DESTINATIONS.map((dest) => {
              const isSaved = savedIds.includes(dest.id);
              return (
                <Link
                  key={dest.id}
                  to={`/destinations/turkey/${dest.slug}`}
                  className="qmt-inspo-card"
                >
                  <img src={dest.image} alt={dest.name} loading="lazy" />
                  <button
                    type="button"
                    className={`qmt-inspo-save ${isSaved ? 'is-saved' : ''}`}
                    onClick={(e) => toggleWishlist(e, dest.id)}
                    aria-label={isSaved ? `Remove ${dest.name} from saved` : `Save ${dest.name}`}
                  >
                    <FiBookmark size={14} />
                  </button>
                  <div className="qmt-inspo-info">
                    <div
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        letterSpacing: '0.09em',
                        textTransform: 'uppercase',
                        color: '#FFDFB8',
                      }}
                    >
                      {dest.region}
                    </div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: '2px' }}>
                      {dest.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'rgba(236,253,245,0.88)', marginTop: '2px' }}>
                      {dest.tagline}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent Messages */}
        <section aria-label="Recent messages">
          <div className="qmt-sec-head">
            <div>
              <h2 className="qmt-sec-title">{t('dashboard.section.messages', 'Recent Messages')}</h2>
              <p className="qmt-sec-sub">Direct protected conversations with verified agencies.</p>
            </div>
            <Link to="/messages" className="qmt-sec-link">
              Open Inbox <FiArrowRight size={14} />
            </Link>
          </div>

          {error.conversations ? (
            <ErrorState message={error.conversations.message} onRetry={actions.fetchConversations} />
          ) : conversations.length === 0 ? (
            <div className="qmt-explorer-card">
              <EmptyState
                title={t('dashboard.empty.messages', 'No conversations yet')}
                message="Once agencies respond to your travel request, you can chat directly here."
              />
            </div>
          ) : (
            <div className="qmt-trip-rail">
              {conversations.slice(0, 3).map((conv) => {
                const name = conv.agency?.agencyName || `Conversation #${conv.id}`;
                const initial = (name[0] || 'A').toUpperCase();
                const unread = Number(conv.unreadCount || 0);
                return (
                  <article key={conv.id} className="qmt-explorer-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          background: 'var(--qmt-emerald)',
                          color: '#fff',
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {initial}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 800, color: 'var(--qmt-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {name}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--qmt-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {conv.lastMessage?.body || 'No messages yet'}
                        </div>
                      </div>
                      {unread > 0 && (
                        <span className="qmt-pill is-orange">{unread} new</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--qmt-muted)' }}>
                        {conv.lastMessage?.createdAt
                          ? new Date(conv.lastMessage.createdAt).toLocaleDateString()
                          : ''}
                      </span>
                      <Link
                        to={`/messages/${conv.id}`}
                        className="qmt-btn-outline-emerald"
                        style={{ minHeight: '34px', padding: '4px 12px' }}
                      >
                        Open Chat
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </MotionPage>
  );
}
