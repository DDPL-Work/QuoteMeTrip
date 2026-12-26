/**
 * Agency-matching service (Phase 5).
 *
 * Matching runs when a Traveller submits a request: eligible agencies
 * get a `travel_request_agencies` row (idempotent — existing pairs are
 * skipped, reinforced by the UNIQUE constraint). Region/route-based
 * refinement belongs here later via `isAgencyEligibleForRequest()`.
 */
import { Op } from 'sequelize';
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../utils/errors.js';
import { toPublicRoute } from '../routes/routes.service.js';
import * as repository from './matching.repository.js';
import { MATCH_ERROR_CODES, INBOX_VISIBLE_MATCH_STATUSES } from './matching.constants.js';
import {
  NOTIFICATION_EVENTS,
  emitNotificationEvent,
} from '../notifications/notification-events.js';
import { isContactRevealedForRequest, getTravellerContact } from '../contact/contact-visibility.js';
import { resolveRequestTitle } from '../travel-requests/travel-requests.service.js';
import { toPublicQuotation } from '../quotations/quotation.mapper.js';
import { toPublicJob, jobAgencySnippet, jobTravellerSnippet } from '../jobs/job.mapper.js';

function assertAgency(role) {
  if (role && role !== 'agency') {
    throw new ForbiddenError('Only agencies can access this resource.', {
      code: MATCH_ERROR_CODES.FORBIDDEN,
    });
  }
}

async function resolveAgency(registry, userId, { transaction = null } = {}) {
  const agency = await registry.AgencyProfile.findOne({ where: { userId }, transaction });
  if (!agency) {
    throw new NotFoundError('Agency profile not found.', { code: MATCH_ERROR_CODES.NOT_FOUND });
  }
  return agency;
}

/**
 * Normalize geographic location names for reliable cross-locale matching
 * (Turkish dotted/dotless I, diacritics, and Türkiye/Turkey aliases).
 */
export function normalizeLocationText(value) {
  if (!value) return '';
  const ascii = String(value)
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'G')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'U')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 'S')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'O')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'C')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return ascii === 'turkiye' ? 'turkey' : ascii;
}

/**
 * Authoritative backend eligibility evaluation:
 * 1. User status is active + role is agency
 * 2. Agency profile status is approved
 * 3. Membership status is active and unexpired
 * 4. Geographic coverage overlaps with request route/locations
 * 5. Service capabilities satisfy request package/service needs
 */
