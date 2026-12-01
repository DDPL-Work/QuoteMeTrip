import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { HotelsPanel } from '../../features/booking/components/HotelsPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function HotelsBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['hotel_only']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Hotel Reservation Quote Request"
      subtitle="Exclusive rates on hand-picked boutique hotels, cave suites in Cappadocia, Bosphorus waterfront stays, and beach resorts with verified local booking operators."
      badgeText="Accommodations & Stays"
      badgeColor="#B45309"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <HotelsPanel />
        <CommonDetailsSection showDestinations={false} showDates={false} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="hotel_only" />
      </form>
    </BookingPageLayout>
  );
}

export default HotelsBookingPage;
