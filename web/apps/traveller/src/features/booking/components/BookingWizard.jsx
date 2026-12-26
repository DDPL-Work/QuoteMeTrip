import React, { useState } from 'react';
import { FiArrowLeft, FiArrowRight, FiCheck, FiAlertCircle } from 'react-icons/fi';

/**
 * Connected Horizontal Step Wizard matching Reference #4 visual structure
 * in QuoteMeTrip's emerald green (#0C4E28), warm orange (#FC7C00), and cream (#FFFBF3) palette.
 */
export function BookingWizard({
  steps = [],
  initialStep = 0,
  accentColor = '#0C4E28',
  onStepChange = null,
}) {
  const [activeIndex, setActiveIndex] = useState(
    Math.min(Math.max(0, initialStep), Math.max(0, steps.length - 1)),
  );
  const [maxVisited, setMaxVisited] = useState(activeIndex);
  const [stepError, setStepError] = useState(null);

  if (!steps.length) return null;

  const safeIndex = Math.min(activeIndex, steps.length - 1);
  const currentStep = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const progressPercent = Math.round(((safeIndex + 1) / steps.length) * 100);

  const goToStep = (targetIdx) => {
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    setStepError(null);
    setActiveIndex(targetIdx);
    setMaxVisited((prev) => Math.max(prev, targetIdx));
    onStepChange?.(targetIdx, steps[targetIdx]);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNext = () => {
    if (typeof currentStep.validate === 'function') {
      const result = currentStep.validate();
      if (result) {
        setStepError(Array.isArray(result) ? result.join(' ') : String(result));
        return;
      }
    }
    goToStep(safeIndex + 1);
  };

  const handlePrevious = () => goToStep(safeIndex - 1);

  return (
    <div className="qmt-booking-wizard">
      {/* Connected Reference #4 Style Stepper */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '18px',
          border: '1px solid #E2DCD1',
          padding: '1rem 1.25rem 1.1rem',
          marginBottom: '1.25rem',
          boxShadow: '0 6px 20px -10px rgba(12, 78, 40, 0.08)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            marginBottom: '0.85rem',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: '0.8rem',
              fontWeight: 800,
              color: '#0C4E28',
              letterSpacing: '0.02em',
            }}
          >
            Step {safeIndex + 1} of {steps.length}: {currentStep.title}
          </span>
          <span
            style={{
              fontSize: '0.74rem',
              color: '#D96A00',
              fontWeight: 700,
              background: '#FFF4E8',
              padding: '2px 9px',
              borderRadius: '999px',
            }}
          >
            {progressPercent}% complete
          </span>
        </div>

        {/* Progress track */}
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Form progress: step ${safeIndex + 1} of ${steps.length}`}
          style={{
            width: '100%',
            height: '5px',
            backgroundColor: '#EFECE5',
            borderRadius: '999px',
            overflow: 'hidden',
            marginBottom: '0.95rem',
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #0C4E28 0%, #147D33 70%, #FC7C00 100%)',
              borderRadius: '999px',
              transition: 'width 0.3s ease',
            }}
          />
        </div>

        {/* Connected numbered step nodes (scrolls smoothly on narrow mobile) */}
        <nav
          aria-label="Booking form steps"
          style={{
            display: 'flex',
            alignItems: 'center',
            overflowX: 'auto',
            scrollbarWidth: 'none',
            gap: '0.35rem',
            paddingBottom: '2px',
          }}
        >
          {steps.map((step, idx) => {
            const isActive = idx === safeIndex;
            const isCompleted = idx < safeIndex || (idx <= maxVisited && idx !== safeIndex);
            const canClick = idx <= maxVisited || idx === safeIndex + 1;

            return (
              <React.Fragment key={step.id || step.title}>
                <button
                  type="button"
                  aria-current={isActive ? 'step' : undefined}
                  disabled={!canClick}
                  onClick={() => {
                    if (idx > safeIndex && typeof currentStep.validate === 'function') {
                      const result = currentStep.validate();
                      if (result) {
                        setStepError(Array.isArray(result) ? result.join(' ') : String(result));
                        return;
                      }
                    }
                    goToStep(idx);
                  }}
                  style={{
                    flex: '0 0 auto',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.42rem 0.72rem',
                    borderRadius: '999px',
                    border: '1.5px solid',
                    borderColor: isActive
                      ? accentColor
                      : isCompleted
                        ? '#86EFAC'
                        : '#E2DCD1',
                    backgroundColor: isActive
                      ? '#0C4E28'
                      : isCompleted
                        ? '#E5F2EA'
                        : '#FBF9F5',
                    color: isActive
                      ? '#FFFFFF'
                      : isCompleted
                        ? '#0C4E28'
                        : '#64748B',
                    fontSize: '0.78rem',
                    fontWeight: isActive ? 700 : 600,
                    cursor: canClick ? 'pointer' : 'not-allowed',
                    opacity: canClick ? 1 : 0.65,
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      backgroundColor: isActive
                        ? '#FC7C00'
                        : isCompleted
                          ? '#147D33'
                          : '#CBD5E1',
                      color: '#FFFFFF',
                    }}
                  >
                    {isCompleted && !isActive ? <FiCheck size={11} strokeWidth={3} /> : idx + 1}
                  </span>
                  <span>{step.shortTitle || step.title}</span>
                </button>
                {idx < steps.length - 1 && (
                  <span
                    aria-hidden="true"
                    style={{
                      flex: '1 0 12px',
                      minWidth: '12px',
                      maxWidth: '32px',
                      height: '2px',
                      borderRadius: '999px',
                      backgroundColor: idx < safeIndex ? '#147D33' : '#E2DCD1',
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      {/* Inline Validation Error */}
      {stepError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FCA5A5',
            color: '#991B1B',
            fontSize: '0.88rem',
            fontWeight: 600,
            marginBottom: '1rem',
          }}
        >
          <FiAlertCircle size={17} aria-hidden="true" />
          <span>{stepError}</span>
        </div>
      )}

      {/* Active Step Panel */}
      <div className="qmt-booking-wizard-panel">{currentStep.content}</div>

      {/* Footer Navigation Controls */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginTop: '1.25rem',
          paddingTop: '1rem',
          borderTop: '1px solid #E2DCD1',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          onClick={handlePrevious}
          disabled={isFirst}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.72rem 1.2rem',
            borderRadius: '10px',
            border: '1.5px solid #D5CEC0',
            backgroundColor: isFirst ? '#F7F3EA' : '#FFFFFF',
            color: isFirst ? '#94A3B8' : '#13291C',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: isFirst ? 'not-allowed' : 'pointer',
            minHeight: '44px',
          }}
        >
          <FiArrowLeft size={16} aria-hidden="true" />
          <span>Previous</span>
        </button>

        {!isLast ? (
          <button
            type="button"
            onClick={handleNext}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.74rem 1.5rem',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #093D20 0%, #147D33 100%)',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
              minHeight: '44px',
              boxShadow: '0 6px 16px -6px rgba(12, 78, 40, 0.45)',
            }}
          >
            <span>Next: {steps[safeIndex + 1]?.shortTitle || steps[safeIndex + 1]?.title}</span>
            <FiArrowRight size={16} aria-hidden="true" />
          </button>
        ) : (
          <span style={{ fontSize: '0.84rem', color: '#4E5754', fontWeight: 500 }}>
            Confirm your summary above and click submit when ready.
          </span>
        )}
      </div>
    </div>
  );
}

export default BookingWizard;
