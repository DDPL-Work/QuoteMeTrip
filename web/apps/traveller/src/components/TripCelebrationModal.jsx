import { useEffect } from 'react';
import { FiStar, FiX } from 'react-icons/fi';
import './TripCelebrationModal.css';

const CONFETTI_PIECES = [
  { left: '8%', bg: '#FC7C00', delay: '0s' },
  { left: '18%', bg: '#0C4E28', delay: '0.08s' },
  { left: '29%', bg: '#FFB366', delay: '0.14s' },
  { left: '41%', bg: '#147D43', delay: '0.04s' },
  { left: '53%', bg: '#FC7C00', delay: '0.18s' },
  { left: '64%', bg: '#0C4E28', delay: '0.1s' },
  { left: '75%', bg: '#FDE68A', delay: '0.06s' },
  { left: '86%', bg: '#147D43', delay: '0.16s' },
  { left: '92%', bg: '#FC7C00', delay: '0.12s' },
];

/**
 * Premium Trip Completion Celebration popup shown ONCE after a traveller
 * successfully submits a rating strictly greater than 4 stars for a completed booking.
 */
export function TripCelebrationModal({
  isOpen,
  onClose,
  destination = 'Türkiye',
  agencyName = 'Verified Local Partner',
  rating = 5,
  autoCloseMs = 2200,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = window.setTimeout(() => {
      onClose?.();
    }, autoCloseMs);

    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose, autoCloseMs]);

  if (!isOpen || Number(rating) <= 4) return null;

  return (
    <div
      className="qmt-celebrate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Trip completion celebration"
      onClick={onClose}
    >
      <div className="qmt-celebrate-card" onClick={(e) => e.stopPropagation()}>
        <div className="qmt-confetti-layer" aria-hidden="true">
          {CONFETTI_PIECES.map((piece, idx) => (
            <span
              key={idx}
              className="qmt-confetti-piece"
              style={{
                left: piece.left,
                backgroundColor: piece.bg,
                animationDelay: piece.delay,
              }}
            />
          ))}
        </div>

        <button
          type="button"
          className="qmt-celebrate-close"
          onClick={onClose}
          aria-label="Close celebration"
        >
          <FiX size={18} />
        </button>

        <div className="qmt-celebrate-badge" aria-hidden="true">
          🎉
        </div>

        <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#E06D00', marginBottom: '4px' }}>
          Congratulations!
        </div>

        <h2 style={{ margin: 0, fontSize: 'clamp(1.3rem, 4vw, 1.65rem)', fontWeight: 900, color: '#0C4E28', lineHeight: 1.15 }}>
          Amazing Journey Completed!
        </h2>

        <p style={{ margin: '0.55rem 0 0', fontSize: '0.9rem', color: '#475569', lineHeight: 1.45 }}>
          Thank you for travelling with QuoteMeTrip. Your excellent rating helps other travellers discover trusted travel partners.
        </p>

        <div className="qmt-celebrate-stars" aria-label={`Rated ${rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((star) => (
            <FiStar
              key={star}
              size={28}
              className="qmt-celebrate-star"
              style={{ animationDelay: `${0.08 * star}s` }}
            />
          ))}
        </div>

        <div className="qmt-celebrate-meta">
          <div><strong>Destination:</strong> {destination}</div>
          <div><strong>Agency:</strong> {agencyName}</div>
          <div style={{ color: '#0C4E28', fontWeight: 800 }}>Rating: {rating} / 5</div>
        </div>
      </div>
    </div>
  );
}

export default TripCelebrationModal;
