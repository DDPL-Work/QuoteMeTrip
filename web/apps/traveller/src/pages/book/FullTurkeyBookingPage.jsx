import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { FullTurkeyPanel } from '../../features/booking/components/FullTurkeyPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function FullTurkeyBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['full_package']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Full Turkey Tour Package Quote Request"
      subtitle="Complete door-to-door itinerary planning with boutique stays, internal flights, private transfers, and excursions across Turkey's iconic highlights."
      badgeText="All-Inclusive Planning"
      badgeColor="#15803D"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <FullTurkeyPanel />
        <CommonDetailsSection showDestinations={true} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="full_package" />
      </form>
    </BookingPageLayout>
  );
}

export default FullTurkeyBookingPage;
