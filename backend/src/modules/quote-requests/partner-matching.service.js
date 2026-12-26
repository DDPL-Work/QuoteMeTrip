/**
 * Partner Matching and Service-Scoped Assignment Service (Phase 3 & Phase B4).
 *
 * Evaluates partner eligibility (approval, active user, accepting requests,
 * active membership, service capabilities, destination coverage) per service,
 * persists service-scoped QuoteAssignment + QuoteAssignmentService records
 * transactionally, and enforces service-level scope isolation on agency retrieval.
 */
import { Op } from 'sequelize';
import { initModels } from '../../db/models/index.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import {
  NOTIFICATION_EVENTS,
  emitNotificationEvent,
} from '../notifications/notification-events.js';
import { normalizeLocationText } from '../agency-matching/matching.service.js';

const ASSIGNABLE_REQUEST_STATUSES = [
  'submitted',
  'under_review',
  'partner_assigned',
  'waiting_for_offers',
  'offers_ready',
  'matching',
  'quoted',
];

const DEFAULT_FULL_CAPABILITIES = [
  'full_package',
  'hotel',
  'vehicle',
  'driver',
  'guide',
  'blue_cruise',
];

export function doesPartnerSupportService(effectiveCaps, serviceType) {
  const normalized = String(serviceType || '')
    .toLowerCase()
    .trim();
  if (normalized === 'blue_cruise') {
    return effectiveCaps.has('blue_cruise');
  }
  if (normalized === 'hotel_reservation' || normalized === 'hotel_only') {
    return effectiveCaps.has('hotel') || effectiveCaps.has('full_package');
  }
  if (normalized === 'vehicle_with_driver' || normalized === 'vehicle_driver') {
    return (
      (effectiveCaps.has('vehicle') && effectiveCaps.has('driver')) ||
      effectiveCaps.has('full_package')
    );
  }
  if (normalized === 'guide_activities') {
    return effectiveCaps.has('guide') || effectiveCaps.has('full_package');
  }
  if (normalized === 'airport_transfer') {
    return (
      (effectiveCaps.has('vehicle') && effectiveCaps.has('driver')) ||
      effectiveCaps.has('full_package')
    );
  }
  if (normalized === 'full_turkey_package' || normalized === 'full_package') {
    return effectiveCaps.has('full_package');
  }
  return effectiveCaps.has('full_package');
}

export function getEffectiveCapabilities(agency) {
  const enabledCaps = new Set(
    (agency?.capabilities || []).filter((c) => c.isEnabled !== false).map((c) => c.serviceType),
  );
  return enabledCaps.size > 0 ? enabledCaps : new Set(DEFAULT_FULL_CAPABILITIES);
}

export function getAgencyCoverages(agency) {
  const rawCoverages = (agency?.coverages || [])
    .map((c) => normalizeLocationText(c.locationName))
    .filter(Boolean);
  const fallbackCoverages = [agency?.city, agency?.country]
    .filter(Boolean)
    .map((l) => normalizeLocationText(l))
    .filter(Boolean);
  return rawCoverages.length > 0 ? rawCoverages : fallbackCoverages;
}

function matchesDestination(agencyCoverages, destCity) {
  if (!destCity) return true;
  const target = normalizeLocationText(destCity);
  if (!target) return true;
  return agencyCoverages.some(
    (cov) => target.includes(cov) || cov.includes(target) || cov === 'turkey',
  );
}

/**
 * Strips unassigned services and excessive traveller PII from an agency-facing
 * QuoteRequest object using the assignment's QuoteAssignmentService links.
 */
