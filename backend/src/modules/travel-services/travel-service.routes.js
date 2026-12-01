/**
 * Travel Services & Hero CTA Routes (Phase 1)
 */
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { logAudit } from '../audit/audit.service.js';
import { travelServiceService } from './travel-service.service.js';
import {
  validateServicePayload,
  validateHeroCtaPayload,
  validateReorderPayload,
} from './travel-service.validation.js';

// ==========================================
// 1. PUBLIC ROUTES
// ==========================================

export const travelServicePublicRoutes = Router();

/**
 * GET /api/v1/travel-services
 * Returns all active & published travel services ordered by display_order ASC
 */
travelServicePublicRoutes.get('/', async (req, res, next) => {
  try {
    const services = await travelServiceService.getPublicServices();
    res.json({
      success: true,
      status: 'success',
      data: services,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/travel-services/:slug
 * Returns a single active & published travel service by slug or code
 */
travelServicePublicRoutes.get('/:slug', async (req, res, next) => {
  try {
    const service = await travelServiceService.getPublicServiceBySlug(req.params.slug);
    if (!service) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: `Travel service "${req.params.slug}" was not found or is not published.`,
      });
    }
    res.json({
      success: true,
      status: 'success',
      data: service,
    });
  } catch (err) {
    next(err);
  }
});

export const heroCtaPublicRoutes = Router();

/**
 * GET /api/v1/hero-ctas
 * Returns all visible & active hero CTA configs ordered by display_order ASC
 */
heroCtaPublicRoutes.get('/', async (req, res, next) => {
  try {
    const ctas = await travelServiceService.getPublicHeroCtas();
    res.json({
      success: true,
      status: 'success',
      data: ctas,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. ADMIN ROUTES — TRAVEL SERVICES
// ==========================================

export const travelServiceAdminRoutes = Router();

travelServiceAdminRoutes.use(authenticate);
travelServiceAdminRoutes.use(authorize('admin'));

/**
 * GET /api/v1/admin/travel-services
 * List all services (including drafts / archived if requested)
 */
travelServiceAdminRoutes.get('/', async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true' || req.query.includeArchived === '1';
    const search = req.query.search || '';
    const services = await travelServiceService.adminListServices({ includeArchived, search });
    res.json({
      success: true,
      status: 'success',
      data: services,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/travel-services/reorder
 * Reorder travel services
 */
travelServiceAdminRoutes.put('/reorder', async (req, res, next) => {
  try {
    const items = validateReorderPayload(req.body);
    const updated = await travelServiceService.adminReorderServices(items);
    await logAudit({
      actorUserId: req.user.id,
      action: 'travel_services.reordered',
      entityType: 'TravelService',
      entityId: items[0]?.id || 1,
      afterState: items,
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
 * GET /api/v1/admin/travel-services/:id
 * Get single travel service by ID
 */
travelServiceAdminRoutes.get('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const service = await travelServiceService.adminGetServiceById(id, true);
    res.json({
      success: true,
      status: 'success',
      data: service,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/travel-services
 * Create a new travel service
 */
travelServiceAdminRoutes.post('/', async (req, res, next) => {
  try {
    const validatedData = validateServicePayload(req.body, false);
    const service = await travelServiceService.adminCreateService(validatedData);

    await logAudit({
      actorUserId: req.user.id,
      action: 'travel_service.created',
      entityType: 'TravelService',
      entityId: service.id,
      afterState: service.toJSON(),
    });

    res.status(201).json({
      success: true,
      status: 'success',
      data: service,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/travel-services/:id
 * Update an existing travel service
 */
travelServiceAdminRoutes.put('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const validatedData = validateServicePayload(req.body, true);
    const updated = await travelServiceService.adminUpdateService(id, validatedData);

    await logAudit({
      actorUserId: req.user.id,
      action: 'travel_service.updated',
      entityType: 'TravelService',
      entityId: updated.id,
      afterState: updated.toJSON(),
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
 * PATCH /api/v1/admin/travel-services/:id/status
 * Toggle isActive or isPublished status
 */
travelServiceAdminRoutes.patch('/:id/status', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { isActive, isPublished } = req.body;
    const updated = await travelServiceService.adminToggleServiceStatus(id, { isActive, isPublished });

    await logAudit({
      actorUserId: req.user.id,
      action: 'travel_service.status_changed',
      entityType: 'TravelService',
      entityId: updated.id,
      afterState: { isActive: updated.isActive, isPublished: updated.isPublished },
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
 * DELETE /api/v1/admin/travel-services/:id
 * Soft delete (archive) a service
 */
travelServiceAdminRoutes.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const result = await travelServiceService.adminDeleteService(id);

    await logAudit({
      actorUserId: req.user.id,
      action: 'travel_service.archived',
      entityType: 'TravelService',
      entityId: id,
    });

    res.json({
      success: true,
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. ADMIN ROUTES — HERO CTAS
// ==========================================

export const heroCtaAdminRoutes = Router();

heroCtaAdminRoutes.use(authenticate);
heroCtaAdminRoutes.use(authorize('admin'));

/**
 * GET /api/v1/admin/hero-ctas
 * List all Hero CTAs
 */
heroCtaAdminRoutes.get('/', async (req, res, next) => {
  try {
    const ctas = await travelServiceService.adminListHeroCtas();
    res.json({
      success: true,
      status: 'success',
      data: ctas,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/hero-ctas/reorder
 * Reorder Hero CTAs
 */
heroCtaAdminRoutes.put('/reorder', async (req, res, next) => {
  try {
    const items = validateReorderPayload(req.body);
    const updated = await travelServiceService.adminReorderHeroCtas(items);

    await logAudit({
      actorUserId: req.user.id,
      action: 'hero_ctas.reordered',
      entityType: 'HeroCtaConfig',
      entityId: items[0]?.id || 1,
      afterState: items,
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
 * GET /api/v1/admin/hero-ctas/:id
 * Get single Hero CTA by ID
 */
heroCtaAdminRoutes.get('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const cta = await travelServiceService.adminGetHeroCtaById(id);
    res.json({
      success: true,
      status: 'success',
      data: cta,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/admin/hero-ctas
 * Create a new Hero CTA
 */
heroCtaAdminRoutes.post('/', async (req, res, next) => {
  try {
    const validatedData = validateHeroCtaPayload(req.body, false);
    const cta = await travelServiceService.adminCreateHeroCta(validatedData);

    await logAudit({
      actorUserId: req.user.id,
      action: 'hero_cta.created',
      entityType: 'HeroCtaConfig',
      entityId: cta.id,
      afterState: cta.toJSON(),
    });

    res.status(201).json({
      success: true,
      status: 'success',
      data: cta,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/admin/hero-ctas/:id
 * Update an existing Hero CTA
 */
heroCtaAdminRoutes.put('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const validatedData = validateHeroCtaPayload(req.body, true);
    const updated = await travelServiceService.adminUpdateHeroCta(id, validatedData);

    await logAudit({
      actorUserId: req.user.id,
      action: 'hero_cta.updated',
      entityType: 'HeroCtaConfig',
      entityId: updated.id,
      afterState: updated.toJSON(),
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
 * DELETE /api/v1/admin/hero-ctas/:id
 * Delete a Hero CTA
 */
heroCtaAdminRoutes.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const result = await travelServiceService.adminDeleteHeroCta(id);

    await logAudit({
      actorUserId: req.user.id,
      action: 'hero_cta.deleted',
      entityType: 'HeroCtaConfig',
      entityId: id,
    });

    res.json({
      success: true,
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

