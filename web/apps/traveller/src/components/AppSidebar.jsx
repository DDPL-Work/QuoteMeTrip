import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  FiGrid,
  FiCompass,
  FiInbox,
  FiLayers,
  FiMessageSquare,
  FiBriefcase,
  FiUser,
  FiGlobe,
  FiCheckCircle,
  FiChevronLeft,
  FiChevronRight,
  FiCalendar,
  FiX,
} from 'react-icons/fi';
import { useAuth } from '../features/auth/auth-context.js';
import { getMediaUrl } from '../lib/api.js';

function getNavSections(badges = {}) {
  return [
    {
      heading: 'WORKSPACE',
      items: [
        { label: 'Dashboard', to: '/app', exact: true, icon: FiGrid },
        { label: 'Plan My Trip', to: '/plan-trip', icon: FiCompass },
      ],
    },
    {
      heading: 'MY TRIPS',
      items: [
        { label: 'Travel Requests', to: '/travel-requests', badge: badges.requests, icon: FiInbox },
        { label: 'Quotations', to: '/travel-requests?status=quoted', icon: FiLayers, matchPaths: ['/quotations', '/quote-requests'] },
        { label: 'Bookings', to: '/bookings', badge: badges.bookings, icon: FiCalendar },
        { label: 'Messages', to: '/messages', badge: badges.messages, icon: FiMessageSquare },
        { label: 'Jobs', to: '/jobs', badge: badges.jobs, icon: FiBriefcase },
      ],
    },
    {
      heading: 'ACCOUNT',
      items: [
        { label: 'Profile', to: '/profile', icon: FiUser },
        { label: 'Public Portal', to: '/', icon: FiGlobe, exact: true },
      ],
    },
  ];
}

function isNavItemActive(item, pathname, search = '') {
  if (item.label === 'Quotations') {
    return (
      pathname.includes('/quotations') ||
      pathname.includes('/quote-requests') ||
      (pathname === '/travel-requests' && search.includes('status=quoted'))
    );
  }
  if (item.label === 'Travel Requests') {
    return pathname.startsWith('/travel-requests') && !search.includes('status=quoted');
  }
  if (item.matchPaths && item.matchPaths.some((p) => pathname.includes(p))) {
    return true;
  }
  if (item.exact) {
    return pathname === item.to || (item.to === '/app' && pathname === '/dashboard');
  }
  return pathname.startsWith(item.to.split('?')[0]);
}

export function AppSidebar({ badges = {}, mobileOpen = false, onCloseMobile }) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('qmt_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Lock body scroll while mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('qmt_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  let user = null;
  try {
    const auth = useAuth();
    user = auth?.user;
  } catch {
    // fallback if rendered outside provider
  }

  const navSections = getNavSections(badges);
  const displayName = user?.firstName
    ? `${user.firstName} ${user.lastName || ''}`.trim()
    : user?.name || user?.email?.split('@')[0] || 'Traveller';
  const rawAvatar =
    user?.profile?.profilePicture ||
    user?.profile?.avatarUrl ||
    user?.profilePicture ||
    user?.avatarUrl ||
    null;
  const avatarUrl = getMediaUrl(rawAvatar);
  const initials = (displayName[0] || 'T').toUpperCase();

  const renderNavItems = (isCollapsedMode, onItemClick) =>
    navSections.map((sec) => (
      <div key={sec.heading}>
        {!isCollapsedMode && <div className="qmt-nav-group-label">{sec.heading}</div>}
        {sec.items.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item, location.pathname, location.search);
          return (
            <Link
              key={item.label}
              to={item.to}
              className={`qmt-nav-item ${active ? 'is-active' : ''}`}
              title={isCollapsedMode ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              onClick={onItemClick}
            >
              <span className="qmt-nav-icon-wrap">{Icon && <Icon size={18} />}</span>
              {!isCollapsedMode && <span style={{ flex: 1 }}>{item.label}</span>}
              {item.badge && item.badge > 0 ? (
                <span className="qmt-nav-badge">{item.badge}</span>
              ) : null}
            </Link>
          );
        })}
      </div>
    ));

  const renderProfileCard = (isCollapsedMode, onClick) => (
    <Link
      to="/profile"
      className="qmt-sidebar-profile"
      title={isCollapsedMode ? displayName : undefined}
      onClick={onClick}
    >
      <div className="qmt-sidebar-avatar">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          initials
        )}
      </div>
      {!isCollapsedMode && (
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: '0.84rem',
              fontWeight: 800,
              color: '#173526',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              fontSize: '0.7rem',
              color: '#147D43',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontWeight: 700,
              marginTop: '1px',
            }}
          >
            <FiCheckCircle size={11} /> Verified Traveller
          </div>
        </div>
      )}
    </Link>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`qmt-sidebar ${collapsed ? 'is-collapsed' : ''}`}
        aria-label="Portal Navigation"
      >
        <div className="qmt-sidebar-top">
          {!collapsed && <span className="qmt-sidebar-heading">Navigation</span>}
          <button
            type="button"
            className="qmt-sidebar-collapse-btn"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <FiChevronRight size={15} /> : <FiChevronLeft size={15} />}
          </button>
        </div>

        <nav className="qmt-sidebar-scroll">{renderNavItems(collapsed)}</nav>

        {renderProfileCard(collapsed)}
      </aside>

      {/* Mobile Slide-In Navigation Drawer */}
      {mobileOpen && (
        <div
          className="qmt-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          onClick={onCloseMobile}
        >
          <div className="qmt-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="qmt-drawer-head">
              <img
                src="/images/tfh_logo_dark.png"
                alt="QuoteMeTrip"
                style={{ height: '30px', width: 'auto', objectFit: 'contain' }}
              />
              <button
                type="button"
                className="qmt-drawer-close"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
              >
                <FiX size={20} />
              </button>
            </div>

            <nav className="qmt-sidebar-scroll">{renderNavItems(false, onCloseMobile)}</nav>

            {renderProfileCard(false, onCloseMobile)}
          </div>
        </div>
      )}
    </>
  );
}
