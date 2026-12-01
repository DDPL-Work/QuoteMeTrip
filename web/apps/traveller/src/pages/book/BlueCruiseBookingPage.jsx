import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { BlueCruisePanel } from '../../features/booking/components/BlueCruisePanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function BlueCruiseBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['blue_cruise']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Blue Cruise Charter Quote Request"
      subtitle="Sail the turquoise Mediterranean and Aegean coasts on hand-picked private gulets or cabin charters. Receive direct quotes from licensed yacht operators."
      badgeText="Maritime Journey"
      badgeColor="#0284C7"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <BlueCruisePanel />
        <CommonDetailsSection showDestinations={true} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="blue_cruise" />
      </form>
    </BookingPageLayout>
  );
}

export default BlueCruiseBookingPage;
