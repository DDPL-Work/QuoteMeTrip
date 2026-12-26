/**
 * Quote Request Service (Phase 2 & Phase B2).
 *
 * Implements centralized multi-service quote request creation,
 * draft lifecycle (create, update, submit), transactional persistence,
 * idempotency protection, and QMT reference generation.
 */
import crypto from 'node:crypto';
import { Op } from 'sequelize';
import { initModels } from '../../db/models/index.js';
import { QUOTE_REQUEST_STATUSES } from '../../db/models/QuoteRequest.js';
import { AuthError, NotFoundError, ConflictError, ValidationError } from '../../utils/errors.js';
import { validateQuoteRequestPayload } from './quote-request.validation.js';
import {
  matchAgenciesForRequest,
  emitRequestMatchedEvents,
} from '../agency-matching/matching.service.js';

export class QuoteRequestService {
  constructor({ modelsProvider = initModels } = {}) {
    this._modelsProvider = modelsProvider;
  }

  _getModels() {
    return this._modelsProvider();
  }

  /**
   * Generates a unique, collision-resistant reference number.
   * Format: QMT-YYYYMMDD-XXXX (e.g. QMT-20261117-9E4B)
   */
  generateReferenceNumber() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `QMT-${yyyy}${mm}${dd}-${rand}`;
  }

  async _generateUniqueReferenceNo(models, t) {
    let referenceNo = this.generateReferenceNumber();
    let collision = await models.QuoteRequest.findOne({
      where: { reference_no: referenceNo },
      transaction: t,
    });
    while (collision) {
      referenceNo = this.generateReferenceNumber();
      collision = await models.QuoteRequest.findOne({
        where: { reference_no: referenceNo },
        transaction: t,
      });
    }
    return referenceNo;
  }

  /**
   * Maps composite quote services to classic package_type for TravelRequest compatibility
   */
  mapToPackageType(services) {
    if (!services || services.length === 0) return 'full_package';
    if (services.length > 1) return 'full_package';

    const sType = services[0].serviceType;
    switch (sType) {
      case 'blue_cruise':
        return 'blue_cruise';
      case 'hotel_reservation':
        return 'hotel_only';
      case 'vehicle_with_driver':
      case 'airport_transfer':
        return 'vehicle_driver';
      case 'guide_activities':
        return 'guide_activities';
      case 'full_turkey_package':
      default:
        return 'full_package';
    }
  }

  _buildDefaultTitle(payload) {
    const primaryDest =
      payload.destinations?.[0]?.city || payload.destinations?.[0]?.cityName || 'Türkiye';
    if (payload.title) return payload.title;
    if (!payload.services || payload.services.length === 0) {
      return `Draft Quote Request — ${primaryDest}`;
    }
    return `${
      payload.services.length > 1
        ? 'Multi-Service Quote'
        : payload.services[0].serviceType.replace(/_/g, ' ').toUpperCase()
    } — ${primaryDest}`;
  }

  _buildServiceRecord(quoteRequestId, srv) {
    return {
      quoteRequestId,
      serviceType: srv.serviceType,
      serviceId: srv.serviceId || null,
      startDate: srv.startDate || null,
      endDate: srv.endDate || null,
      durationDays: srv.durationDays || null,
      destinationCity: srv.destinationCity || null,
      passengerCount: srv.passengerCount ?? null,
      serviceData: srv.serviceData || {},
      specialRequests: srv.specialRequests || '',
    };
  }

  async _bridgeTravelRequest(
    models,
    { effectiveTravellerId, referenceNo, defaultTitle, payload, transaction },
  ) {
    try {
      const packageType = this.mapToPackageType(payload.services);
      const primaryDest =
        payload.destinations?.[0]?.city || payload.destinations?.[0]?.cityName || 'Service Request';
      const finalDest =
        payload.destinations?.[payload.destinations.length - 1]?.city ||
        payload.destinations?.[payload.destinations.length - 1]?.cityName ||
        primaryDest;

      const defaultRoute = await models.Route.create(
        {
          travellerId: effectiveTravellerId,
          startLocation: primaryDest,
          finalDestination: finalDest,
          totalDistanceKm: 0,
          estimatedDurationMinutes: 0,
          recommendedDays: payload.totalDays || 1,
          calculationProvider: 'direct_service',
          calculationVersion: '2.0',
          status: 'saved',
        },
        { transaction },
      );

      const canonicalTravelRequest = await models.TravelRequest.create(
        {
          travellerId: effectiveTravellerId,
          routeId: defaultRoute.id,
          status: 'submitted',
          travelStartDate: payload.overallStartDate,
          travelEndDate: payload.overallEndDate,
          chosenDuration: payload.totalDays || 7,
          numberOfTravellers: (payload.adultsCount || 1) + (payload.childrenCount || 0),
          luggageCount: Math.max(1, payload.adultsCount || 1),
          packageType,
          specialRequests: payload.specialRequirements,
          title: `[${referenceNo}] ${defaultTitle}`,
          submittedAt: new Date(),
        },
        { transaction },
      );

      // Persist all destination stops & service cities so multi-city matching finds every eligible agency
      if (models.RouteStop && typeof models.RouteStop.bulkCreate === 'function') {
        const stopMap = new Map();
        for (const d of payload.destinations || []) {
          const name = (d.city || d.cityName || '').trim();
          if (name && !stopMap.has(name.toLowerCase())) {
            stopMap.set(name.toLowerCase(), {
              locationName: name,
              latitude: Number.isFinite(Number(d.latitude)) ? Number(d.latitude) : 0,
              longitude: Number.isFinite(Number(d.longitude)) ? Number(d.longitude) : 0,
              placeId: d.placeId || null,
            });
          }
        }
        for (const s of payload.services || []) {
          const city = (s.destinationCity || '').trim();
          if (city && !stopMap.has(city.toLowerCase())) {
            stopMap.set(city.toLowerCase(), {
              locationName: city,
              latitude: 0,
              longitude: 0,
              placeId: null,
            });
          }
        }
        const uniqueStops = Array.from(stopMap.values());
        if (uniqueStops.length > 0) {
          try {
            await models.RouteStop.bulkCreate(
              uniqueStops.map((stop, idx) => ({
                routeId: defaultRoute.id,
                sequence: idx,
                stopType:
                  idx === 0
                    ? 'start'
                    : idx === uniqueStops.length - 1
                      ? 'final'
                      : 'intermediate',
                locationName: stop.locationName,
                latitude: stop.latitude,
                longitude: stop.longitude,
                placeId: stop.placeId,
              })),
              { transaction },
            );
          } catch (stopErr) {
            console.warn(
              `[QuoteRequestService] RouteStop bridging skipped (non-fatal) referenceNo=${referenceNo}, travelRequestId=${canonicalTravelRequest.id}, routeId=${defaultRoute.id}:`,
              stopErr.message,
            );
          }
        }
      }

      return canonicalTravelRequest.id;
    } catch (err) {
      // Graceful fallback: quote_requests continues even if classic travel_requests bridging has schema constraints
      console.warn('[QuoteRequestService] TravelRequest bridging fallback:', err.message);
      return null;
    }
  }

  async _replaceTravelers(models, quoteRequestId, adultsCount, childrenAges, transaction) {
    if (typeof models.QuoteTraveler.destroy === 'function') {
      await models.QuoteTraveler.destroy({
        where: { quoteRequestId },
        transaction,
      });
    }
    const travelerRecords = [];
    for (let i = 0; i < (adultsCount || 1); i++) {
      travelerRecords.push({
        quoteRequestId,
        travelerType: 'adult',
        age: null,
      });
    }
    if (Array.isArray(childrenAges) && childrenAges.length > 0) {
      childrenAges.forEach((age) => {
        travelerRecords.push({
          quoteRequestId,
          travelerType: 'child',
          age,
        });
      });
    }
    if (travelerRecords.length > 0) {
      await models.QuoteTraveler.bulkCreate(travelerRecords, { transaction });
    }
  }

  async _triggerAgencyMatchingAndNotify(travelRequestId, quoteRequestId) {
    if (!travelRequestId) return [];
    const models = this._getModels();
    if (!models?.TravelRequestAgency) return [];
    try {
      const matches = await matchAgenciesForRequest(travelRequestId);
      if (Array.isArray(matches) && matches.length > 0) {
        emitRequestMatchedEvents(travelRequestId, matches);
      }
      return matches || [];
    } catch (err) {
      // Never lose or fail the traveller's saved quote request if matching/notification fails
      console.error(
        `[QuoteRequestService] Agency matching/notification failed for quoteRequestId=${quoteRequestId}, travelRequestId=${travelRequestId}:`,
        err?.message || err,
      );
      return [];
    }
  }

  async _findByIdOrRef(models, referenceOrId, { transaction = null, include = [] } = {}) {
    const refStr = String(referenceOrId || '').trim();
    const isId = /^\d+$/.test(refStr);
    const where = isId ? { id: Number(refStr) } : { reference_no: refStr };
    return models.QuoteRequest.findOne({ where, include, transaction });
  }

  /**
   * Creates a new centralized Quote Request with child services, destinations, and travellers.
   * Runs in an atomic transaction with idempotency protection.
   */
  async createQuoteRequest({ userId = null, payload, idempotencyKey = null }) {
    const models = this._getModels();
    const sequelize = models.sequelize;

    // 1. Idempotency Check
    if (idempotencyKey) {
      const existing = await models.QuoteRequest.findOne({
        where: { idempotency_key: idempotencyKey },
        include: [
          { model: models.QuoteRequestService, as: 'services' },
          { model: models.QuoteDestination, as: 'destinations' },
          { model: models.QuoteTraveler, as: 'travelers' },
          { model: models.QuoteStatusHistory, as: 'statusHistory' },
        ],
      });

      if (existing) {
        return {
          isDuplicate: true,
          quoteRequest: existing,
        };
      }
    }

    // 2. Execute Transaction
    const result = await sequelize.transaction(async (t) => {
      const referenceNo = await this._generateUniqueReferenceNo(models, t);
      const defaultTitle = this._buildDefaultTitle(payload);

      let effectiveTravellerId = null;
      if (userId) {
        const existingUser = await models.User.findByPk(userId, { transaction: t });
        if (existingUser) {
          effectiveTravellerId = existingUser.id;
        }
      }
      if (!effectiveTravellerId) {
        const [guestUser] = await models.User.findOrCreate({
          where: { email: payload.contactEmail },
          defaults: {
            name: payload.contactName,
            role: 'traveller',
            status: 'active',
            isEmailVerified: false,
          },
          transaction: t,
        });
        effectiveTravellerId = guestUser.id;
      }

      const travelRequestId = await this._bridgeTravelRequest(models, {
        effectiveTravellerId,
        referenceNo,
        defaultTitle,
        payload,
        transaction: t,
      });

      const submittedAt = new Date();
      const quoteRequest = await models.QuoteRequest.create(
        {
          referenceNo,
          travellerId: effectiveTravellerId,
          title: defaultTitle,
          status: 'submitted',
          submittedAt,
          overallStartDate: payload.overallStartDate,
          overallEndDate: payload.overallEndDate,
          totalDays: payload.totalDays,
          adultsCount: payload.adultsCount,
          childrenCount: payload.childrenCount,
          childrenAges: payload.childrenAges,
          preferredCurrency: payload.preferredCurrency,
          estimatedBudget: payload.estimatedBudget,
          budgetCurrency: payload.budgetCurrency,
          specialRequirements: payload.specialRequirements,
          contactName: payload.contactName,
          contactEmail: payload.contactEmail,
          contactPhone: payload.contactPhone,
          idempotencyKey,
          travelRequestId,
        },
        { transaction: t },
      );

      if (payload.services && payload.services.length > 0) {
        const serviceRecords = payload.services.map((srv) =>
          this._buildServiceRecord(quoteRequest.id, srv),
        );
        await models.QuoteRequestService.bulkCreate(serviceRecords, { transaction: t });
      }

      if (payload.destinations && payload.destinations.length > 0) {
        const destinationRecords = payload.destinations.map((dest, idx) => ({
          quoteRequestId: quoteRequest.id,
          country: dest.country || 'Türkiye',
          city: dest.city,
          placeId: dest.placeId || null,
          arrivalDate: dest.arrivalDate || null,
          departureDate: dest.departureDate || null,
          orderIndex: Number.isInteger(dest.orderIndex) ? dest.orderIndex : idx,
        }));
        await models.QuoteDestination.bulkCreate(destinationRecords, { transaction: t });
      }

      await this._replaceTravelers(
        models,
        quoteRequest.id,
        payload.adultsCount,
        payload.childrenAges,
        t,
      );

      await models.QuoteStatusHistory.create(
        {
          quoteRequestId: quoteRequest.id,
          previousStatus: null,
          newStatus: 'submitted',
          changedByUserId: effectiveTravellerId,
          reason: 'Initial quote request submission',
          metadata: {
            serviceCount: payload.services.length,
            destinationCount: payload.destinations.length,
          },
        },
        { transaction: t },
      );

      return quoteRequest;
    });

    await this._triggerAgencyMatchingAndNotify(result.travelRequestId, result.id);

    return {
      isDuplicate: false,
      quoteRequest: await this.getQuoteRequest(result.id),
    };
  }

  /**
   * Phase B2: Creates a draft master QuoteRequest for an authenticated traveller.
   */
  async createQuoteRequestDraft({ userId, payload, idempotencyKey = null }) {
    if (!userId) {
      throw new AuthError('Authentication required to create a draft.', {
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
      });
    }

    const models = this._getModels();
    const sequelize = models.sequelize;

    if (idempotencyKey) {
      const existing = await models.QuoteRequest.findOne({
        where: { idempotency_key: idempotencyKey },
        include: [
          { model: models.QuoteRequestService, as: 'services' },
          { model: models.QuoteDestination, as: 'destinations' },
          { model: models.QuoteTraveler, as: 'travelers' },
          { model: models.QuoteStatusHistory, as: 'statusHistory' },
        ],
      });
      if (existing) {
        if (Number(existing.travellerId) !== Number(userId)) {
          throw new AuthError('You do not have permission to access this quote request.', {
            statusCode: 403,
            code: 'AUTH_FORBIDDEN',
          });
        }
        return { isDuplicate: true, quoteRequest: existing };
      }
    }

    const result = await sequelize.transaction(async (t) => {
      const owner = await models.User.findByPk(userId, { transaction: t });
      if (!owner) {
        throw new AuthError('Authenticated user account not found.', {
          statusCode: 401,
          code: 'AUTH_UNAUTHORIZED',
        });
      }

      const referenceNo = await this._generateUniqueReferenceNo(models, t);
      const defaultTitle = this._buildDefaultTitle(payload);

      const quoteRequest = await models.QuoteRequest.create(
        {
          referenceNo,
          travellerId: owner.id,
          title: defaultTitle,
          status: 'draft',
          submittedAt: null,
          overallStartDate: payload.overallStartDate,
          overallEndDate: payload.overallEndDate,
          totalDays: payload.totalDays,
          adultsCount: payload.adultsCount,
          childrenCount: payload.childrenCount,
          childrenAges: payload.childrenAges,
          preferredCurrency: payload.preferredCurrency,
          estimatedBudget: payload.estimatedBudget,
          budgetCurrency: payload.budgetCurrency,
          specialRequirements: payload.specialRequirements,
          contactName: payload.contactName ?? owner.name ?? null,
          contactEmail: payload.contactEmail ?? owner.email ?? null,
          contactPhone: payload.contactPhone ?? null,
          idempotencyKey,
          travelRequestId: null,
        },
        { transaction: t },
      );

      if (payload.services && payload.services.length > 0) {
        const serviceRecords = payload.services.map((srv) =>
          this._buildServiceRecord(quoteRequest.id, srv),
        );
        await models.QuoteRequestService.bulkCreate(serviceRecords, { transaction: t });
      }

      if (payload.destinations && payload.destinations.length > 0) {
        const destinationRecords = payload.destinations.map((dest, idx) => ({
          quoteRequestId: quoteRequest.id,
          country: dest.country || 'Türkiye',
          city: dest.city,
          placeId: dest.placeId || null,
          arrivalDate: dest.arrivalDate || null,
          departureDate: dest.departureDate || null,
          orderIndex: Number.isInteger(dest.orderIndex) ? dest.orderIndex : idx,
        }));
        await models.QuoteDestination.bulkCreate(destinationRecords, { transaction: t });
      }

      await this._replaceTravelers(
        models,
        quoteRequest.id,
        payload.adultsCount,
        payload.childrenAges,
        t,
      );

      await models.QuoteStatusHistory.create(
        {
          quoteRequestId: quoteRequest.id,
          previousStatus: null,
          newStatus: 'draft',
          changedByUserId: owner.id,
          reason: 'Quote request draft created',
          metadata: {
            serviceCount: payload.services?.length || 0,
            destinationCount: payload.destinations?.length || 0,
          },
        },
        { transaction: t },
      );

      return quoteRequest;
    });

    return {
      isDuplicate: false,
      quoteRequest: await this.getQuoteRequest(result.id),
    };
  }

  /**
   * Phase B2: Updates an owned draft QuoteRequest safely in a transaction.
   * Omitted collections are preserved; service IDs are verified against parent request.
   */
  async updateQuoteRequestDraft(referenceOrId, { userId, payload }) {
    if (!userId) {
      throw new AuthError('Authentication required.', {
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
      });
    }

    const models = this._getModels();
    const sequelize = models.sequelize;

    const updatedId = await sequelize.transaction(async (t) => {
      const quoteRequest = await this._findByIdOrRef(models, referenceOrId, { transaction: t });
      if (!quoteRequest) {
        throw new NotFoundError(`Quote request "${referenceOrId}" not found.`);
      }

      if (Number(quoteRequest.travellerId) !== Number(userId)) {
        throw new AuthError('You do not have permission to modify this quote request.', {
          statusCode: 403,
          code: 'AUTH_FORBIDDEN',
        });
      }

      if (quoteRequest.status !== 'draft') {
        throw new ConflictError(
          `Only draft quote requests can be edited (current status: ${quoteRequest.status}).`,
        );
      }

      const masterFields = [
        'title',
        'overallStartDate',
        'overallEndDate',
        'totalDays',
        'adultsCount',
        'childrenCount',
        'childrenAges',
        'preferredCurrency',
        'estimatedBudget',
        'budgetCurrency',
        'specialRequirements',
        'contactName',
        'contactEmail',
        'contactPhone',
      ];

      for (const field of masterFields) {
        if (payload[field] !== undefined) {
          quoteRequest[field] = payload[field];
        }
      }
      await quoteRequest.save({ transaction: t });

      // Safe service removals (must belong to this quoteRequest)
      if (Array.isArray(payload.removeServiceIds) && payload.removeServiceIds.length > 0) {
        const existingToRemove = await models.QuoteRequestService.findAll({
          where: {
            id: { [Op.in]: payload.removeServiceIds },
            quoteRequestId: quoteRequest.id,
          },
          transaction: t,
        });
        if (existingToRemove.length !== payload.removeServiceIds.length) {
          throw new ValidationError(
            'One or more service IDs to remove do not belong to this quote request.',
          );
        }
        await models.QuoteRequestService.destroy({
          where: {
            id: { [Op.in]: payload.removeServiceIds },
            quoteRequestId: quoteRequest.id,
          },
          transaction: t,
        });
      }

      // Safe service additions / updates (existing IDs must belong to this quoteRequest)
      if (Array.isArray(payload.services)) {
        const toCreate = [];
        for (const srv of payload.services) {
          if (srv.id) {
            const existingRow = await models.QuoteRequestService.findOne({
              where: { id: srv.id, quoteRequestId: quoteRequest.id },
              transaction: t,
            });
            if (!existingRow) {
              throw new ValidationError(
                `Service #${srv.id} does not belong to this quote request.`,
              );
            }
            const patchData = this._buildServiceRecord(quoteRequest.id, srv);
            delete patchData.quoteRequestId;
            await existingRow.update(patchData, { transaction: t });
          } else {
            toCreate.push(this._buildServiceRecord(quoteRequest.id, srv));
          }
        }
        if (toCreate.length > 0) {
          await models.QuoteRequestService.bulkCreate(toCreate, { transaction: t });
        }
      }

      // Destinations: only replace when explicitly provided
      if (payload.destinations !== undefined) {
        await models.QuoteDestination.destroy({
          where: { quoteRequestId: quoteRequest.id },
          transaction: t,
        });
        if (payload.destinations.length > 0) {
          const destRecords = payload.destinations.map((dest, idx) => ({
            quoteRequestId: quoteRequest.id,
            country: dest.country || 'Türkiye',
            city: dest.city,
            placeId: dest.placeId || null,
            arrivalDate: dest.arrivalDate || null,
            departureDate: dest.departureDate || null,
            orderIndex: Number.isInteger(dest.orderIndex) ? dest.orderIndex : idx,
          }));
          await models.QuoteDestination.bulkCreate(destRecords, { transaction: t });
        }
      }

      // Travelers: only rebuild when demographic fields are updated
      if (
        payload.adultsCount !== undefined ||
        payload.childrenCount !== undefined ||
        payload.childrenAges !== undefined
      ) {
        await this._replaceTravelers(
          models,
          quoteRequest.id,
          quoteRequest.adultsCount,
          quoteRequest.childrenAges,
          t,
        );
      }

      return quoteRequest.id;
    });

    return this.getQuoteRequest(updatedId);
  }

  /**
   * Phase B2: Validates and submits an owned draft QuoteRequest (draft -> submitted).
   */
  async submitQuoteRequestDraft(referenceOrId, { userId, idempotencyKey = null }) {
    if (!userId) {
      throw new AuthError('Authentication required.', {
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
      });
    }

    const models = this._getModels();
    const sequelize = models.sequelize;

    const outcome = await sequelize.transaction(async (t) => {
      const quoteRequest = await this._findByIdOrRef(models, referenceOrId, {
        include: [
          { model: models.QuoteRequestService, as: 'services' },
          { model: models.QuoteDestination, as: 'destinations' },
          { model: models.QuoteTraveler, as: 'travelers' },
        ],
        transaction: t,
      });

      if (!quoteRequest) {
        throw new NotFoundError(`Quote request "${referenceOrId}" not found.`);
      }

      if (Number(quoteRequest.travellerId) !== Number(userId)) {
        throw new AuthError('You do not have permission to submit this quote request.', {
          statusCode: 403,
          code: 'AUTH_FORBIDDEN',
        });
      }

      if (quoteRequest.status !== 'draft') {
        if (
          idempotencyKey &&
          quoteRequest.idempotencyKey &&
          quoteRequest.idempotencyKey === idempotencyKey &&
          quoteRequest.status === 'submitted'
        ) {
          return { isDuplicate: true, id: quoteRequest.id };
        }
        throw new ConflictError(
          `Quote request is already in "${quoteRequest.status}" status and cannot be submitted again.`,
        );
      }

      // Validate full submission completeness against B2 business rules
      const plain =
        typeof quoteRequest.get === 'function' ? quoteRequest.get({ plain: true }) : quoteRequest;

      const validated = validateQuoteRequestPayload({
        title: plain.title,
        overallStartDate: plain.overallStartDate,
        overallEndDate: plain.overallEndDate,
        totalDays: plain.totalDays,
        adultsCount: plain.adultsCount,
        childrenCount: plain.childrenCount,
        childrenAges: plain.childrenAges || [],
        preferredCurrency: plain.preferredCurrency,
        estimatedBudget: plain.estimatedBudget,
        budgetCurrency: plain.budgetCurrency,
        specialRequirements: plain.specialRequirements || '',
        contactName: plain.contactName,
        contactEmail: plain.contactEmail,
        contactPhone: plain.contactPhone,
        destinations: (plain.destinations || []).map((d) => ({
          country: d.country,
          city: d.city,
          placeId: d.placeId,
          arrivalDate: d.arrivalDate,
          departureDate: d.departureDate,
          orderIndex: d.orderIndex,
        })),
        services: (plain.services || []).map((s) => ({
          serviceType: s.serviceType,
          serviceId: s.serviceId,
          startDate: s.startDate,
          endDate: s.endDate,
          durationDays: s.durationDays,
          destinationCity: s.destinationCity,
          passengerCount: s.passengerCount,
          serviceData: s.serviceData || {},
          specialRequests: s.specialRequests || '',
        })),
      });

      if (!quoteRequest.travelRequestId) {
        const bridgedId = await this._bridgeTravelRequest(models, {
          effectiveTravellerId: quoteRequest.travellerId,
          referenceNo: quoteRequest.referenceNo,
          defaultTitle: quoteRequest.title || this._buildDefaultTitle(validated),
          payload: validated,
          transaction: t,
        });
        if (bridgedId) {
          quoteRequest.travelRequestId = bridgedId;
        }
      }

      quoteRequest.status = 'submitted';
      quoteRequest.submittedAt = new Date();
      if (idempotencyKey && !quoteRequest.idempotencyKey) {
        quoteRequest.idempotencyKey = idempotencyKey;
      }
      await quoteRequest.save({ transaction: t });

      await models.QuoteStatusHistory.create(
        {
          quoteRequestId: quoteRequest.id,
          previousStatus: 'draft',
          newStatus: 'submitted',
          changedByUserId: userId,
          reason: 'Draft quote request submitted by traveller',
          metadata: {
            serviceCount: validated.services.length,
            destinationCount: validated.destinations.length,
          },
        },
        { transaction: t },
      );

      return { isDuplicate: false, id: quoteRequest.id, travelRequestId: quoteRequest.travelRequestId };
    });

    if (!outcome.isDuplicate) {
      await this._triggerAgencyMatchingAndNotify(outcome.travelRequestId, outcome.id);
    }

    return {
      isDuplicate: outcome.isDuplicate,
      quoteRequest: await this.getQuoteRequest(outcome.id),
    };
  }

  /**
   * Retrieves a quote request by ID or reference number with full associations
   */
  async getQuoteRequest(referenceOrId) {
    const models = this._getModels();
    const refStr = String(referenceOrId || '').trim();
    const isId = /^\d+$/.test(refStr);

    const where = isId ? { id: Number(refStr) } : { reference_no: refStr };

    const quoteRequest = await models.QuoteRequest.findOne({
      where,
      include: [
        {
          model: models.QuoteRequestService,
          as: 'services',
          include: [{ model: models.TravelService, as: 'travelService' }],
        },
        {
          model: models.QuoteDestination,
          as: 'destinations',
        },
        {
          model: models.QuoteTraveler,
          as: 'travelers',
        },
        {
          model: models.QuoteStatusHistory,
          as: 'statusHistory',
        },
        {
          model: models.User,
          as: 'traveller',
          attributes: ['id', 'name', 'email'],
        },
        {
          model: models.QuoteAssignment,
          as: 'assignments',
          include: [
            {
              model: models.AgencyProfile,
              as: 'partner',
              attributes: [
                'id',
                'agencyName',
                'contactPerson',
                'phone',
                'businessEmail',
                'city',
                'country',
                'status',
              ],
            },
            ...(models.QuoteAssignmentService
              ? [{ model: models.QuoteAssignmentService, as: 'serviceLinks' }]
              : []),
          ],
        },
        {
          model: models.Quotation,
          as: 'quoteRequestQuotations',
          include: [
            { model: models.QuotationItem, as: 'items' },
            { model: models.AgencyProfile, as: 'agency' },
            { model: models.Attachment, as: 'attachments' },
          ],
        },
      ],
      order: [
        [{ model: models.QuoteDestination, as: 'destinations' }, 'order_index', 'ASC'],
        [{ model: models.QuoteStatusHistory, as: 'statusHistory' }, 'id', 'ASC'],
      ],
    });

    if (!quoteRequest) {
      throw new NotFoundError(`Quote request "${referenceOrId}" not found.`);
    }

    return quoteRequest;
  }

  /**
   * Role- and ownership-scoped quote request retrieval for non-admin lookup endpoint.
   * Prevents sequential numeric ID enumeration and strips excessive traveller/partner PII.
   */
  async getAuthorizedQuoteRequest(referenceOrId, actor, { findAgencyProfileByUserId = null } = {}) {
    if (!actor || !actor.id) {
      throw new AuthError('Authentication required.', {
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
      });
    }

    const refStr = String(referenceOrId || '').trim();
    const isNumericId = /^\d+$/.test(refStr);

    if (actor.role !== 'admin' && isNumericId) {
      throw new AuthError(
        'Sequential numeric IDs are not permitted on this endpoint. Use a quote reference number.',
        {
          statusCode: 403,
          code: 'AUTH_FORBIDDEN',
        },
      );
    }

    const quoteRequest = await this.getQuoteRequest(refStr);
    const plain =
      typeof quoteRequest.get === 'function' ? quoteRequest.get({ plain: true }) : quoteRequest;

    if (actor.role === 'admin') {
      return plain;
    }

    if (actor.role === 'traveller') {
      if (Number(plain.travellerId) !== Number(actor.id)) {
        throw new AuthError('You do not have permission to access this quote request.', {
          statusCode: 403,
          code: 'AUTH_FORBIDDEN',
        });
      }

      // Minimize partner PII exposed to travellers before acceptance
      return {
        ...plain,
        assignments: (plain.assignments || []).map((a) => ({
          ...a,
          partner: a.partner
            ? {
                id: a.partner.id,
                agencyName: a.partner.agencyName,
                city: a.partner.city,
                country: a.partner.country,
                status: a.partner.status,
              }
            : null,
        })),
        quoteRequestQuotations: (plain.quoteRequestQuotations || [])
          .filter((q) => q.status !== 'draft')
          .map((q) => ({
            ...q,
            agency: q.agency
              ? {
                  id: q.agency.id,
                  agencyName: q.agency.agencyName,
                  city: q.agency.city,
                  country: q.agency.country,
                }
              : null,
          })),
      };
    }

    if (actor.role === 'agency') {
      const agencyProfile = findAgencyProfileByUserId
        ? await findAgencyProfileByUserId(actor.id)
        : await this._getModels().AgencyProfile.findOne({
            where: { userId: actor.id },
            attributes: ['id'],
          });

      const myAssignments = agencyProfile
        ? (plain.assignments || []).filter((a) => Number(a.partnerId) === Number(agencyProfile.id))
        : [];

      if (myAssignments.length === 0) {
        throw new AuthError('You are not assigned to this quote request.', {
          statusCode: 403,
          code: 'AUTH_FORBIDDEN',
        });
      }

      // Scope strictly to own assignment/services/quotations and omit excessive traveller contact PII
      const allowedServiceIds = new Set();
      for (const a of myAssignments) {
        for (const link of a.serviceLinks || []) {
          if (link.quoteRequestServiceId) allowedServiceIds.add(Number(link.quoteRequestServiceId));
        }
        for (const srv of a.assignedServices || []) {
          if (srv.id) allowedServiceIds.add(Number(srv.id));
        }
      }
      const { contactEmail: _ce, contactPhone: _cp, traveller: _tr, ...safeFields } = plain;
      return {
        ...safeFields,
        services: (plain.services || []).filter((s) => allowedServiceIds.has(Number(s.id))),
        traveller: plain.traveller ? { id: plain.traveller.id, name: plain.traveller.name } : null,
        assignments: myAssignments,
        quoteRequestQuotations: (plain.quoteRequestQuotations || []).filter(
          (q) => Number(q.agencyId) === Number(agencyProfile.id),
        ),
      };
    }

    throw new AuthError('You do not have permission to access this quote request.', {
      statusCode: 403,
      code: 'AUTH_FORBIDDEN',
    });
  }

  /**
   * Lists quote requests for a specific authenticated traveller
   */
  async listTravellerQuoteRequests(userId) {
    if (!userId) return [];
    const models = this._getModels();
    return models.QuoteRequest.findAll({
      where: { traveller_id: userId },
      include: [
        { model: models.QuoteRequestService, as: 'services' },
        { model: models.QuoteDestination, as: 'destinations' },
      ],
      order: [['created_at', 'DESC']],
    });
  }

  /**
   * Admin: List quote requests with filtering and pagination
   */
  async listAdminQuoteRequests(query = {}) {
    const models = this._getModels();
    const page = Math.max(1, parseInt(query.page || '1', 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(query.pageSize || query.limit || '20', 10)));
    const offset = (page - 1) * pageSize;

    const where = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.search) {
      const s = `%${query.search.trim()}%`;
      where[Op.or] = [
        { reference_no: { [Op.like]: s } },
        { contact_name: { [Op.like]: s } },
        { contact_email: { [Op.like]: s } },
        { title: { [Op.like]: s } },
      ];
    }

    const { count, rows } = await models.QuoteRequest.findAndCountAll({
      where,
      include: [
        { model: models.QuoteRequestService, as: 'services' },
        { model: models.QuoteDestination, as: 'destinations' },
        {
          model: models.User,
          as: 'traveller',
          attributes: ['id', 'name', 'email'],
        },
        {
          model: models.QuoteAssignment,
          as: 'assignments',
          include: [
            {
              model: models.AgencyProfile,
              as: 'partner',
              attributes: [
                'id',
                'agencyName',
                'contactPerson',
                'phone',
                'businessEmail',
                'city',
                'country',
                'status',
              ],
            },
            ...(models.QuoteAssignmentService
              ? [{ model: models.QuoteAssignmentService, as: 'serviceLinks' }]
              : []),
          ],
        },
        {
          model: models.Quotation,
          as: 'quoteRequestQuotations',
          include: [
            { model: models.QuotationItem, as: 'items' },
            { model: models.AgencyProfile, as: 'agency' },
            { model: models.Attachment, as: 'attachments' },
          ],
        },
      ],
      order: [['created_at', 'DESC']],
      limit: pageSize,
      offset,
      distinct: true,
    });

    const totalPages = Math.max(1, Math.ceil(count / pageSize));
    return {
      items: rows,
      total: count,
      page,
      pageSize,
      totalPages,
      pagination: {
        page,
        pageSize,
        total: count,
        totalItems: count,
        totalPages,
      },
    };
  }

  /**
   * Admin: Update status of a quote request with B1/B2 lifecycle safeguards
   */
  async updateQuoteRequestStatus(id, { newStatus, reason = '', actorUserId = null }) {
    if (!QUOTE_REQUEST_STATUSES.includes(newStatus)) {
      throw new ValidationError(
        `Invalid quote request status "${newStatus}". Supported: ${QUOTE_REQUEST_STATUSES.join(', ')}`,
      );
    }

    const models = this._getModels();
    const quoteRequest = await models.QuoteRequest.findByPk(id);
    if (!quoteRequest) {
      throw new NotFoundError(`Quote request #${id} not found.`);
    }

    const previousStatus = quoteRequest.status;
    if (previousStatus !== 'draft' && newStatus === 'draft') {
      throw new ConflictError('A submitted or active quote request cannot be reverted to draft.');
    }
    if (newStatus === 'booking_handoff' && previousStatus !== 'booking_handoff') {
      throw new ConflictError(
        'Quote request cannot transition to booking_handoff via arbitrary status modification; use booking handoff.',
      );
    }

    quoteRequest.status = newStatus;
    if (newStatus === 'submitted' && !quoteRequest.submittedAt) {
      quoteRequest.submittedAt = new Date();
    }
    if (newStatus === 'closed' && !quoteRequest.closedAt) {
      quoteRequest.closedAt = new Date();
    }
    await quoteRequest.save();

    let safeUserId = actorUserId;
    if (safeUserId) {
      const userExists = await models.User.findByPk(safeUserId);
      if (!userExists) {
        safeUserId = null;
      }
    }

    await models.QuoteStatusHistory.create({
      quoteRequestId: quoteRequest.id,
      previousStatus,
      newStatus,
      changedByUserId: safeUserId,
      reason,
      metadata: {},
    });

    return this.getQuoteRequest(quoteRequest.id);
  }

  /**
   * Allows the owning traveller to permanently hard-delete a quote request
   * (draft, submitted, or cancelled) as long as it has not been booked/completed.
   */
  async deleteOrCancelTravellerQuoteRequest(referenceOrId, userId) {
    const models = this._getModels();
    const isNumeric = /^\d+$/.test(String(referenceOrId));
    const where = isNumeric
      ? { id: Number(referenceOrId) }
      : { referenceNo: String(referenceOrId).trim() };

    const quoteRequest = await models.QuoteRequest.findOne({ where });
    if (!quoteRequest) {
      throw new NotFoundError('Quote request not found.');
    }

    if (!quoteRequest.travellerId || Number(quoteRequest.travellerId) !== Number(userId)) {
      throw new AuthError('You are not authorized to modify this quote request.', {
        statusCode: 403,
        code: 'AUTH_FORBIDDEN',
      });
    }

    if (['booking_handoff', 'accepted', 'completed'].includes(quoteRequest.status)) {
      throw new ConflictError(
        'Cannot delete a quote request that has already moved to booking handoff or completion.',
      );
    }

    // Protect any quote request linked to an active booking record
    if (models.Booking?.count) {
      const bookingCount = await models.Booking.count({
        where: { quoteRequestId: quoteRequest.id },
      }).catch(() => 0);
      if (bookingCount > 0) {
        throw new ConflictError(
          'Cannot delete a quote request that has an associated booking record.',
        );
      }
    }

    const runDelete = async (transaction) => {
      const opts = transaction ? { transaction } : {};
      if (models.QuoteAssignment?.destroy) {
        await models.QuoteAssignment.destroy({ where: { quoteRequestId: quoteRequest.id }, ...opts });
      }
      if (models.QuoteRequestService?.destroy) {
        await models.QuoteRequestService.destroy({ where: { quoteRequestId: quoteRequest.id }, ...opts });
      }
      if (models.QuoteStatusHistory?.destroy) {
        await models.QuoteStatusHistory.destroy({ where: { quoteRequestId: quoteRequest.id }, ...opts });
      }
      await quoteRequest.destroy(opts);
    };

    const sequelize = models.QuoteRequest?.sequelize;
    if (sequelize && typeof sequelize.transaction === 'function') {
      await sequelize.transaction(async (t) => runDelete(t));
    } else {
      await runDelete(null);
    }

    return {
      deleted: true,
      cancelled: false,
      hardDeleted: true,
      referenceNo: quoteRequest.referenceNo,
    };
  }
}

export const quoteRequestService = new QuoteRequestService();
