/**
 * Quote Request Routes (Phase 2).
 *
 * Implements public and administrative endpoints for multi-service quote requests.
 */
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { createQuoteRequestRateLimiter } from '../../middleware/rateLimiter.js';
import { verifyAccessToken } from '../../utils/jwt.js';
import { logAudit } from '../audit/audit.service.js';
import { quoteRequestService } from './quote-request.service.js';
import {
  validateQuoteRequestPayload,
  validateQuoteRequestDraftCreatePayload,
  validateQuoteRequestDraftPatchPayload,
} from './quote-request.validation.js';
import { AuthError } from '../../utils/errors.js';
import * as partnerAssignmentController from './partner-assignment.controller.js';
import * as agencyAssignmentsController from './agency-assignments.controller.js';
import { handoffQuoteRequestToBooking } from '../bookings/booking-handoff.service.js';

export const quoteRequestPublicRoutes = Router();
export const quoteRequestAdminRoutes = Router();
export const agencyAssignmentsRoutes = Router();

// Agency assignment routes (Phase 3)
agencyAssignmentsRoutes.use(authenticate, authorize('agency'));
agencyAssignmentsRoutes.get('/', agencyAssignmentsController.listMyAssignments);
agencyAssignmentsRoutes.get('/:id', agencyAssignmentsController.getMyAssignment);
agencyAssignmentsRoutes.post('/:id/respond', agencyAssignmentsController.respondToAssignment);
agencyAssignmentsRoutes.post('/:id/accept', (req, res, next) => {
  req.body.action = 'accept';
  agencyAssignmentsController.respondToAssignment(req, res, next);
});
agencyAssignmentsRoutes.post('/:id/decline', (req, res, next) => {
  req.body.action = 'decline';
  agencyAssignmentsController.respondToAssignment(req, res, next);
});

/**
 * Helper: Optional authentication
 * If valid Bearer token is provided, sets req.user without rejecting guest submissions
 */
function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      const decoded = verifyAccessToken(token);
      req.user = decoded;
    } catch {
      // Ignore token failure for optional authentication
    }
  }
  next();
}

const quoteRequestLimiter = createQuoteRequestRateLimiter();

/**
 * POST /api/v1/quote-requests
 * Submits a new centralized single or multi-service quote request,
 * or creates an authenticated traveller draft when status === 'draft'.
 */
