import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { FullTurkeyPanel } from '../../features/booking/components/FullTurkeyPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { BookingWizard } from '../../features/booking/components/BookingWizard.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function FullTurkeyBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['full_package']);
  }, [setServices]);

  const steps = [
    {
      id: 'overview',
      title: 'Trip Overview',
      shortTitle: 'Trip',
      content: <CommonDetailsSection showDestinations={true} />,
    },
    {
      id: 'preferences',
      title: 'Tour Package Preferences',
      shortTitle: 'Package',
      content: <FullTurkeyPanel />,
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
      content: <BookingReviewSection singleServiceCode="full_package" />,
    },
  ];

  return (
    <BookingPageLayout
      title="Full Turkey Tour Package Quote Request"
      subtitle="Complete door-to-door itinerary planning with boutique stays, internal flights, private transfers, and excursions across Turkey's iconic highlights."
      badgeText="All-Inclusive Planning"
      badgeColor="#15803D"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <BookingWizard steps={steps} accentColor="#15803D" />
      </form>
    </BookingPageLayout>
  );
}

export default FullTurkeyBookingPage;
