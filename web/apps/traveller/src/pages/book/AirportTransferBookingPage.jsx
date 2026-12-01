import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { AirportTransferPanel } from '../../features/booking/components/AirportTransferPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function AirportTransferBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['airport_transfer']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Private Airport Transfer Quote Request"
      subtitle="Punctual meet & greet arrivals with live flight tracking, fixed transparent pricing, and private VIP transport from all major Turkish airport hubs."
      badgeText="Seamless Arrivals"
      badgeColor="#0D9488"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <AirportTransferPanel />
        <CommonDetailsSection showDestinations={false} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="airport_transfer" />
      </form>
    </BookingPageLayout>
  );
}

export default AirportTransferBookingPage;
