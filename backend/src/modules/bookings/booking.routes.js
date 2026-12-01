import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import * as controller from './booking.controller.js';

const router = Router();

// Initiate booking from accepted quotation (traveller or admin)
router.post('/initiate', authenticate, authorize('traveller', 'admin'), controller.initiateBooking);

// List bookings (role-scoped)
router.get('/', authenticate, authorize('traveller', 'agency', 'admin'), controller.listBookings);

// Partner assigned booking operational views (Phase B7.3)
router.get('/partner/assigned', authenticate, authorize('agency'), controller.listPartnerAssignedBookings);
router.get('/partner/assigned/:bookingId', authenticate, authorize('agency'), controller.getPartnerAssignedBooking);
router.get(
  '/partner/assigned/:bookingId/change-requests',
  authenticate,
  authorize('agency'),
  controller.listPartnerChangeRequests,
);
router.post(
  '/partner/assigned/:bookingId/change-requests/:changeRequestId/respond',
  authenticate,
  authorize('agency'),
  controller.respondToPartnerChangeRequest,
);

// Get single booking
router.get('/:id', authenticate, authorize('traveller', 'agency', 'admin'), controller.getBooking);

// Traveller modification & cancellation requests (Phase B7.4)
router.post(
  '/:bookingId/modification-requests',
  authenticate,
  authorize('traveller'),
  controller.createModificationRequest,
);
router.post(
  '/:bookingId/cancellation-requests',
  authenticate,
  authorize('traveller'),
  controller.createCancellationRequest,
);
router.get(
  '/:bookingId/change-requests',
  authenticate,
  authorize('traveller'),
  controller.listTravellerChangeRequests,
);
router.get(
  '/:bookingId/change-requests/:changeRequestId',
  authenticate,
  authorize('traveller'),
  controller.getTravellerChangeRequest,
);
router.post(
  '/:bookingId/change-requests/:changeRequestId/withdraw',
  authenticate,
  authorize('traveller'),
  controller.withdrawTravellerChangeRequest,
);

// Partner service-item lifecycle operations (Phase B7.3)
router.get(
  '/:bookingId/service-items/:serviceItemId',
  authenticate,
  authorize('agency'),
  controller.getPartnerServiceItem,
);
router.post(
  '/:bookingId/service-items/:serviceItemId/confirm',
  authenticate,
  authorize('agency'),
  controller.confirmServiceItem,
);
router.post(
  '/:bookingId/service-items/:serviceItemId/reject',
  authenticate,
  authorize('agency'),
  controller.rejectServiceItem,
);
router.post(
  '/:bookingId/service-items/:serviceItemId/complete',
  authenticate,
  authorize('agency', 'admin'),
  controller.completeServiceItem,
);

// Payment visibility & reconciliation (Phase B7.5)
router.get(
  '/:bookingId/payments',
  authenticate,
  authorize('traveller', 'agency', 'admin'),
  controller.getBookingPayments,
);
router.post(
  '/:bookingId/payments/pending',
  authenticate,
  authorize('agency', 'admin'),
  controller.createPendingPayment,
);
router.post(
  '/:bookingId/payments/:paymentId/reconcile',
  authenticate,
  authorize('agency', 'admin'),
  controller.reconcilePayment,
);

// Partner confirm booking
router.post('/:id/confirm', authenticate, authorize('agency'), controller.confirmBooking);

// Partner reject booking
router.post('/:id/reject', authenticate, authorize('agency'), controller.rejectBooking);

// Status update (admin/partner/customer depending on valid transitions)
router.patch('/:id/status', authenticate, authorize('admin', 'agency', 'traveller'), controller.updateStatus);

// Record payment against booking (admin or partner)
router.post('/:id/payments', authenticate, authorize('admin', 'agency'), controller.recordPayment);

export const adminBookingChangeRequestRoutes = Router();
adminBookingChangeRequestRoutes.use(authenticate, authorize('admin'));
adminBookingChangeRequestRoutes.get('/', controller.listAdminChangeRequests);
adminBookingChangeRequestRoutes.get('/:changeRequestId', controller.getAdminChangeRequest);
adminBookingChangeRequestRoutes.post('/:changeRequestId/approve', controller.approveAdminChangeRequest);
adminBookingChangeRequestRoutes.post('/:changeRequestId/decline', controller.declineAdminChangeRequest);

export default router;
