import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { VehicleDriverPanel } from '../../features/booking/components/VehicleDriverPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { BookingWizard } from '../../features/booking/components/BookingWizard.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function VehicleDriverBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['vehicle_driver']);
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
      title: 'Vehicle & Driver Preferences',
      shortTitle: 'Vehicle',
      content: <VehicleDriverPanel />,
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
      content: <BookingReviewSection singleServiceCode="vehicle_driver" />,
    },
  ];

  return (
    <BookingPageLayout
      title="Vehicle with Private Chauffeur Quote Request"
      subtitle="Travel in VIP comfort with certified professional chauffeurs, modern executive minivans, and flexible hourly or multi-day disposals across Turkey."
      badgeText="Private Transport"
      badgeColor="#7C3AED"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <BookingWizard steps={steps} accentColor="#7C3AED" />
      </form>
    </BookingPageLayout>
  );
}

export default VehicleDriverBookingPage;