export function scopeQuoteRequestToAssignment(quoteRequestPlain, assignmentPlain) {
  if (!quoteRequestPlain) return null;
  const plain =
    typeof quoteRequestPlain.get === 'function'
      ? quoteRequestPlain.get({ plain: true })
      : { ...quoteRequestPlain };

  const assignObj =
    assignmentPlain && typeof assignmentPlain.get === 'function'
      ? assignmentPlain.get({ plain: true })
      : assignmentPlain || {};

  const linkedIds = new Set();
  for (const link of assignObj.serviceLinks || []) {
    if (link.quoteRequestServiceId) linkedIds.add(Number(link.quoteRequestServiceId));
  }
  for (const srv of assignObj.assignedServices || []) {
    if (srv.id) linkedIds.add(Number(srv.id));
  }

  const allServices = Array.isArray(plain.services) ? plain.services : [];
  const scopedServices = allServices.filter((s) => linkedIds.has(Number(s.id)));

  const { contactEmail: _ce, contactPhone: _cp, traveller: _tr, ...safeFields } = plain;
  return {
    ...safeFields,
    traveller: plain.traveller ? { id: plain.traveller.id, name: plain.traveller.name } : null,
    services: scopedServices,
    assignedServiceIds: Array.from(linkedIds),
  };
}

export class PartnerMatchingService {
  /**
   * Evaluates a single candidate agency against persisted QuoteRequest services and destinations.
   */
  static evaluatePartnerForRequest(
    agency,
    quoteRequest,
    { now = new Date(), activeAssignmentsCount = 0, isAlreadyAssigned = false } = {},
  ) {
    const reasons = [];
    let score = 100;

    const isApproved = agency.status === 'approved';
    const isUserActive = agency.user?.status === 'active';
    const isAccepting = agency.isAcceptingRequests !== false;

    if (!isApproved) {
      reasons.push(`Agency status is "${agency.status}" (must be approved)`);
      score -= 100;
    }
    if (!isUserActive) {
      reasons.push('Agency user account is not active');
      score -= 100;
    }
    if (!isAccepting) {
      reasons.push('Agency is currently not accepting new quote requests');
      score -= 100;
    }

    const hasActiveMembership = (agency.memberships || []).some((m) => {
      if (m.status !== 'active') return false;
      const s = new Date(m.startsAt);
      if (s > now) return false;
      if (m.endsAt && new Date(m.endsAt) <= now) return false;
      return true;
    });

    if (!hasActiveMembership) {
      reasons.push('No active subscription membership');
      score -= 40;
    }

    const effectiveCaps = getEffectiveCapabilities(agency);
    const agencyCoverages = getAgencyCoverages(agency);

    const requestServices = quoteRequest.services || [];
    const requestDestinations = (quoteRequest.destinations || [])
      .map((d) => (d.city || d.cityName || '').toLowerCase().trim())
      .filter(Boolean);

    const matchedServices = [];
    const missingServices = [];
    const matchedServiceIds = [];
    const unmatchedServiceIds = [];
    const serviceMatches = [];

    for (const srv of requestServices) {
      const hasCap = doesPartnerSupportService(effectiveCaps, srv.serviceType);
      const serviceDest = srv.destinationCity ? String(srv.destinationCity).trim() : null;
      const destOk = serviceDest
        ? matchesDestination(agencyCoverages, serviceDest)
        : requestDestinations.length === 0 ||
          requestDestinations.some((d) => matchesDestination(agencyCoverages, d));

      const serviceEligible =
        isApproved && isUserActive && isAccepting && hasActiveMembership && hasCap && destOk;

      serviceMatches.push({
        serviceId: srv.id,
        serviceType: srv.serviceType,
        destinationCity: serviceDest,
        isServiceMatch: hasCap,
        isDestinationMatch: destOk,
        isEligible: serviceEligible,
      });

      if (hasCap) {
        matchedServices.push(srv.serviceType);
      } else {
        missingServices.push(srv.serviceType);
      }

      if (hasCap && destOk) {
        matchedServiceIds.push(srv.id);
      } else {
        unmatchedServiceIds.push(srv.id);
      }
    }

    if (missingServices.length > 0) {
      score -= Math.round((missingServices.length / Math.max(1, requestServices.length)) * 30);
      reasons.push(`Missing capabilities for: ${missingServices.join(', ')}`);
    }

    const matchedDestinations = [];
    if (requestDestinations.length > 0) {
      for (const dest of requestDestinations) {
        if (matchesDestination(agencyCoverages, dest)) {
          matchedDestinations.push(dest);
        }
      }
      if (matchedDestinations.length === 0 && agencyCoverages.length > 0) {
        score -= 25;
        reasons.push('No direct destination coverage match');
      }
    }

    if (activeAssignmentsCount >= 10) {
      score -= 10;
      reasons.push(`High active workload (${activeAssignmentsCount} open requests)`);
    }

    const finalScore = Math.max(0, Math.min(100, score));
    const hasAtLeastOneMatch = requestServices.length === 0 || matchedServiceIds.length > 0;
    const isEligible =
      isApproved &&
      isUserActive &&
      isAccepting &&
      hasActiveMembership &&
      hasAtLeastOneMatch &&
      finalScore >= 50;

    return {
      partnerId: agency.id,
      agencyName: agency.agencyName,
      contactPerson: agency.contactPerson,
      city: agency.city,
      country: agency.country,
      isAcceptingRequests: isAccepting,
      matchScore: finalScore,
      isEligible,
      isAlreadyAssigned,
      activeWorkload: activeAssignmentsCount,
      matchedServices,
      missingServices,
      matchedServiceIds,
      unmatchedServiceIds,
      serviceMatches,
      matchedDestinations,
      reasons: reasons.length > 0 ? reasons : ['All requirements fully satisfied'],
    };
  }