export function explainAgencyEligibility(agency, request) {
  const reasons = [];

  if (!agency) {
    return { eligible: false, reasons: ['NO_AGENCY_PROVIDED'] };
  }

  // 1. Account / User status
  if (!agency.user || agency.user.status !== 'active' || agency.user.role !== 'agency') {
    reasons.push('USER_INACTIVE');
  }

  // 2. Agency profile status
  if (agency.status === 'pending') {
    reasons.push('AGENCY_PENDING');
  } else if (agency.status === 'suspended') {
    reasons.push('AGENCY_SUSPENDED');
  } else if (agency.status === 'rejected') {
    reasons.push('AGENCY_REJECTED');
  } else if (agency.status !== 'approved') {
    reasons.push('AGENCY_NOT_APPROVED');
  }

  // 3. Membership status
  const now = new Date();
  const hasActiveMembership = (agency.memberships || []).some((m) => {
    if (m.status !== 'active') return false;
    const startsAt = new Date(m.startsAt);
    if (startsAt > now) return false;
    if (m.endsAt) {
      const endsAt = new Date(m.endsAt);
      if (endsAt <= now) return false;
    }
    return true;
  });

  if (!hasActiveMembership) {
    reasons.push('MEMBERSHIP_INACTIVE');
  }

  // 4. Geographic Coverage
  const requestLocations = [
    request?.route?.startLocation,
    request?.route?.finalDestination,
    ...(request?.route?.stops || []).map((s) => s.locationName),
    ...(request?.days || []).map((d) => d.location),
  ]
    .filter(Boolean)
    .map((l) => normalizeLocationText(l))
    .filter(Boolean);

  const rawCoverages = (agency.coverages || [])
    .map((c) => normalizeLocationText(c.locationName))
    .filter(Boolean);

  const fallbackCoverages = [agency.city, agency.country]
    .filter(Boolean)
    .map((l) => normalizeLocationText(l))
    .filter(Boolean);

  const agencyCoverages = rawCoverages.length > 0 ? rawCoverages : fallbackCoverages;

  if (agencyCoverages.length === 0) {
    reasons.push('EMPTY_COVERAGE');
  } else if (requestLocations.length > 0) {
    const hasLocationMatch = requestLocations.some((reqLoc) =>
      agencyCoverages.some(
        (covLoc) => reqLoc.includes(covLoc) || covLoc.includes(reqLoc),
      ),
    );
    if (!hasLocationMatch) {
      reasons.push('COVERAGE_MISMATCH');
    }
  }

  // 5. Service Capabilities
  let enabledCapabilities;
  if (Array.isArray(agency.capabilities) && agency.capabilities.length > 0) {
    const rawCapabilities = agency.capabilities
      .filter((c) => c.isEnabled !== false)
      .map((c) => c.serviceType);
    enabledCapabilities = new Set(rawCapabilities);
  } else {
    const defaultCapabilities = [
      'full_package',
      'hotel',
      'vehicle',
      'driver',
      'guide',
      'blue_cruise',
    ];
    enabledCapabilities = new Set(defaultCapabilities);
  }

  if (enabledCapabilities.size === 0) {
    reasons.push('EMPTY_SERVICES');
  } else {
    const pkg = request?.packageType;
    if (pkg === 'full_package') {
      const hasFull = enabledCapabilities.has('full_package');
      const hasComponents =
        enabledCapabilities.has('hotel') &&
        enabledCapabilities.has('vehicle') &&
        enabledCapabilities.has('driver') &&
        (!request?.guideRequired || enabledCapabilities.has('guide'));
      if (!hasFull && !hasComponents) {
        reasons.push('SERVICE_MISMATCH');
      }
    } else if (pkg === 'blue_cruise') {
      if (!enabledCapabilities.has('blue_cruise') && !enabledCapabilities.has('full_package')) {
        reasons.push('SERVICE_MISMATCH');
      }
    } else if (pkg === 'hotel_only') {
      if (!enabledCapabilities.has('hotel') && !enabledCapabilities.has('full_package')) {
        reasons.push('SERVICE_MISMATCH');
      }
    } else if (pkg === 'vehicle_driver') {
      const hasVD =
        enabledCapabilities.has('full_package') || enabledCapabilities.has('vehicle_driver');
      const hasComponents = enabledCapabilities.has('vehicle') && enabledCapabilities.has('driver');
      if (!hasVD && !hasComponents) {
        reasons.push('SERVICE_MISMATCH');
      }
    } else {
      if (
        request?.hotelRequired &&
        !enabledCapabilities.has('hotel') &&
        !enabledCapabilities.has('full_package')
      ) {
        reasons.push('SERVICE_MISMATCH');
      }
      if (
        request?.driverRequired &&
        !enabledCapabilities.has('driver') &&
        !enabledCapabilities.has('full_package')
      ) {
        reasons.push('SERVICE_MISMATCH');
      }
    }

    if (
      request?.guideRequired &&
      !enabledCapabilities.has('guide') &&
      !enabledCapabilities.has('full_package')
    ) {
      if (!reasons.includes('SERVICE_MISMATCH')) {
        reasons.push('SERVICE_MISMATCH');
      }
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function isAgencyEligibleForRequest(agency, request) {
  return explainAgencyEligibility(agency, request).eligible;
}

function assertSubmittable(request) {
  if (!request || !['submitted', 'matching', 'quoted'].includes(request.status)) {
    throw new ValidationError('Only submitted requests can be matched to agencies.', {
      code: MATCH_ERROR_CODES.VALIDATION_ERROR,
    });
  }
}

/**
 * Match all eligible agencies to a submitted request. Idempotent:
 * already-matched pairs are skipped (no duplicates). Runs inside the
 * caller's transaction when one is supplied.
 *
 * Returns the newly created match rows. The caller emits
 * REQUEST_MATCHED events AFTER commit so notification failures can
 * never corrupt the transaction.
 */
export async function matchAgenciesForRequest(requestId, { transaction = null } = {}) {
  const run = async (t) => {
    const request = await repository.findRequestById(requestId, { transaction: t });
    assertSubmittable(request);
    const eligible = await repository.findEligibleAgencies({ transaction: t });
    const created = [];
    for (const agency of eligible.filter((a) => isAgencyEligibleForRequest(a, request))) {
      const existing = await repository.findExistingMatch(request.id, agency.id, {
        transaction: t,
      });
      if (existing) {
        continue;
      }
      created.push(
        await repository.createMatch(
          { travelRequestId: request.id, agencyId: agency.id },
          { transaction: t },
        ),
      );
    }
    return created;
  };

  if (transaction) {
    return run(transaction);
  }
  return withTransaction(run);
}

export function emitRequestMatchedEvents(requestId, matches) {
  for (const match of matches) {
    emitNotificationEvent(NOTIFICATION_EVENTS.REQUEST_MATCHED, {
      travelRequestId: requestId,
      agencyId: match.agencyId,
      matchId: match.id,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Agency inbox                                                        */
/* ------------------------------------------------------------------ */

function toPublicTravellerSnippet(user, travellerProfile, { revealed = false } = {}) {
  // Contact protection: only the first name is exposed until the
  // request's contact is revealed (live job post-acceptance).
  return getTravellerContact(user, travellerProfile, { revealed });
}

function toPublicInboxRequest(
  request,
  match,
  {
    user = null,
    profile = null,
    revealed = false,
    quotation = null,
    quotations = [],
    conversation = null,
    job = null,
  } = {},
) {
  const title = request.title || null;
  const destination =
    request.destination ||
    request.route?.finalDestination ||
    request.route?.startLocation ||
    request.days?.[0]?.location ||
    null;
  const displayName = resolveRequestTitle(request);

  return {
    id: request.id,
    title,
    displayName,
    destination,
    status: request.status,
    travelStartDate: request.travelStartDate,
    travelEndDate: request.travelEndDate,
    numberOfTravellers: request.numberOfTravellers,
    luggageCount: request.luggageCount,
    accommodationType: request.accommodationType,
    hotelRequired: request.hotelRequired,
    guideRequired: request.guideRequired,
    driverRequired: request.driverRequired,
    packageType: request.packageType,
    specialRequests: request.specialRequests,
    submittedAt: request.submittedAt,
    route: request.route ? toPublicRoute(request.route) : undefined,
    days: (request.days || [])
      .slice()
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((d) => ({
        id: d.id,
        dayNumber: d.dayNumber,
        date: d.date,
        location: d.location,
        title: d.title,
        description: d.description,
        hotelNotes: d.hotelNotes,
        guideNotes: d.guideNotes,
        driverNotes: d.driverNotes,
        specialRequirements: d.specialRequirements,
      })),
    traveller: toPublicTravellerSnippet(user, profile, { revealed }),
    match: match
      ? {
          id: match.id,
          matchStatus: match.matchStatus,
          matchedAt: match.matchedAt,
          viewedAt: match.viewedAt,
          respondedAt: match.respondedAt,
        }
      : undefined,
    myQuotation: quotation || null,
    myQuotations: quotations || [],
    conversation: conversation || null,
    job: job || null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

async function findMatchOrThrow(models, agencyId, requestId, { transaction = null } = {}) {
  const match = await models.TravelRequestAgency.findOne({
    where: { travelRequestId: requestId, agencyId },
    transaction,
  });
  if (!match) {
    // Intentionally 404: an agency must not learn whether an
    // unmatched request exists.
    throw new NotFoundError('Travel request not found.', { code: MATCH_ERROR_CODES.NOT_FOUND });
  }
  return match;
}

export async function listInboxRequests(userId, filters, { role = null } = {}) {
  assertAgency(role);
  const models = initModels();
  const agency = await resolveAgency(models, userId);

  const matchWhere = { agencyId: agency.id };
  if (filters.matchStatus) {
    matchWhere.matchStatus = filters.matchStatus;
  } else {
    matchWhere.matchStatus = { [Op.in]: INBOX_VISIBLE_MATCH_STATUSES };
  }

  const requestWhere = {};
  if (filters.status) {
    requestWhere.status = filters.status;
  }
  if (filters.from || filters.to) {
    requestWhere.travelStartDate = {};
    if (filters.from) {
      requestWhere.travelStartDate[Op.gte] = filters.from;
    }
    if (filters.to) {
      requestWhere.travelStartDate[Op.lte] = filters.to;
    }
  }

  const matches = await models.TravelRequestAgency.findAll({
    where: matchWhere,
    include: [
      {
        model: models.TravelRequest,
        as: 'travelRequest',
        where: requestWhere,
        required: true,
        include: [
          {
            model: models.Route,
            as: 'route',
            include: [{ model: models.RouteStop, as: 'stops' }],
          },
          { model: models.TravelRequestDay, as: 'days' },
        ],
      },
    ],
    order: [[models.sequelize.col('TravelRequestAgency.updated_at'), 'DESC']],
  });

  let rows = matches;
  if (filters.destination) {
    const needle = filters.destination.toLowerCase();
    rows = matches.filter((m) => {
      const r = m.travelRequest;
      const haystacks = [
        r.route?.startLocation,
        r.route?.finalDestination,
        ...(r.route?.stops || []).map((s) => s.locationName),
        ...(r.days || []).map((d) => d.location),
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());
      return haystacks.some((h) => h.includes(needle));
    });
  }

  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / filters.pageSize));
  const page = Math.min(filters.page, totalPages);
  const sliced = rows.slice((page - 1) * filters.pageSize, page * filters.pageSize);

  const requests = [];
  for (const match of sliced) {
    const request = match.travelRequest;
    if (request.route?.stops) {
      request.route.stops.sort((a, b) => a.sequence - b.sequence);
    }
    requests.push(toPublicInboxRequest(request, match, await contactContext(models, request)));
  }

  return {
    requests,
    pagination: { page, pageSize: filters.pageSize, totalItems, totalPages },
  };
}

export async function getInboxRequest(userId, requestId, { role = null } = {}) {
  assertAgency(role);
  const models = initModels();
  const agency = await resolveAgency(models, userId);
  const match = await findMatchOrThrow(models, agency.id, requestId);
  const request = await models.TravelRequest.findByPk(requestId, {
    include: [
      {
        model: models.Route,
        as: 'route',
        include: [{ model: models.RouteStop, as: 'stops' }],
      },
      { model: models.TravelRequestDay, as: 'days' },
    ],
  });
  if (!request) {
    throw new NotFoundError('Travel request not found.', { code: MATCH_ERROR_CODES.NOT_FOUND });
  }
  if (request.route?.stops) {
    request.route.stops.sort((a, b) => a.sequence - b.sequence);
  }

  const { user, profile, revealed } = await contactContext(models, request);

  // Load agency's quotations for this request
  let myQuotation = null;
  const myQuotations = [];
  const quoteRows = await models.Quotation.findAll({
    where: { travelRequestId: request.id, agencyId: agency.id },
    include: [{ model: models.QuotationItem, as: 'items' }],
    order: [
      [models.sequelize.col('Quotation.created_at'), 'DESC'],
      [models.sequelize.col('Quotation.updated_at'), 'DESC'],
    ],
  });
  for (const qRow of quoteRows) {
    const pub = toPublicQuotation(qRow, { agency, revealed });
    myQuotations.push(pub);
  }
  if (myQuotations.length > 0) {
    myQuotation = myQuotations[0];
  }

  // Load conversation for this request and agency if any
  let conversation = null;
  const convRow = await models.Conversation.findOne({
    where: { travelRequestId: request.id, agencyId: agency.id },
  });
  if (convRow) {
    conversation = {
      id: convRow.id,
      travelRequestId: convRow.travelRequestId,
      status: convRow.status,
      disappearingTtl: convRow.disappearingTtl || 0,
      createdAt: convRow.createdAt,
      updatedAt: convRow.updatedAt,
    };
  }

  // Load job if active
  let job = null;
  const jobRow = await models.Job.findOne({
    where: { travelRequestId: request.id, agencyId: agency.id },
  });
  if (jobRow) {
    job = toPublicJob(jobRow, {
      traveller: jobTravellerSnippet(user, profile, { revealed }),
      agency: jobAgencySnippet(agency, { revealed }),
    });
  }

  return toPublicInboxRequest(request, match, {
    user,
    profile,
    revealed,
    quotation: myQuotation,
    quotations: myQuotations,
    conversation,
    job,
  });
}

async function contactContext(models, request) {
  const user = await models.User.findByPk(request.travellerId);
  const profile = await models.TravellerProfile.findOne({
    where: { userId: request.travellerId },
  });
  const revealed = await isContactRevealedForRequest(request.id, { registry: models });
  return { user, profile, revealed };
}

export async function markRequestViewed(userId, requestId, roleOption = {}) {
  const role = typeof roleOption === 'string' ? roleOption : roleOption?.role ?? null;
  assertAgency(role);
  const models = initModels();
  const agency = await resolveAgency(models, userId);
  const match = await findMatchOrThrow(models, agency.id, requestId);
  if (match.matchStatus === 'matched') {
    await match.update({ matchStatus: 'viewed', viewedAt: new Date() });
  } else if (!match.viewedAt) {
    await match.update({ viewedAt: new Date() });
  }
  return { id: match.id, matchStatus: match.matchStatus, viewedAt: match.viewedAt };
}
