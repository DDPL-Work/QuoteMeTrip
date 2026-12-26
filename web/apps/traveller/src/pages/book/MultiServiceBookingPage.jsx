import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FiCheck,
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiGlobe,
  FiNavigation,
  FiLayers,
  FiAlertCircle,
  FiLoader,
} from 'react-icons/fi';
import { quoteRequestApi } from '../../lib/api.js';
import { validateMultiServiceForSubmit } from '../../features/booking/quoteRequestHelpers.js';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { BlueCruisePanel } from '../../features/booking/components/BlueCruisePanel.jsx';
import { FullTurkeyPanel } from '../../features/booking/components/FullTurkeyPanel.jsx';
import { HotelsPanel } from '../../features/booking/components/HotelsPanel.jsx';
import { VehicleDriverPanel } from '../../features/booking/components/VehicleDriverPanel.jsx';
import { GuideActivitiesPanel } from '../../features/booking/components/GuideActivitiesPanel.jsx';
import { AirportTransferPanel } from '../../features/booking/components/AirportTransferPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { BookingWizard } from '../../features/booking/components/BookingWizard.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function MultiServiceBookingPage() {
  const [searchParams] = useSearchParams();
  const draftParam = searchParams.get('draft');
  const {
    common,
    selectedServices,
    serviceData,
    toggleService,
    draftMeta,
    loadDraftFromServer,
  } = useBookingRequest();
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [draftLoadError, setDraftLoadError] = useState(null);
  const loadedDraftRef = useRef(null);

  useEffect(() => {
    if (!draftParam) return;
    if (draftMeta?.referenceNo === draftParam || loadedDraftRef.current === draftParam) return;

    loadedDraftRef.current = draftParam;
    let cancelled = false;
    setLoadingDraft(true);
    setDraftLoadError(null);
    quoteRequestApi
      .getByReferenceOrId(draftParam)
      .then((res) => {
        if (cancelled) return;
        const qr = res?.data || res;
        loadDraftFromServer(qr);
      })
      .catch((err) => {
        if (cancelled) return;
        loadedDraftRef.current = null;
        setDraftLoadError(
          err?.response?.data?.error?.message ||
            err?.message ||
            'Could not load the requested draft.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingDraft(false);
      });

    return () => {
      cancelled = true;
    };
  }, [draftParam, draftMeta?.referenceNo, loadDraftFromServer]);

  const validation = useMemo(
    () => validateMultiServiceForSubmit({ common, selectedServices, serviceData }),
    [common, selectedServices, serviceData],
  );

  const SERVICES = [
    {
      code: 'full_package',
      name: 'Full Turkey Package',
      desc: 'All-inclusive curated itinerary',
      icon: FiBriefcase,
      color: '#15803D',
      bg: '#F0FDF4',
    },
    {
      code: 'blue_cruise',
      name: 'Blue Cruise Charter',
      desc: 'Gulet & coastal maritime journey',
      icon: FiCompass,
      color: '#0284C7',
      bg: '#F0F9FF',
    },
    {
      code: 'hotel_only',
      name: 'Hotel Reservation',
      desc: 'Hand-picked boutique & cave stays',
      icon: FiHome,
      color: '#B45309',
      bg: '#FFFBEB',
    },
    {
      code: 'vehicle_driver',
      name: 'Vehicle + Chauffeur',
      desc: 'Private executive transport',
      icon: FiTruck,
      color: '#7C3AED',
      bg: '#F5F3FF',
    },
    {
      code: 'guide_activities',
      name: 'Guide & Activities',
      desc: 'Historian guides & hot air balloons',
      icon: FiGlobe,
      color: '#C2410C',
      bg: '#FFF7ED',
    },
    {
      code: 'airport_transfer',
      name: 'Airport Transfer',
      desc: 'Meet & greet flight arrivals',
      icon: FiNavigation,
      color: '#0D9488',
      bg: '#F0FDFA',
    },
  ];

  const wizardSteps = [
    {
      id: 'services',
      title: 'Select Services',
      shortTitle: 'Services',
      validate: () =>
        selectedServices.length === 0 ? 'Please select at least one travel service to continue.' : null,
      content: (
        <>
          {/* Service Selector Card */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              border: '1.5px solid #CBD5E1',
              padding: '1.5rem',
              marginBottom: '1.5rem',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '1.15rem',
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: '0.5rem',
              }}
            >
              <FiLayers color="#0C4E28" size={20} />
              <span>Select the Travel Services You Need</span>
            </div>
            <p style={{ color: '#64748B', fontSize: '0.88rem', marginBottom: '1.25rem' }}>
              Choose one or multiple services. You can combine custom hotel stays with private vehicle disposals,
              balloon tours, or a multi-day blue cruise into a single request.
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.85rem',
              }}
            >
              {SERVICES.map((svc) => {
                const isSelected = selectedServices.includes(svc.code);

                return (
                  <button
                    key={svc.code}
                    type="button"
                    onClick={() => toggleService(svc.code)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                      padding: '1rem',
                      borderRadius: '12px',
                      border: '2px solid',
                      borderColor: isSelected ? svc.color : '#E2E8F0',
                      backgroundColor: isSelected ? svc.bg : '#FFFFFF',
                      textAlign: 'left',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: isSelected ? '0 4px 12px rgba(0, 0, 0, 0.06)' : 'none',
                    }}
                  >
                    <div
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '6px',
                        border: isSelected ? `2px solid ${svc.color}` : '2px solid #CBD5E1',
                        backgroundColor: isSelected ? svc.color : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#FFFFFF',
                        marginTop: '2px',
                        flexShrink: 0,
                      }}
                    >
                      {isSelected && <FiCheck size={14} strokeWidth={3} />}
                    </div>

                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.94rem', color: isSelected ? svc.color : '#0F172A' }}>
                        {svc.name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '2px' }}>
                        {svc.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Master Request Progress & Quick Navigation Bar */}
          <div
            style={{
              backgroundColor: '#F8FAFC',
              borderRadius: '12px',
              border: '1px solid #E2E8F0',
              padding: '0.85rem 1.1rem',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0F172A' }}>
              One Master Request • {selectedServices.length} Service
              {selectedServices.length === 1 ? '' : 's'} Selected
              {draftMeta?.referenceNo ? ` • ${draftMeta.referenceNo}` : ''}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {SERVICES.filter((s) => selectedServices.includes(s.code)).map((s) => {
                const errs = validation.serviceErrors[s.code];
                return (
                  <span
                    key={s.code}
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      padding: '4px 10px',
                      borderRadius: '999px',
                      backgroundColor: errs ? '#FEF2F2' : '#DCFCE7',
                      color: errs ? '#B91C1C' : '#166534',
                      border: `1px solid ${errs ? '#FECACA' : '#BBF7D0'}`,
                    }}
                  >
                    {s.name} {errs ? '• Needs details' : '• Ready'}
                  </span>
                );
              })}
            </div>
          </div>
        </>
      ),
    },
    {
      id: 'overview',
      title: 'Trip Overview',
      shortTitle: 'Trip',
      content: <CommonDetailsSection showDestinations={true} />,
    },
    {
      id: 'preferences',
      title: 'Service Preferences',
      shortTitle: 'Preferences',
      content: (
        <>
          {selectedServices.includes('blue_cruise') && (
            <section id="service-section-blue_cruise">
              <BlueCruisePanel />
            </section>
          )}
          {selectedServices.includes('full_package') && (
            <section id="service-section-full_package">
              <FullTurkeyPanel />
            </section>
          )}
          {selectedServices.includes('hotel_only') && (
            <section id="service-section-hotel_only">
              {validation.serviceErrors.hotel_only && (
                <div style={{ color: '#B91C1C', fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  {validation.serviceErrors.hotel_only.join(' ')}
                </div>
              )}
              <HotelsPanel />
            </section>
          )}
          {selectedServices.includes('vehicle_driver') && (
            <section id="service-section-vehicle_driver">
              <VehicleDriverPanel />
            </section>
          )}
          {selectedServices.includes('guide_activities') && (
            <section id="service-section-guide_activities">
              <GuideActivitiesPanel />
            </section>
          )}
          {selectedServices.includes('airport_transfer') && (
            <section id="service-section-airport_transfer">
              {validation.serviceErrors.airport_transfer && (
                <div style={{ color: '#B91C1C', fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  {validation.serviceErrors.airport_transfer.join(' ')}
                </div>
              )}
              <AirportTransferPanel />
            </section>
          )}
        </>
      ),
    },
    {
      id: 'contact',
      title: 'Contact Details',
      shortTitle: 'Contact',
      content: <ContactSection />,
    },
    {
      id: 'review',
      title: 'Review & Submit',
      shortTitle: 'Review',
      content: <BookingReviewSection />,
    },
  ];

  return (
    <BookingPageLayout
      title="Multi-Service Quote Request 2.0"
      subtitle="Select multiple travel services for one unified journey. Common details are collected only once, generating competitive tailored proposals from verified local specialists."
      badgeText="Centralized Multi-Service 2.0"
      badgeColor="#13291C"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        {/* Draft Loading / Error Banner */}
        {loadingDraft && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '0.9rem 1.1rem',
              borderRadius: '12px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              color: '#1E40AF',
              marginBottom: '1rem',
              fontSize: '0.9rem',
            }}
          >
            <FiLoader size={18} className="animate-spin" />
            <span>Loading saved draft {draftParam}...</span>
          </div>
        )}
        {draftLoadError && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '0.9rem 1.1rem',
              borderRadius: '12px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FCA5A5',
              color: '#991B1B',
              marginBottom: '1rem',
              fontSize: '0.9rem',
            }}
          >
            <FiAlertCircle size={18} />
            <span>{draftLoadError}</span>
          </div>
        )}

        <BookingWizard steps={wizardSteps} accentColor="#0C4E28" />
      </form>
    </BookingPageLayout>
  );
}

export default MultiServiceBookingPage;