  /**
   * Evaluates all candidate partner agencies against a persisted QuoteRequest
   * and returns service-level matching results without exposing Traveller PII.
   */
  static async getSuggestionsForRequest(quoteRequestId, { modelsProvider = initModels } = {}) {
    const models = modelsProvider();
    const quoteRequest = await models.QuoteRequest.findByPk(quoteRequestId, {
      include: [
        { model: models.QuoteRequestService, as: 'services' },
        { model: models.QuoteDestination, as: 'destinations' },
        { model: models.QuoteAssignment, as: 'assignments' },
      ],
    });

    if (!quoteRequest) {
      throw new NotFoundError('Quote request not found.');
    }

    if (quoteRequest.status === 'draft') {
      throw new ValidationError('Cannot match partners for a draft quote request.');
    }

    const agencies = await models.AgencyProfile.findAll({
      where: { status: 'approved' },
      include: [
        {
          model: models.User,
          as: 'user',
          where: { status: 'active', role: 'agency' },
        },
        { model: models.AgencyCapability, as: 'capabilities' },
        { model: models.AgencyCoverage, as: 'coverages' },
        { model: models.AgencyMembership, as: 'memberships' },
      ],
    });

    const assignedPartnerIds = new Set((quoteRequest.assignments || []).map((a) => a.partnerId));

    const suggestions = [];
    const now = new Date();

    for (const agency of agencies) {
      if (agency.isAcceptingRequests === false) {
        continue;
      }

      const activeAssignmentsCount = await models.QuoteAssignment.count({
        where: {
          partnerId: agency.id,
          status: { [Op.in]: ['assigned', 'accepted'] },
        },
      });

      const evaluation = PartnerMatchingService.evaluatePartnerForRequest(agency, quoteRequest, {
        now,
        activeAssignmentsCount,
        isAlreadyAssigned: assignedPartnerIds.has(agency.id),
      });

      suggestions.push(evaluation);
    }

    suggestions.sort((a, b) => {
      if (a.isAlreadyAssigned !== b.isAlreadyAssigned) {
        return a.isAlreadyAssigned ? 1 : -1;
      }
      if (a.isEligible !== b.isEligible) {
        return a.isEligible ? -1 : 1;
      }
      return b.matchScore - a.matchScore;
    });

    return {
      quoteRequestId: quoteRequest.id,
      referenceNo: quoteRequest.referenceNo,
      totalPartnersEvaluated: suggestions.length,
      suggestions,
    };
  }

