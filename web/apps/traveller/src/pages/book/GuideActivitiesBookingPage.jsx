import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { GuideActivitiesPanel } from '../../features/booking/components/GuideActivitiesPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function GuideActivitiesBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['guide_activities']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Licensed Guide & Activities Quote Request"
      subtitle="Discover Turkey with official Ministry-licensed historian guides, Cappadocia balloon flights, Bosphorus yacht tours, and authentic cultural experiences."
      badgeText="Tours & Experiences"
      badgeColor="#C2410C"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <GuideActivitiesPanel />
        <CommonDetailsSection showDestinations={true} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="guide_activities" />
      </form>
    </BookingPageLayout>
  );
}

export default GuideActivitiesBookingPage;
