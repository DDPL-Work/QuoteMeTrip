import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FiGlobe, FiMenu } from 'react-icons/fi';
import { LanguageSwitcher } from '@troublefree/ui';
import { NotificationButton } from './NotificationButton.jsx';
import { NotificationPanel } from './NotificationPanel.jsx';
import { UserMenu } from './UserMenu.jsx';

const ROUTE_TITLES = [
  { match: '/plan-trip', title: 'Plan My Trip' },
  { match: '/travel-requests', title: 'Travel Requests' },
  { match: '/bookings', title: 'My Bookings' },
  { match: '/quotations', title: 'Quotations' },
  { match: '/messages', title: 'Messages' },
  { match: '/jobs', title: 'Active Trips' },
  { match: '/profile', title: 'Profile' },
  { match: '/app', title: 'Dashboard' },
  { match: '/dashboard', title: 'Dashboard' },
];

export function AppHeader({
  notificationCount = 0,
  onNotificationClick,
  onNotificationCountChange,
  onOpenMobileMenu,
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const location = useLocation();

  const currentPage =
    ROUTE_TITLES.find((r) => location.pathname.includes(r.match))?.title || 'Traveller Portal';

  const handleToggle = () => {
    if (onNotificationClick) {
      onNotificationClick();
    }
    setPanelOpen((prev) => !prev);
  };

  return (
    <header className="qmt-app-header" role="banner">
      <div className="qmt-app-header-left">
        {onOpenMobileMenu && (
          <button
            type="button"
            className="qmt-hamburger-btn"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
          >
            <FiMenu size={20} />
          </button>
        )}

        <Link
          to="/app"
          aria-label="QuoteMeTrip Home"
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', flexShrink: 0 }}
        >
          <img
            src="/images/tfh_logo.png"
            alt="QuoteMeTrip"
            style={{ height: 'clamp(28px, 3.6vw, 35px)', width: 'auto', objectFit: 'contain' }}
          />
          <span
            style={{
              position: 'absolute',
              width: '1px',
              height: '1px',
              overflow: 'hidden',
              clip: 'rect(0,0,0,0)',
            }}
          >
            QuoteMeTrip
          </span>
        </Link>

        <span className="qmt-header-divider" aria-hidden="true" />

        <div className="qmt-header-context">
          <span className="qmt-header-eyebrow">Traveller Concierge</span>
          <span className="qmt-header-page-title">{currentPage}</span>
        </div>
      </div>

      <div className="qmt-app-header-right">
        <Link to="/" className="qmt-header-portal-pill" title="Go to Public Portal">
          <FiGlobe size={14} />
          <span className="qmt-header-portal-label">Public Portal</span>
        </Link>

        <div style={{ position: 'relative' }}>
          <NotificationButton count={notificationCount} onClick={handleToggle} />
          <NotificationPanel
            isOpen={panelOpen}
            onClose={() => setPanelOpen(false)}
            onUnreadCountChange={onNotificationCountChange}
          />
        </div>

        <LanguageSwitcher />
        <UserMenu />
      </div>
    </header>
  );
}
