import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiCheckCircle,
  FiSend,
  FiLoader,
  FiAlertCircle,
  FiCalendar,
  FiUsers,
  FiMapPin,
  FiSave,
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiGlobe,
  FiNavigation,
  FiArrowRight,
} from 'react-icons/fi';
import { quoteRequestApi } from '../../../lib/api.js';
import { useAuth } from '../../auth/auth-context.js';
import { useBookingRequest } from '../BookingRequestContext.jsx';
import {
  buildQuoteRequestPayload,
  validateMultiServiceForSubmit,
  SERVICE_DISPLAY_NAMES,
} from '../quoteRequestHelpers.js';

export function BookingReviewSection({ singleServiceCode = null }) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const {
    common,
    selectedServices,
    serviceData,
    draftMeta,
    syncDraftMetaFromServer,
    resetDraft,
  } = useBookingRequest();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [draftNotice, setDraftNotice] = useState(null);

  const idempotencyKeyRef = useRef(
    `qmt-sub-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
  );
  const draftIdempotencyKeyRef = useRef(
    `qmt-dft-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
  );

  const activeServices = singleServiceCode ? [singleServiceCode] : selectedServices;
  const canUseServerDraft = Boolean(isAuthenticated && user?.role === 'traveller');

  const handleSaveDraft = async () => {
    if (isSavingDraft || isSubmitting) return;
    setErrorMsg(null);
    setDraftNotice(null);

    if (!canUseServerDraft) {
      setErrorMsg('Please sign in as a traveller to save and resume drafts on your account.');
      return;
    }

    setIsSavingDraft(true);
    try {
      let saved;
      if (draftMeta?.id) {
        const patchPayload = buildQuoteRequestPayload({
          common,
          selectedServices,
          serviceData,
          draftMeta,
          singleServiceCode,
          isDraft: true,
          isPatch: true,
        });
        saved = await quoteRequestApi.updateDraft(draftMeta.id, patchPayload);
      } else {
        const createPayload = buildQuoteRequestPayload({
          common,
          selectedServices,
          serviceData,
          draftMeta,
          singleServiceCode,
          isDraft: true,
          isPatch: false,
          idempotencyKey: draftIdempotencyKeyRef.current,
        });
        saved = await quoteRequestApi.createDraft(createPayload, draftIdempotencyKeyRef.current);
      }

      const qr = saved?.data || saved;
      syncDraftMetaFromServer(qr);
      setDraftNotice(
        `Draft saved (${qr?.referenceNo || 'saved'}). You can resume it anytime from Travel Requests.`,
      );
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Failed to save draft. Your form inputs have been preserved.',
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleContinueToPlanTrip = () => {
    setErrorMsg(null);
    const country = common.destinationCountry || common.destinations?.[0]?.country || 'Türkiye';
    const totalTravellers =
      (Number(common.adultsCount) || 1) + (Number(common.childrenCount) || 0);
    const activeService =
      singleServiceCode || (selectedServices?.length === 1 ? selectedServices[0] : 'full_package');
    const scopeMap = {
      blue_cruise: 'blue_cruise',
      full_package: 'full_package',
      hotel_only: 'hotel_only',
      vehicle_driver: 'vehicle_driver',
      guide_activities: 'guide_activities',
      airport_transfer: 'vehicle_driver',
    };

    const params = new URLSearchParams();
    if (country) params.set('country', country);
    if (common.overallStartDate) params.set('startDate', common.overallStartDate);
    if (common.totalDays) params.set('days', String(common.totalDays));
    if (totalTravellers) params.set('travellers', String(totalTravellers));
    params.set('scope', scopeMap[activeService] || 'full_package');

    const targetPath = `/plan-trip?${params.toString()}`;
    if (!isAuthenticated && !user) {
      navigate(`/login?redirect=${encodeURIComponent(targetPath)}`);
      return;
    }
    navigate(targetPath);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || isSavingDraft) return;
    setErrorMsg(null);
    setDraftNotice(null);

    if (singleServiceCode) {
      if (!common.contactName.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!common.contactEmail.trim() || !/\S+@\S+\.\S+/.test(common.contactEmail)) {
        setErrorMsg('Please provide a valid email address so agencies can send you quotes.');
        return;
      }
      const resolvedStartDate =
        common.overallStartDate ||
        serviceData.hotel_only?.checkInDate ||
        serviceData.blue_cruise?.startDate ||
        serviceData.full_package?.startDate ||
        serviceData.vehicle_driver?.serviceDate ||
        serviceData.guide_activities?.serviceDate ||
        serviceData.airport_transfer?.transferDate;

      if (!resolvedStartDate) {
        setErrorMsg('Please specify an arrival or start date for your travel.');
        return;
      }
    } else {
      const validation = validateMultiServiceForSubmit({
        common,
        selectedServices,
        serviceData,
      });
      if (!validation.isValid) {
        const serviceMessages = Object.entries(validation.serviceErrors).map(
          ([code, errs]) => `${SERVICE_DISPLAY_NAMES[code] || code}: ${errs.join(' ')}`,
        );
        setErrorMsg([...validation.globalErrors, ...serviceMessages].join(' '));
        return;
      }
    }

    setIsSubmitting(true);

    try {
      let response;
      if (!singleServiceCode && draftMeta?.id) {
        const patchPayload = buildQuoteRequestPayload({
          common,
          selectedServices,
          serviceData,
          draftMeta,
          singleServiceCode: null,
          isDraft: false,
          isPatch: true,
        });
        await quoteRequestApi.updateDraft(draftMeta.id, patchPayload);
        response = await quoteRequestApi.submitDraft(draftMeta.id, idempotencyKeyRef.current);
      } else {
        const payload = buildQuoteRequestPayload({
          common,
          selectedServices,
          serviceData,
          draftMeta,
          singleServiceCode,
          isDraft: false,
          isPatch: false,
          idempotencyKey: idempotencyKeyRef.current,
        });
        response = await quoteRequestApi.create(payload);
      }

      const refNo = response?.data?.referenceNo || response?.referenceNo;
      if (refNo) {
        resetDraft();
        navigate(`/book/success/${refNo}`);
      } else {
        throw new Error('Could not retrieve quotation reference number.');
      }
    } catch (err) {
      console.error('[BookingReviewSection] Submission error:', err);
      setErrorMsg(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Failed to submit quote request. Please review your information and try again.',
      );
      setIsSubmitting(false);
    }
  };

  const SERVICE_ICONS = {
    blue_cruise: FiCompass,
    full_package: FiBriefcase,
    hotel_only: FiHome,
    vehicle_driver: FiTruck,
    guide_activities: FiGlobe,
    airport_transfer: FiNavigation,
  };

  const destNames = (common.destinations || [])
    .map((d) => d.cityName || d.city)
    .filter(Boolean);

  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '20px',
        border: '1px solid #E2DCD1',
        overflow: 'hidden',
        marginBottom: '2rem',
        boxShadow: '0 14px 36px -14px rgba(12, 78, 40, 0.16)',
      }}
    >
      {/* Reference #4 Summary Header */}
      <div
        style={{
          background: 'linear-gradient(135deg, #093D20 0%, #0C4E28 60%, #147D33 100%)',
          padding: '1.35rem 1.65rem',
          color: '#FFFFFF',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#FFDFB8',
              marginBottom: '0.2rem',
            }}
          >
            Final Review &amp; Summary
          </div>
          <h2
            style={{
              fontSize: 'clamp(1.15rem, 2.2vw, 1.38rem)',
              fontWeight: 800,
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              margin: 0,
            }}
          >
            <FiCheckCircle color="#86EFAC" size={20} />
            Summary
          </h2>
        </div>

        {draftMeta?.referenceNo && (
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              backgroundColor: 'rgba(255, 255, 255, 0.16)',
              border: '1px solid rgba(255, 255, 255, 0.3)',
              color: '#FFFFFF',
              padding: '5px 12px',
              borderRadius: '999px',
            }}
          >
            Draft: {draftMeta.referenceNo}
          </span>
        )}
      </div>

      <div style={{ padding: '1.4rem 1.65rem 1.65rem' }}>
        {/* Connected Vertical Journey Timeline (Reference #4) */}
        <div
          style={{
            paddingBottom: '1.1rem',
            marginBottom: '1.1rem',
            borderBottom: '1px solid #EDE8DE',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.65rem',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.82rem',
                fontWeight: 800,
                color: '#0C4E28',
              }}
            >
              <FiCalendar size={15} /> Dates &amp; Route
            </span>
            {common.totalDays > 0 && (
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '2px 9px',
                  borderRadius: '999px',
                  background: '#FFF4E8',
                  color: '#D96A00',
                }}
              >
                {common.totalDays} Days
              </span>
            )}
          </div>

          <div className="qmt-summary-timeline">
            <div className="qmt-timeline-node">
              <span className="qmt-timeline-dot is-start" aria-hidden="true" />
              <div className="qmt-timeline-copy">
                <div className="qmt-timeline-date">
                  {common.overallStartDate || 'Start date flexible'}
                </div>
                <div className="qmt-timeline-place">
                  {destNames[0] || 'Starting destination'}
                </div>
              </div>
            </div>

            {destNames.length > 2 && (
              <div className="qmt-timeline-mid">
                <FiMapPin size={12} color="#D96A00" aria-hidden="true" />
                <span>{destNames.slice(1, -1).join(' → ')}</span>
              </div>
            )}

            <div className="qmt-timeline-node">
              <span className="qmt-timeline-dot is-end" aria-hidden="true" />
              <div className="qmt-timeline-copy">
                <div className="qmt-timeline-date">
                  {common.overallEndDate || 'End date flexible'}
                </div>
                <div className="qmt-timeline-place">
                  {destNames[destNames.length - 1] || 'Final destination'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Itemized Summary Rows (Reference #4 clean line items) */}
        <div
          style={{
            display: 'grid',
            gap: '0.9rem',
            paddingBottom: '1.1rem',
            marginBottom: '1.1rem',
            borderBottom: '1px solid #EDE8DE',
          }}
        >
          {/* Travellers row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', fontSize: '0.9rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#0C4E28' }}>
              <FiUsers size={15} /> Travellers
            </span>
            <span style={{ fontWeight: 700, color: '#13291C' }}>
              {common.adultsCount} Adult{Number(common.adultsCount) === 1 ? '' : 's'}
              {common.childrenCount > 0 ? `, ${common.childrenCount} Child${Number(common.childrenCount) === 1 ? '' : 'ren'}` : ''}
            </span>
          </div>

          {/* Requested Services list */}
          <div>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.45rem' }}>
              Requested Services ({activeServices.length})
            </div>
            <div style={{ display: 'grid', gap: '0.4rem' }}>
              {activeServices.map((code) => {
                const Icon = SERVICE_ICONS[code] || FiCheckCircle;
                return (
                  <div
                    key={code}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '10px',
                      backgroundColor: '#F5FAF7',
                      border: '1px solid #DCEBE2',
                      fontSize: '0.88rem',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#13291C' }}>
                      <Icon size={15} color="#0C4E28" />
                      {SERVICE_DISPLAY_NAMES[code] || code}
                    </span>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#147D33' }}>
                      Included
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lead Contact rows */}
          <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.86rem', color: '#334155' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <span style={{ color: '#64748B' }}>Lead Traveller</span>
              <strong style={{ color: '#13291C' }}>{common.contactName || 'Not entered yet'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <span style={{ color: '#64748B' }}>Quote Delivery Email</span>
              <strong style={{ color: '#13291C', wordBreak: 'break-all' }}>
                {common.contactEmail || 'Not entered yet'}
              </strong>
            </div>
            {common.contactPhone && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                <span style={{ color: '#64748B' }}>Phone / WhatsApp</span>
                <strong style={{ color: '#13291C' }}>{common.contactPhone}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Highlighted Reference #4 Total / Free Quote Box */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.95rem 1.15rem',
            borderRadius: '14px',
            backgroundColor: '#FFFBF3',
            border: '1.5px solid #FC7C00',
            marginBottom: '1.25rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0C4E28' }}>
              {common.estimatedBudget ? 'Approximate Target Budget' : 'Quote Request Fee'}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
              0% traveller fee · Free agency comparison
            </div>
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0C4E28' }}>
            {common.estimatedBudget
              ? `${common.preferredCurrency || 'EUR'} ${common.estimatedBudget}`
              : 'FREE'}
          </div>
        </div>

        {/* Draft Saved Notice */}
        {draftNotice && (
          <div
            role="status"
            style={{
              backgroundColor: '#F0FDF4',
              border: '1.5px solid #86EFAC',
              borderRadius: '12px',
              padding: '0.9rem 1rem',
              color: '#166534',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '1.25rem',
            }}
          >
            <FiCheckCircle size={18} style={{ flexShrink: 0 }} />
            <span>{draftNotice}</span>
          </div>
        )}

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            style={{
              backgroundColor: '#FEF2F2',
              border: '1.5px solid #F87171',
              borderRadius: '12px',
              padding: '1rem',
              color: '#991B1B',
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '1.25rem',
            }}
          >
            <FiAlertCircle size={20} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Submission & Draft Actions */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
          }}
        >
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || isSavingDraft}
            style={{
              width: '100%',
              background:
                isSubmitting || isSavingDraft
                  ? '#94A3B8'
                  : 'linear-gradient(135deg, #093D20 0%, #147D33 100%)',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '12px',
              padding: '0.92rem 1.5rem',
              fontSize: '1rem',
              fontWeight: 800,
              cursor: isSubmitting || isSavingDraft ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow:
                isSubmitting || isSavingDraft ? 'none' : '0 8px 20px -6px rgba(12, 78, 40, 0.45)',
            }}
          >
            {isSubmitting ? (
              <>
                <FiLoader size={18} className="animate-spin" />
                <span>Submitting Your Quote Request...</span>
              </>
            ) : (
              <>
                <FiSend size={17} />
                <span>Submit Quote Request</span>
              </>
            )}
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
            <button
              type="button"
              onClick={handleContinueToPlanTrip}
              disabled={isSubmitting || isSavingDraft}
              style={{
                flex: '1 1 200px',
                background:
                  isSubmitting || isSavingDraft
                    ? '#94A3B8'
                    : 'linear-gradient(135deg, #FF8F1F 0%, #E06D00 100%)',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                padding: '0.8rem 1.25rem',
                fontSize: '0.92rem',
                fontWeight: 700,
                cursor: isSubmitting || isSavingDraft ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow:
                  isSubmitting || isSavingDraft ? 'none' : '0 6px 16px -6px rgba(224, 109, 0, 0.4)',
              }}
            >
              <span>Continue to Plan My Trip</span>
              <FiArrowRight size={17} />
            </button>

            {!singleServiceCode && (
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSavingDraft || isSubmitting}
                style={{
                  flex: '0 1 auto',
                  backgroundColor: '#FFFFFF',
                  color: '#0C4E28',
                  border: '1.5px solid #0C4E28',
                  borderRadius: '12px',
                  padding: '0.8rem 1.25rem',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  cursor: isSavingDraft || isSubmitting ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                {isSavingDraft ? (
                  <>
                    <FiLoader size={16} className="animate-spin" />
                    <span>Saving Draft...</span>
                  </>
                ) : (
                  <>
                    <FiSave size={16} />
                    <span>{draftMeta?.id ? 'Update Draft' : 'Save Draft'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default BookingReviewSection;
