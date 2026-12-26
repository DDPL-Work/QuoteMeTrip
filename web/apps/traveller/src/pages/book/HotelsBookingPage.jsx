import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { HotelsPanel } from '../../features/booking/components/HotelsPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { BookingWizard } from '../../features/booking/components/BookingWizard.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function HotelsBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['hotel_only']);
  }, [setServices]);

  const steps = [
    {
      id: 'hotels',
      title: 'Hotels & Dates',
      shortTitle: 'Hotels',
      content: <HotelsPanel />,
    },
    {
      id: 'travellers',
      title: 'Travellers & Budget',
      shortTitle: 'Travellers',
      content: <CommonDetailsSection showDestinations={false} showDates={false} />,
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
      content: <BookingReviewSection singleServiceCode="hotel_only" />,
    },
  ];

  return (
    <BookingPageLayout
      title="Hotel Reservation Quote Request"
      subtitle="Exclusive rates on hand-picked boutique hotels, cave suites in Cappadocia, Bosphorus waterfront stays, and beach resorts with verified local booking operators."
      badgeText="Accommodations & Stays"
      badgeColor="#B45309"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <BookingWizard steps={steps} accentColor="#B45309" />
      </form>
    </BookingPageLayout>
  );
}

export default HotelsBookingPage;