quoteRequestPublicRoutes.post(
  '/',
  quoteRequestLimiter,
  optionalAuthenticate,
  async (req, res, next) => {
    try {
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        req.body?.idempotencyKey ||
        null;

      const userId = req.user?.userId || req.user?.id || null;

      if (req.body?.status === 'draft') {
        if (!userId || req.user?.role !== 'traveller') {
          throw new AuthError('Authenticated traveller account is required to save a draft.', {
            statusCode: userId ? 403 : 401,
            code: userId ? 'AUTH_FORBIDDEN' : 'AUTH_UNAUTHORIZED',
          });
        }
        const validatedDraft = validateQuoteRequestDraftCreatePayload(req.body);
        const result = await quoteRequestService.createQuoteRequestDraft({
          userId,
          payload: validatedDraft,
          idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
        });
        return res.status(result.isDuplicate ? 200 : 201).json({
          success: true,
          status: 'success',
          data: result.quoteRequest,
          isDuplicate: result.isDuplicate,
        });
      }

      const validated = validateQuoteRequestPayload(req.body);
      const result = await quoteRequestService.createQuoteRequest({
        userId,
        payload: validated,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
      });

      res.status(result.isDuplicate ? 200 : 201).json({
        success: true,
        status: 'success',
        data: result.quoteRequest,
        isDuplicate: result.isDuplicate,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/v1/quote-requests/drafts
 * Creates a new draft quote request for the authenticated traveller
 */
quoteRequestPublicRoutes.post(
  '/drafts',
  quoteRequestLimiter,
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        req.body?.idempotencyKey ||
        null;
      const validatedDraft = validateQuoteRequestDraftCreatePayload(req.body);
      const result = await quoteRequestService.createQuoteRequestDraft({
        userId,
        payload: validatedDraft,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
      });
      res.status(result.isDuplicate ? 200 : 201).json({
        success: true,
        status: 'success',
        data: result.quoteRequest,
        isDuplicate: result.isDuplicate,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * PATCH /api/v1/quote-requests/:id
 * Updates an owned draft quote request safely
 */
quoteRequestPublicRoutes.patch(
  '/:id',
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const validatedPatch = validateQuoteRequestDraftPatchPayload(req.body);
      const updated = await quoteRequestService.updateQuoteRequestDraft(req.params.id, {
        userId,
        payload: validatedPatch,
      });
      res.json({
        success: true,
        status: 'success',
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/v1/quote-requests/:id/submit
 * Validates and submits an owned draft quote request (draft -> submitted)
 */
quoteRequestPublicRoutes.post(
  '/:id/submit',
  quoteRequestLimiter,
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        req.body?.idempotencyKey ||
        null;
      const result = await quoteRequestService.submitQuoteRequestDraft(req.params.id, {
        userId,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
      });
      res.status(200).json({
        success: true,
        status: 'success',
        data: result.quoteRequest,
        isDuplicate: result.isDuplicate,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/v1/quote-requests/:quoteRequestId/booking-handoff
 * Controlled, idempotent handoff from a customer-selected quotation to a Booking.
 */
quoteRequestPublicRoutes.post(
  '/:quoteRequestId/booking-handoff',
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const result = await handoffQuoteRequestToBooking(userId, req.params.quoteRequestId, {
        role: req.user.role,
      });
      res.status(result.alreadyHandedOff ? 200 : 201).json({
        success: true,
        status: 'success',
        message: result.alreadyHandedOff
          ? 'Booking handoff already completed for this quote request.'
          : 'Booking handoff completed successfully.',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/v1/quote-requests/my
 * Lists quote requests for the authenticated traveller
 */
quoteRequestPublicRoutes.get(
  '/my',
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const requests = await quoteRequestService.listTravellerQuoteRequests(userId);
      res.json({
        success: true,
        status: 'success',
        data: requests,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/v1/quote-requests/:referenceOrId
 * Retrieves a quote request by reference number with strict authentication,
 * ownership/assignment checks, and PII minimization.
 */
quoteRequestPublicRoutes.get('/:referenceOrId', authenticate, async (req, res, next) => {
  try {
    const actor = {
      id: req.user.id || req.user.userId,
      role: req.user.role,
    };
    const item = await quoteRequestService.getAuthorizedQuoteRequest(
      req.params.referenceOrId,
      actor,
    );
    res.json({
      success: true,
      status: 'success',
      data: item,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/quote-requests/:referenceOrId
 * Deletes a traveller's draft quote request or cancels a submitted one (strictly owner-scoped).
 */
quoteRequestPublicRoutes.delete(
  '/:referenceOrId',
  authenticate,
  authorize('traveller'),
  async (req, res, next) => {
    try {
      const userId = req.user.id || req.user.userId;
      const result = await quoteRequestService.deleteOrCancelTravellerQuoteRequest(
        req.params.referenceOrId,
        userId,
      );
      res.json({
        success: true,
        status: 'success',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ==========================================
// ADMIN ROUTES
// ==========================================

quoteRequestAdminRoutes.use(authenticate);
quoteRequestAdminRoutes.use(authorize('admin'));

/**
 * GET /api/v1/admin/quote-requests
 * Lists all quote requests with search, filter, and pagination
 */
quoteRequestAdminRoutes.get('/', async (req, res, next) => {
  try {
    const result = await quoteRequestService.listAdminQuoteRequests(req.query);
    res.json({
      success: true,
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/admin/quote-requests/:id
 * Fetches single quote request details for admin review
 */
quoteRequestAdminRoutes.get('/:id', async (req, res, next) => {
  try {
    const item = await quoteRequestService.getQuoteRequest(req.params.id);
    res.json({
      success: true,
      status: 'success',
      data: item,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/admin/quote-requests/:id/status
 * Updates status of a quote request with audit logging
 */
quoteRequestAdminRoutes.patch('/:id/status', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, reason } = req.body;

    const updated = await quoteRequestService.updateQuoteRequestStatus(id, {
      newStatus: status,
      reason,
      actorUserId: req.user.id,
    });

    let auditUserId = null;
    if (req.user?.id) {
      const models = (await import('../../db/models/index.js')).initModels();
      const u = await models.User.findByPk(req.user.id);
      if (u) auditUserId = u.id;
    }

    await logAudit({
      actorUserId: auditUserId,
      action: 'quote_request.status_changed',
      entityType: 'QuoteRequest',
      entityId: id,
      afterState: { status: updated.status, reason },
    });

    res.json({
      success: true,
      status: 'success',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Phase 3 Partner Assignment routes
 */
quoteRequestAdminRoutes.get('/:id/partner-suggestions', partnerAssignmentController.getSuggestions);
quoteRequestAdminRoutes.post('/:id/assignments', partnerAssignmentController.createAssignments);
quoteRequestAdminRoutes.get('/:id/assignments', partnerAssignmentController.listAssignments);
quoteRequestAdminRoutes.delete(
  '/:id/assignments/:partnerId',
  partnerAssignmentController.removeAssignment,
);