  /**
   * Assigns one or more partners to specific QuoteRequestService records atomically.
   * Supports both B4 `assignments: [{ partnerId, serviceIds }]` and legacy `{ partnerIds, serviceIds? }`.
   */
  static async assignPartners(
    quoteRequestId,
    {
      partnerIds = [],
      serviceIds = undefined,
      assignments = undefined,
      deadlineAt = null,
      notes = '',
    },
    adminUserId,
    { modelsProvider = initModels } = {},
  ) {
    const models = modelsProvider();
    const sequelize = models.sequelize;

    // Normalize assignment specs
    let specs = [];
    const isExplicitServiceScoped = Array.isArray(assignments) || serviceIds !== undefined;

    if (Array.isArray(assignments)) {
      if (assignments.length === 0) {
        throw new ValidationError('At least one assignment specification is required.');
      }
      specs = assignments.map((item) => ({
        partnerId: Number(item?.partnerId),
        serviceIds: item?.serviceIds,
        deadlineAt: item?.deadlineAt ?? deadlineAt,
        notes: item?.notes ?? notes,
      }));
    } else {
      if (!Array.isArray(partnerIds) || partnerIds.length === 0) {
        throw new ValidationError('At least one partnerId must be specified.');
      }
      specs = partnerIds.map((pid) => ({
        partnerId: Number(pid),
        serviceIds,
        deadlineAt,
        notes,
      }));
    }

    const seenPartners = new Set();
    for (const spec of specs) {
      if (!Number.isInteger(spec.partnerId) || spec.partnerId < 1) {
        throw new ValidationError('Every partnerId must be a positive integer.');
      }
      if (seenPartners.has(spec.partnerId)) {
        throw new ValidationError(`Duplicate partnerId ${spec.partnerId} in assignment payload.`);
      }
      seenPartners.add(spec.partnerId);

      if (isExplicitServiceScoped) {
        if (!Array.isArray(spec.serviceIds) || spec.serviceIds.length === 0) {
          throw new ValidationError(
            `Partner #${spec.partnerId} must be assigned at least one serviceId.`,
          );
        }
        const seenSrv = new Set();
        for (const rawSid of spec.serviceIds) {
          const sid = Number(rawSid);
          if (!Number.isInteger(sid) || sid < 1) {
            throw new ValidationError(`Invalid serviceId "${rawSid}".`);
          }
          if (seenSrv.has(sid)) {
            throw new ValidationError(`Duplicate serviceId ${sid} for partner #${spec.partnerId}.`);
          }
          seenSrv.add(sid);
        }
      }
    }

    const createdAssignments = await sequelize.transaction(async (t) => {
      const quoteRequest = await models.QuoteRequest.findByPk(quoteRequestId, {
        include: [
          { model: models.QuoteRequestService, as: 'services' },
          { model: models.QuoteDestination, as: 'destinations' },
        ],
        transaction: t,
      });

      if (!quoteRequest) {
        throw new NotFoundError('Quote request not found.');
      }

      if (quoteRequest.status === 'draft') {
        throw new ValidationError('Cannot assign partners to a draft quote request.');
      }
      if (!ASSIGNABLE_REQUEST_STATUSES.includes(quoteRequest.status)) {
        throw new ValidationError(
          `Quote request in status "${quoteRequest.status}" is not accepting partner assignments.`,
        );
      }

      const persistedServices = quoteRequest.services || [];
      const serviceById = new Map(persistedServices.map((s) => [Number(s.id), s]));

      if (isExplicitServiceScoped && persistedServices.length === 0) {
        throw new ValidationError('Quote request has no persisted services to assign.');
      }

      const results = [];

      for (const spec of specs) {
        const partner = await models.AgencyProfile.findByPk(spec.partnerId, {
          include: [
            { model: models.User, as: 'user' },
            { model: models.AgencyCapability, as: 'capabilities' },
          ],
          transaction: t,
        });

        if (!partner) {
          throw new NotFoundError(`Partner agency #${spec.partnerId} not found.`);
        }

        if (partner.status !== 'approved' || partner.user?.status !== 'active') {
          throw new ValidationError(`Partner ${partner.agencyName} is not active and approved.`);
        }

        if (partner.isAcceptingRequests === false) {
          throw new ValidationError(
            `Partner ${partner.agencyName} is not accepting quote requests.`,
          );
        }

        const effectiveCaps = getEffectiveCapabilities(partner);
        let targetServiceIds = [];

        if (isExplicitServiceScoped) {
          for (const rawSid of spec.serviceIds) {
            const sid = Number(rawSid);
            const srv = serviceById.get(sid);
            if (!srv || Number(srv.quoteRequestId) !== Number(quoteRequest.id)) {
              throw new ValidationError(
                `Service #${sid} does not belong to quote request #${quoteRequest.id}.`,
              );
            }
            if (!doesPartnerSupportService(effectiveCaps, srv.serviceType)) {
              throw new ValidationError(
                `Partner ${partner.agencyName} does not support service type "${srv.serviceType}".`,
              );
            }
            targetServiceIds.push(sid);
          }
        } else {
          // Legacy partnerIds-only call: attach all persisted services of the request
          targetServiceIds = persistedServices.map((s) => Number(s.id));
        }

        const effectiveDeadline = spec.deadlineAt
          ? new Date(spec.deadlineAt)
          : new Date(Date.now() + 48 * 3600 * 1000);

        const [assignment, created] = await models.QuoteAssignment.findOrCreate({
          where: {
            quoteRequestId: quoteRequest.id,
            partnerId: partner.id,
          },
          defaults: {
            travelRequestId: quoteRequest.travelRequestId || null,
            status: 'assigned',
            assignedBy: adminUserId,
            assignedAt: new Date(),
            deadlineAt: effectiveDeadline,
            notes: spec.notes || null,
          },
          transaction: t,
        });

        if (!created && assignment.status === 'declined') {
          await assignment.update(
            {
              status: 'assigned',
              assignedBy: adminUserId,
              assignedAt: new Date(),
              respondedAt: null,
              declineReason: null,
              deadlineAt: effectiveDeadline,
              notes: spec.notes || assignment.notes,
            },
            { transaction: t },
          );
        }

        // Sync service-scope join links in quote_assignment_services
        if (targetServiceIds.length > 0 && models.QuoteAssignmentService) {
          for (const sid of targetServiceIds) {
            await models.QuoteAssignmentService.findOrCreate({
              where: {
                quoteAssignmentId: assignment.id,
                quoteRequestServiceId: sid,
              },
              defaults: {
                quoteAssignmentId: assignment.id,
                quoteRequestServiceId: sid,
              },
              transaction: t,
            });
          }
        }

        if (quoteRequest.travelRequestId) {
          await models.TravelRequestAgency.findOrCreate({
            where: {
              travelRequestId: quoteRequest.travelRequestId,
              agencyId: partner.id,
            },
            defaults: {
              matchStatus: 'matched',
              matchedAt: new Date(),
            },
            transaction: t,
          });
        }

        if (quoteRequest.status === 'submitted' || quoteRequest.status === 'under_review') {
          await quoteRequest.update({ status: 'partner_assigned' }, { transaction: t });
        }

        results.push({
          assignment,
          partner,
          quoteRequest,
          effectiveDeadline,
          assignedServiceIds: targetServiceIds,
        });
      }

      return results;
    });

    for (const item of createdAssignments) {
      emitNotificationEvent(NOTIFICATION_EVENTS.PARTNER_ASSIGNED || 'PARTNER_ASSIGNED', {
        assignmentId: item.assignment.id,
        quoteRequestId: item.quoteRequest.id,
        referenceNo: item.quoteRequest.referenceNo,
        partnerId: item.partner.id,
        partnerEmail: item.partner.businessEmail || item.partner.user?.email,
        partnerName: item.partner.agencyName,
        customerName: item.quoteRequest.contactName,
        destination:
          item.quoteRequest.destinations?.[0]?.city ||
          item.quoteRequest.destinations?.[0]?.cityName ||
          'Türkiye',
        deadlineAt: item.effectiveDeadline.toISOString(),
        assignedServiceIds: item.assignedServiceIds,
      });
    }

    return {
      success: true,
      quoteRequestId: Number(quoteRequestId),
      assignedCount: createdAssignments.length,
      assignments: createdAssignments.map((i) => i.assignment),
    };
  }

