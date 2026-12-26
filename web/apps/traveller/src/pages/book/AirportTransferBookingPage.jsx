import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { AirportTransferPanel } from '../../features/booking/components/AirportTransferPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { BookingWizard } from '../../features/booking/components/BookingWizard.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function AirportTransferBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['airport_transfer']);
  }, [setServices]);

  const steps = [
    {
      id: 'overview',
      title: 'Trip Overview',
      shortTitle: 'Trip',
      content: <CommonDetailsSection showDestinations={false} />,
    },
    {
      id: 'preferences',
      title: 'Airport Transfer Details',
      shortTitle: 'Transfer',
      content: <AirportTransferPanel />,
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
      content: <BookingReviewSection singleServiceCode="airport_transfer" />,
    },
  ];

  return (
    <BookingPageLayout
      title="Private Airport Transfer Quote Request"
      subtitle="Punctual meet & greet arrivals with live flight tracking, fixed transparent pricing, and private VIP transport from all major Turkish airport hubs."
      badgeText="Seamless Arrivals"
      badgeColor="#0D9488"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <BookingWizard steps={steps} accentColor="#0D9488" />
      </form>
    </BookingPageLayout>
  );
}

export default AirportTransferBookingPage;
