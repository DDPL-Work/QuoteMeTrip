import React, { useEffect } from 'react';
import { BookingPageLayout } from '../../features/booking/components/BookingPageLayout.jsx';
import { VehicleDriverPanel } from '../../features/booking/components/VehicleDriverPanel.jsx';
import { CommonDetailsSection } from '../../features/booking/components/CommonDetailsSection.jsx';
import { ContactSection } from '../../features/booking/components/ContactSection.jsx';
import { BookingReviewSection } from '../../features/booking/components/BookingReviewSection.jsx';
import { useBookingRequest } from '../../features/booking/BookingRequestContext.jsx';

export function VehicleDriverBookingPage() {
  const { setServices } = useBookingRequest();

  useEffect(() => {
    setServices(['vehicle_driver']);
  }, [setServices]);

  return (
    <BookingPageLayout
      title="Vehicle with Private Chauffeur Quote Request"
      subtitle="Travel in VIP comfort with certified professional chauffeurs, modern executive minivans, and flexible hourly or multi-day disposals across Turkey."
      badgeText="Private Transport"
      badgeColor="#7C3AED"
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <VehicleDriverPanel />
        <CommonDetailsSection showDestinations={true} />
        <ContactSection />
        <BookingReviewSection singleServiceCode="vehicle_driver" />
      </form>
    </BookingPageLayout>
  );
}

export default VehicleDriverBookingPage;
