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

  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '16px',
        border: '1px solid #CBD5E1',
        padding: '1.75rem',
        marginBottom: '2rem',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <h2
          style={{
            fontSize: '1.25rem',
            fontWeight: 800,
            color: '#0F172A',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            margin: 0,
          }}
        >
          <FiCheckCircle color="#16A34A" size={22} />
          Review & Submit Your Multi-Agency Quote Request
        </h2>
        {draftMeta?.referenceNo && (
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              backgroundColor: '#F1F5F9',
              color: '#334155',
              padding: '4px 10px',
              borderRadius: '999px',
            }}
          >
            Draft: {draftMeta.referenceNo}
          </span>
        )}
      </div>

      <p style={{ color: '#64748B', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
        Review your master trip request summary before sending. All selected services are grouped
        into one centralized request so verified local operators can prepare tailored offers.
      </p>

      {/* Summary Cards Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Services Summary */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            borderRadius: '12px',
            padding: '1rem',
            border: '1px solid #E2E8F0',
          }}
        >
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#64748B',
              textTransform: 'uppercase',
              marginBottom: '0.5rem',
            }}
          >
            Requested Services ({activeServices.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {activeServices.map((code) => {
              const Icon = SERVICE_ICONS[code] || FiCheckCircle;
              return (
                <div
                  key={code}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    color: '#0F172A',
                  }}
                >
                  <Icon size={15} color="#0C4E28" />
                  <span>{SERVICE_DISPLAY_NAMES[code] || code}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Schedule & Destinations */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            borderRadius: '12px',
            padding: '1rem',
            border: '1px solid #E2E8F0',
          }}
        >
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#64748B',
              textTransform: 'uppercase',
              marginBottom: '0.5rem',
            }}
          >
            Travel Schedule & Route
          </div>
          <div style={{ fontSize: '0.86rem', color: '#334155', lineHeight: 1.5 }}>
            <div>
              <FiCalendar size={13} style={{ marginRight: '5px', verticalAlign: 'middle' }} />
              <strong>Dates:</strong> {common.overallStartDate || 'Dates to be decided'}{' '}
              {common.overallEndDate ? `– ${common.overallEndDate}` : ''} ({common.totalDays} Days)
            </div>
            <div>
              <FiMapPin size={13} style={{ marginRight: '5px', verticalAlign: 'middle' }} />
              <strong>Destinations:</strong>{' '}
              {(common.destinations || []).map((d) => d.cityName || d.city).join(', ')}
            </div>
            <div>
              <FiUsers size={13} style={{ marginRight: '5px', verticalAlign: 'middle' }} />
              <strong>Party:</strong> {common.adultsCount} Adults
              {common.childrenCount > 0 ? `, ${common.childrenCount} Children` : ''}
            </div>
          </div>
        </div>

        {/* Lead Contact */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            borderRadius: '12px',
            padding: '1rem',
            border: '1px solid #E2E8F0',
          }}
        >
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#64748B',
              textTransform: 'uppercase',
              marginBottom: '0.5rem',
            }}
          >
            Contact & Deliver To
          </div>
          <div style={{ fontSize: '0.86rem', color: '#334155', lineHeight: 1.5 }}>
            <div>
              <strong>Name:</strong> {common.contactName || 'Not entered yet'}
            </div>
            <div>
              <strong>Email:</strong> {common.contactEmail || 'Not entered yet'}
            </div>
            {common.contactPhone && (
              <div>
                <strong>Phone:</strong> {common.contactPhone}
              </div>
            )}
            {common.estimatedBudget && (
              <div>
                <strong>Budget:</strong> ~{common.estimatedBudget} {common.preferredCurrency}
              </div>
            )}
          </div>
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
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        <div style={{ fontSize: '0.82rem', color: '#64748B' }}>
          🗺️ Continue to <strong>Plan My Trip</strong> to map routes &amp; day-by-day plans, or submit directly.
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleContinueToPlanTrip}
            disabled={isSubmitting || isSavingDraft}
            style={{
              backgroundColor: isSubmitting || isSavingDraft ? '#94A3B8' : '#E06D00',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '12px',
              padding: '0.85rem 1.75rem',
              fontSize: '1rem',
              fontWeight: 700,
              cursor: isSubmitting || isSavingDraft ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow:
                isSubmitting || isSavingDraft ? 'none' : '0 4px 14px rgba(224, 109, 0, 0.35)',
              transition: 'background-color 0.15s ease, transform 0.1s ease',
            }}
          >
            <span>Continue to Plan My Trip</span>
            <FiArrowRight size={18} />
          </button>

          {!singleServiceCode && (
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSavingDraft || isSubmitting}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#0F172A',
                border: '1.5px solid #CBD5E1',
                borderRadius: '12px',
                padding: '0.8rem 1.35rem',
                fontSize: '0.92rem',
                fontWeight: 700,
                cursor: isSavingDraft || isSubmitting ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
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

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || isSavingDraft}
            style={{
              backgroundColor: '#FFFFFF',
              color: isSubmitting || isSavingDraft ? '#94A3B8' : '#0C4E28',
              border: '1.5px solid #0C4E28',
              borderRadius: '12px',
              padding: '0.8rem 1.35rem',
              fontSize: '0.92rem',
              fontWeight: 700,
              cursor: isSubmitting || isSavingDraft ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              transition: 'background-color 0.15s ease, transform 0.1s ease',
            }}
          >
            {isSubmitting ? (
              <>
                <FiLoader size={18} className="animate-spin" />
                <span>Submitting Your Quote Request...</span>
              </>
            ) : (
              <>
                <FiSend size={18} />
                <span>Submit Quote Request</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default BookingReviewSection;