  /**
   * Removes an existing partner assignment.
   */
  static async removeAssignment(
    quoteRequestId,
    partnerId,
    _adminUserId,
    { modelsProvider = initModels } = {},
  ) {
    const models = modelsProvider();
    const assignment = await models.QuoteAssignment.findOne({
      where: { quoteRequestId, partnerId },
    });

    if (!assignment) {
      throw new NotFoundError('Assignment not found for this partner.');
    }

    if (assignment.status === 'accepted' || assignment.status === 'quotation_submitted') {
      throw new ValidationError(`Cannot remove assignment in status '${assignment.status}'.`);
    }

    await assignment.destroy();
    return { success: true, message: 'Partner assignment removed successfully.' };
  }

  /**
   * Admin: Lists all assignments (with scoped services) for a quote request.
   */
  static async listAssignments(quoteRequestId, { modelsProvider = initModels } = {}) {
    const models = modelsProvider();
    return models.QuoteAssignment.findAll({
      where: { quoteRequestId },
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
        {
          model: models.User,
          as: 'assigner',
          attributes: ['id', 'name', 'email'],
        },
        ...(models.QuoteAssignmentService
          ? [
              { model: models.QuoteAssignmentService, as: 'serviceLinks' },
              { model: models.QuoteRequestService, as: 'assignedServices' },
            ]
          : []),
      ],
      order: [['assignedAt', 'DESC']],
    });
  }

  /**
   * Partner dashboard: Lists quote requests assigned to the authenticated partner,
   * strictly filtering each request's services to the partner's QuoteAssignmentService scope.
   */
  static async listAgencyAssignments(
    agencyId,
    { status = '', page = 1, limit = 15 } = {},
    { modelsProvider = initModels } = {},
  ) {
    const models = modelsProvider();
    const where = { partnerId: agencyId };

    if (status && status !== 'all') {
      where.status = status;
    }

    const offset = (Number(page) - 1) * Number(limit);

    const { count, rows } = await models.QuoteAssignment.findAndCountAll({
      where,
      include: [
        {
          model: models.QuoteRequest,
          as: 'quoteRequest',
          include: [
            { model: models.QuoteRequestService, as: 'services' },
            { model: models.QuoteDestination, as: 'destinations' },
            { model: models.QuoteTraveler, as: 'travelers' },
          ],
        },
        ...(models.QuoteAssignmentService
          ? [
              { model: models.QuoteAssignmentService, as: 'serviceLinks' },
              { model: models.QuoteRequestService, as: 'assignedServices' },
            ]
          : []),
      ],
      order: [['assignedAt', 'DESC']],
      limit: Number(limit),
      offset,
      distinct: true,
    });

    const scopedItems = rows.map((row) => {
      const plain = typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
      return {
        ...plain,
        quoteRequest: scopeQuoteRequestToAssignment(plain.quoteRequest, plain),
      };
    });

    return {
      items: scopedItems,
      pagination: {
        total: count,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(count / Number(limit)) || 1,
      },
    };
  }

  /**
   * Partner detail: Retrieves a single assignment owned by the authenticated agency,
   * strictly filtering services to the agency's assigned service scope and blocking IDOR.
   */
  static async getAgencyAssignmentById(
    assignmentId,
    agencyId,
    { modelsProvider = initModels } = {},
  ) {
    const id = Number(assignmentId);
    if (!Number.isInteger(id) || id < 1) {
      throw new NotFoundError('Assignment not found for this partner.');
    }

    const models = modelsProvider();
    const assignment = await models.QuoteAssignment.findOne({
      where: { id, partnerId: agencyId },
      include: [
        {
          model: models.QuoteRequest,
          as: 'quoteRequest',
          include: [
            { model: models.QuoteRequestService, as: 'services' },
            { model: models.QuoteDestination, as: 'destinations' },
            { model: models.QuoteTraveler, as: 'travelers' },
          ],
        },
        ...(models.QuoteAssignmentService
          ? [
              { model: models.QuoteAssignmentService, as: 'serviceLinks' },
              { model: models.QuoteRequestService, as: 'assignedServices' },
            ]
          : []),
        {
          model: models.Quotation,
          as: 'quotation',
          include: [
            { model: models.QuotationItem, as: 'items' },
            { model: models.QuotationStatusHistory, as: 'statusHistories' },
          ],
        },
      ],
    });

    if (!assignment) {
      throw new NotFoundError('Assignment not found for this partner.');
    }

    const plain =
      typeof assignment.get === 'function' ? assignment.get({ plain: true }) : { ...assignment };
    return {
      ...plain,
      quoteRequest: scopeQuoteRequestToAssignment(plain.quoteRequest, plain),
    };
  }

  /**
   * Partner responds to an assignment: accepts or declines.
   */
  static async respondToAssignment(
    assignmentId,
    agencyId,
    { action, declineReason = '' },
    { modelsProvider = initModels } = {},
  ) {
    if (!['accept', 'decline'].includes(action)) {
      throw new ValidationError("Action must be either 'accept' or 'decline'.");
    }

    if (action === 'decline' && (!declineReason || !declineReason.trim())) {
      throw new ValidationError('A reason must be provided when declining a request.');
    }

    const models = modelsProvider();
    const assignment = await models.QuoteAssignment.findOne({
      where: { id: assignmentId, partnerId: agencyId },
      include: [
        { model: models.QuoteRequest, as: 'quoteRequest' },
        { model: models.AgencyProfile, as: 'partner' },
      ],
    });

    if (!assignment) {
      throw new NotFoundError('Assignment not found for this partner agency.');
    }

    if (assignment.status === 'quotation_submitted' || assignment.status === 'accepted') {
      throw new ValidationError(
        `Cannot change response; assignment is already ${assignment.status}.`,
      );
    }

    const now = new Date();
    const nextStatus = action === 'accept' ? 'accepted' : 'declined';

    await assignment.update({
      status: nextStatus,
      respondedAt: now,
      declineReason: action === 'decline' ? declineReason.trim() : null,
    });

    if (action === 'accept' && assignment.quoteRequest?.status === 'partner_assigned') {
      await assignment.quoteRequest.update({ status: 'waiting_for_offers' });
    }

    if (assignment.travelRequestId) {
      await models.TravelRequestAgency.update(
        {
          matchStatus: action === 'accept' ? 'viewed' : 'declined',
          respondedAt: now,
        },
        {
          where: {
            travelRequestId: assignment.travelRequestId,
            agencyId,
          },
        },
      );
    }

    const eventName =
      action === 'accept'
        ? NOTIFICATION_EVENTS.PARTNER_ACCEPTED || 'PARTNER_ACCEPTED'
        : NOTIFICATION_EVENTS.PARTNER_DECLINED || 'PARTNER_DECLINED';

    emitNotificationEvent(eventName, {
      assignmentId: assignment.id,
      quoteRequestId: assignment.quoteRequestId,
      referenceNo: assignment.quoteRequest?.referenceNo,
      partnerId: agencyId,
      partnerName: assignment.partner?.agencyName,
      action,
      declineReason: action === 'decline' ? declineReason.trim() : null,
      respondedAt: now.toISOString(),
    });

    return assignment;
  }
}
