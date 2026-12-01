/**
 * Quote Request Validation (Phase 2 & Phase B2).
 *
 * Implements strict schema validation and normalization for individual
 * service forms, draft creation/updates, and centralized multi-service
 * quote request submissions.
 */
import { ValidationError } from '../../utils/errors.js';
import { QUOTE_SERVICE_TYPES } from '../../db/models/QuoteRequestService.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const SERVICE_TYPE_MAP = {
  hotel_only: 'hotel_reservation',
  hotel_reservation: 'hotel_reservation',
  full_package: 'full_turkey_package',
  full_turkey_package: 'full_turkey_package',
  vehicle_driver: 'vehicle_with_driver',
  vehicle_with_driver: 'vehicle_with_driver',
  blue_cruise: 'blue_cruise',
  guide_activities: 'guide_activities',
  airport_transfer: 'airport_transfer',
};

function isValidIsoDate(val) {
  if (!val || typeof val !== 'string' || !DATE_REGEX.test(val.trim())) {
    return false;
  }
  const d = new Date(`${val.trim()}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(val.trim());
}

function validateDatePair(start, end, label, errors) {
  if (start !== null && start !== undefined && start !== '') {
    if (!isValidIsoDate(String(start))) {
      errors.push(`${label} startDate must be a valid YYYY-MM-DD date.`);
    }
  }
  if (end !== null && end !== undefined && end !== '') {
    if (!isValidIsoDate(String(end))) {
      errors.push(`${label} endDate must be a valid YYYY-MM-DD date.`);
    }
  }
  if (start && end && isValidIsoDate(String(start)) && isValidIsoDate(String(end))) {
    if (String(end).trim() < String(start).trim()) {
      errors.push(`${label} endDate cannot be before startDate.`);
    }
  }
}

function normalizeDestinations(destinations, errors) {
  const validatedDestinations = [];
  if (destinations === undefined || destinations === null) {
    return validatedDestinations;
  }
  if (!Array.isArray(destinations)) {
    errors.push('destinations must be an array.');
    return validatedDestinations;
  }
  destinations.forEach((dest, index) => {
    if (typeof dest === 'string' && dest.trim()) {
      validatedDestinations.push({
        country: 'Türkiye',
        city: dest.trim(),
        placeId: null,
        arrivalDate: null,
        departureDate: null,
        orderIndex: index,
      });
    } else if (dest && typeof dest === 'object') {
      const city = dest.city || dest.cityName || dest.name || '';
      if (String(city).trim()) {
        validateDatePair(
          dest.arrivalDate || dest.arrival_date || null,
          dest.departureDate || dest.departure_date || null,
          `Destination "${String(city).trim()}"`,
          errors,
        );
        validatedDestinations.push({
          country: dest.country || 'Türkiye',
          city: String(city).trim(),
          placeId: dest.placeId || dest.place_id || null,
          arrivalDate: dest.arrivalDate || dest.arrival_date || null,
          departureDate: dest.departureDate || dest.departure_date || null,
          orderIndex: Number.isInteger(dest.orderIndex) ? dest.orderIndex : index,
        });
      }
    }
  });
  return validatedDestinations;
}

function normalizeChildrenAges(childrenAges, parsedChildren, errors) {
  if (childrenAges === undefined || childrenAges === null) {
    return [];
  }
  if (!Array.isArray(childrenAges)) {
    errors.push('childrenAges must be an array.');
    return [];
  }
  if (parsedChildren !== undefined && childrenAges.length > parsedChildren) {
    errors.push('childrenAges cannot have more entries than childrenCount.');
  }
  return childrenAges.map((age) => {
    const a = parseInt(age, 10);
    return Number.isNaN(a) ? 0 : Math.max(0, Math.min(17, a));
  });
}

function normalizeServiceEntry(
  srv,
  index,
  {
    overallStartDate = null,
    overallEndDate = null,
    totalDays = null,
    defaultPassengerCount = 1,
    destinations = [],
    strictRequired = true,
    allowId = false,
  },
  errors,
) {
  if (!srv || typeof srv !== 'object' || Array.isArray(srv)) {
    errors.push(`Service at index ${index} must be an object.`);
    return null;
  }

  const rawType = String(srv.serviceType || srv.service_type || '')
    .toLowerCase()
    .trim();
  const serviceType = SERVICE_TYPE_MAP[rawType] || rawType;
  if (!QUOTE_SERVICE_TYPES.includes(serviceType)) {
    errors.push(
      `Invalid serviceType "${serviceType}" at index ${index}. Supported: ${QUOTE_SERVICE_TYPES.join(', ')}`,
    );
    return null;
  }

  const rawServiceData = srv.serviceData ?? srv.service_data ?? srv.requirements ?? {};
  if (
    rawServiceData !== null &&
    (typeof rawServiceData !== 'object' || Array.isArray(rawServiceData))
  ) {
    errors.push(`serviceData at index ${index} must be a JSON object.`);
    return null;
  }
  const serviceData = rawServiceData || {};

  const sStart = srv.startDate || srv.start_date || overallStartDate || null;
  const sEnd = srv.endDate || srv.end_date || overallEndDate || null;
  validateDatePair(sStart, sEnd, `Service "${serviceType}"`, errors);

  if (
    overallStartDate &&
    overallEndDate &&
    isValidIsoDate(String(overallStartDate)) &&
    isValidIsoDate(String(overallEndDate))
  ) {
    if (sStart && isValidIsoDate(String(sStart)) && String(sStart) < String(overallStartDate)) {
      errors.push(`Service "${serviceType}" startDate cannot precede overallStartDate.`);
    }
    if (sEnd && isValidIsoDate(String(sEnd)) && String(sEnd) > String(overallEndDate)) {
      errors.push(`Service "${serviceType}" endDate cannot exceed overallEndDate.`);
    }
  }

  const destinationCityRaw =
    srv.destinationCity ||
    srv.destination_city ||
    serviceData.city ||
    serviceData.cityName ||
    srv.city ||
    destinations[0]?.city ||
    null;
  const destinationCity = destinationCityRaw
    ? String(destinationCityRaw).trim().slice(0, 150)
    : null;

  const rawPax =
    srv.passengerCount ??
    srv.passenger_count ??
    serviceData.passengerCount ??
    serviceData.groupSize ??
    defaultPassengerCount;
  const parsedPax = rawPax !== null && rawPax !== undefined ? parseInt(rawPax, 10) : null;
  if (parsedPax !== null && (Number.isNaN(parsedPax) || parsedPax < 1)) {
    errors.push(`Service "${serviceType}" passengerCount must be at least 1.`);
  }

  if (strictRequired) {
    if (serviceType === 'hotel_reservation') {
      if (!destinationCity && (!destinations || destinations.length === 0)) {
        errors.push('Hotel reservation requires a destination city.');
      }
    }
    if (serviceType === 'airport_transfer') {
      if (
        !serviceData.airport &&
        !serviceData.airportCode &&
        !serviceData.airportName &&
        !srv.airportCode &&
        !srv.airportName
      ) {
        errors.push('Airport transfer requires an airport selection.');
      }
    }
  }

  const rawDuration =
    srv.durationDays ?? srv.duration_days ?? serviceData.days ?? totalDays ?? null;
  const durationDays =
    rawDuration !== null && rawDuration !== undefined && rawDuration !== ''
      ? parseInt(rawDuration, 10)
      : null;

  const entry = {
    serviceType,
    serviceId: srv.serviceId || srv.service_id || null,
    startDate: sStart,
    endDate: sEnd,
    durationDays: durationDays && !Number.isNaN(durationDays) ? durationDays : null,
    destinationCity,
    passengerCount: parsedPax && !Number.isNaN(parsedPax) ? parsedPax : null,
    serviceData,
    specialRequests: String(srv.specialRequests || srv.special_requests || ''),
  };

  if (allowId && srv.id !== undefined && srv.id !== null) {
    const sid = Number(srv.id);
    if (!Number.isInteger(sid) || sid < 1) {
      errors.push(`Service id at index ${index} must be a positive integer.`);
      return null;
    }
    entry.id = sid;
  }

  return entry;
}

export function validateQuoteRequestPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be an object.');
  }

  const title = body.title;
  const startDate = body.startDate || body.overallStartDate || body.overall_start_date || null;
  const endDate = body.endDate || body.overallEndDate || body.overall_end_date || null;
  const totalDays = body.totalDays || body.total_days || null;
  const adultsCount = body.adultsCount ?? body.adults_count ?? 1;
  const childrenCount = body.childrenCount ?? body.children_count ?? 0;
  const childrenAges = body.childrenAges || body.children_ages || [];
  const preferredCurrency = body.preferredCurrency || body.preferred_currency || 'EUR';
  const estimatedBudget = body.estimatedBudget ?? body.estimated_budget;
  const budgetCurrency = body.budgetCurrency || body.budget_currency || 'EUR';
  const specialRequirements = body.specialRequirements || body.special_requirements || '';
  const contactName = body.contactName || body.contact_name;
  const contactEmail = body.contactEmail || body.contact_email;
  const contactPhone = body.contactPhone || body.contact_phone;
  const destinations = body.destinations || [];
  const services = body.services || [];

  const errors = [];

  if (!contactName || typeof contactName !== 'string' || !contactName.trim()) {
    errors.push('contactName is required.');
  }
  if (!contactEmail || typeof contactEmail !== 'string' || !EMAIL_REGEX.test(contactEmail.trim())) {
    errors.push('A valid contactEmail is required.');
  }

  validateDatePair(startDate, endDate, 'Overall trip', errors);

  const parsedAdults = parseInt(adultsCount, 10);
  if (Number.isNaN(parsedAdults) || parsedAdults < 1) {
    errors.push('adultsCount must be at least 1.');
  }

  const parsedChildren = parseInt(childrenCount, 10) || 0;
  if (parsedChildren < 0) {
    errors.push('childrenCount cannot be negative.');
  }

  const normalizedChildrenAges = normalizeChildrenAges(childrenAges, parsedChildren, errors);

  const validatedDestinations = normalizeDestinations(destinations, errors);

  if (!Array.isArray(services) || services.length === 0) {
    errors.push('At least one service must be selected.');
  }

  const defaultPax = Math.max(1, (Number.isNaN(parsedAdults) ? 1 : parsedAdults) + parsedChildren);
  const validatedServices = [];
  if (Array.isArray(services)) {
    services.forEach((srv, index) => {
      const normalized = normalizeServiceEntry(
        srv,
        index,
        {
          overallStartDate: startDate,
          overallEndDate: endDate,
          totalDays,
          defaultPassengerCount: defaultPax,
          destinations: validatedDestinations,
          strictRequired: true,
        },
        errors,
      );
      if (normalized) validatedServices.push(normalized);
    });
  }

  if (errors.length > 0) {
    throw new ValidationError(errors.join(' '));
  }

  return {
    title: title ? String(title).trim() : null,
    overallStartDate: startDate || null,
    overallEndDate: endDate || null,
    totalDays: totalDays ? parseInt(totalDays, 10) : null,
    adultsCount: parsedAdults,
    childrenCount: parsedChildren,
    childrenAges: normalizedChildrenAges,
    preferredCurrency: String(preferredCurrency).toUpperCase().slice(0, 5),
    estimatedBudget: estimatedBudget ? parseFloat(estimatedBudget) : null,
    budgetCurrency: String(budgetCurrency || preferredCurrency)
      .toUpperCase()
      .slice(0, 5),
    specialRequirements: String(specialRequirements).trim(),
    contactName: String(contactName).trim(),
    contactEmail: String(contactEmail).toLowerCase().trim(),
    contactPhone: contactPhone ? String(contactPhone).trim() : null,
    destinations: validatedDestinations,
    services: validatedServices,
  };
}

/**
 * Draft creation validation: allows incomplete master/service fields while
 * strictly enforcing canonical service types, date consistency, and object shapes.
 */
export function validateQuoteRequestDraftCreatePayload(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be an object.');
  }

  const errors = [];
  const startDate = body.startDate || body.overallStartDate || body.overall_start_date || null;
  const endDate = body.endDate || body.overallEndDate || body.overall_end_date || null;
  validateDatePair(startDate, endDate, 'Overall trip', errors);

  const rawAdults = body.adultsCount ?? body.adults_count ?? 1;
  const parsedAdults = parseInt(rawAdults, 10);
  if (Number.isNaN(parsedAdults) || parsedAdults < 1) {
    errors.push('adultsCount must be at least 1.');
  }

  const rawChildren = body.childrenCount ?? body.children_count ?? 0;
  const parsedChildren = parseInt(rawChildren, 10);
  if (Number.isNaN(parsedChildren) || parsedChildren < 0) {
    errors.push('childrenCount cannot be negative.');
  }

  const normalizedChildrenAges = normalizeChildrenAges(
    body.childrenAges ?? body.children_ages,
    Number.isNaN(parsedChildren) ? 0 : parsedChildren,
    errors,
  );

  const contactEmail = body.contactEmail ?? body.contact_email ?? null;
  if (
    contactEmail !== null &&
    contactEmail !== '' &&
    !EMAIL_REGEX.test(String(contactEmail).trim())
  ) {
    errors.push('contactEmail must be a valid email address.');
  }

  const validatedDestinations = normalizeDestinations(body.destinations, errors);

  const rawServices = body.services ?? [];
  if (!Array.isArray(rawServices)) {
    errors.push('services must be an array.');
  }
  const defaultPax = Math.max(
    1,
    (Number.isNaN(parsedAdults) ? 1 : parsedAdults) +
      (Number.isNaN(parsedChildren) ? 0 : parsedChildren),
  );
  const validatedServices = [];
  if (Array.isArray(rawServices)) {
    rawServices.forEach((srv, index) => {
      const normalized = normalizeServiceEntry(
        srv,
        index,
        {
          overallStartDate: startDate,
          overallEndDate: endDate,
          totalDays: body.totalDays || body.total_days || null,
          defaultPassengerCount: defaultPax,
          destinations: validatedDestinations,
          strictRequired: false,
        },
        errors,
      );
      if (normalized) validatedServices.push(normalized);
    });
  }

  if (errors.length > 0) {
    throw new ValidationError(errors.join(' '));
  }

  const preferredCurrency = body.preferredCurrency || body.preferred_currency || 'EUR';
  const estimatedBudget = body.estimatedBudget ?? body.estimated_budget;
  const budgetCurrency = body.budgetCurrency || body.budget_currency || preferredCurrency;
  const totalDays = body.totalDays || body.total_days || null;
  const contactName = body.contactName ?? body.contact_name ?? null;
  const contactPhone = body.contactPhone ?? body.contact_phone ?? null;

  return {
    title: body.title ? String(body.title).trim() : null,
    overallStartDate: startDate || null,
    overallEndDate: endDate || null,
    totalDays: totalDays ? parseInt(totalDays, 10) : null,
    adultsCount: parsedAdults,
    childrenCount: parsedChildren,
    childrenAges: normalizedChildrenAges,
    preferredCurrency: String(preferredCurrency).toUpperCase().slice(0, 5),
    estimatedBudget:
      estimatedBudget !== undefined && estimatedBudget !== null && estimatedBudget !== ''
        ? parseFloat(estimatedBudget)
        : null,
    budgetCurrency: String(budgetCurrency).toUpperCase().slice(0, 5),
    specialRequirements: String(body.specialRequirements ?? body.special_requirements ?? '').trim(),
    contactName: contactName ? String(contactName).trim() : null,
    contactEmail: contactEmail ? String(contactEmail).toLowerCase().trim() : null,
    contactPhone: contactPhone ? String(contactPhone).trim() : null,
    destinations: validatedDestinations,
    services: validatedServices,
  };
}

/**
 * Draft update validation: rejects arbitrary status/owner changes and preserves
 * omitted collections so partial updates never delete existing records.
 */
export function validateQuoteRequestDraftPatchPayload(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be an object.');
  }

  if (body.status !== undefined) {
    throw new ValidationError(
      'Status cannot be changed via draft update. Use the submit endpoint.',
    );
  }
  if (
    body.travellerId !== undefined ||
    body.traveller_id !== undefined ||
    body.userId !== undefined
  ) {
    throw new ValidationError('travellerId cannot be modified.');
  }

  const errors = [];
  const output = {};

  if (body.title !== undefined) {
    output.title = body.title === null ? null : String(body.title).trim();
  }

  const startDate = body.overallStartDate ?? body.startDate ?? body.overall_start_date;
  const endDate = body.overallEndDate ?? body.endDate ?? body.overall_end_date;
  if (startDate !== undefined) output.overallStartDate = startDate || null;
  if (endDate !== undefined) output.overallEndDate = endDate || null;
  validateDatePair(startDate ?? null, endDate ?? null, 'Overall trip', errors);

  const totalDays = body.totalDays ?? body.total_days;
  if (totalDays !== undefined) {
    output.totalDays = totalDays === null || totalDays === '' ? null : parseInt(totalDays, 10);
  }

  const adultsCount = body.adultsCount ?? body.adults_count;
  if (adultsCount !== undefined) {
    const parsed = parseInt(adultsCount, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      errors.push('adultsCount must be at least 1.');
    } else {
      output.adultsCount = parsed;
    }
  }

  const childrenCount = body.childrenCount ?? body.children_count;
  if (childrenCount !== undefined) {
    const parsed = parseInt(childrenCount, 10);
    if (Number.isNaN(parsed) || parsed < 0) {
      errors.push('childrenCount cannot be negative.');
    } else {
      output.childrenCount = parsed;
    }
  }

  const childrenAges = body.childrenAges ?? body.children_ages;
  if (childrenAges !== undefined) {
    output.childrenAges = normalizeChildrenAges(childrenAges, output.childrenCount, errors);
  }

  const preferredCurrency = body.preferredCurrency ?? body.preferred_currency;
  if (preferredCurrency !== undefined) {
    output.preferredCurrency = String(preferredCurrency).toUpperCase().slice(0, 5);
  }

  const estimatedBudget = body.estimatedBudget ?? body.estimated_budget;
  if (estimatedBudget !== undefined) {
    output.estimatedBudget =
      estimatedBudget === null || estimatedBudget === '' ? null : parseFloat(estimatedBudget);
  }

  const budgetCurrency = body.budgetCurrency ?? body.budget_currency;
  if (budgetCurrency !== undefined) {
    output.budgetCurrency = String(budgetCurrency).toUpperCase().slice(0, 5);
  }

  const specialRequirements = body.specialRequirements ?? body.special_requirements;
  if (specialRequirements !== undefined) {
    output.specialRequirements =
      specialRequirements === null ? '' : String(specialRequirements).trim();
  }

  const contactName = body.contactName ?? body.contact_name;
  if (contactName !== undefined) {
    output.contactName = contactName === null ? null : String(contactName).trim();
  }

  const contactEmail = body.contactEmail ?? body.contact_email;
  if (contactEmail !== undefined) {
    if (
      contactEmail !== null &&
      contactEmail !== '' &&
      !EMAIL_REGEX.test(String(contactEmail).trim())
    ) {
      errors.push('contactEmail must be a valid email address.');
    } else {
      output.contactEmail = contactEmail ? String(contactEmail).toLowerCase().trim() : null;
    }
  }

  const contactPhone = body.contactPhone ?? body.contact_phone;
  if (contactPhone !== undefined) {
    output.contactPhone = contactPhone === null ? null : String(contactPhone).trim();
  }

  if (body.destinations !== undefined) {
    output.destinations = normalizeDestinations(body.destinations, errors);
  }

  if (body.services !== undefined) {
    if (!Array.isArray(body.services)) {
      errors.push('services must be an array.');
    } else {
      const seenIds = new Set();
      const normalizedServices = [];
      body.services.forEach((srv, index) => {
        const normalized = normalizeServiceEntry(
          srv,
          index,
          {
            overallStartDate: output.overallStartDate ?? null,
            overallEndDate: output.overallEndDate ?? null,
            totalDays: output.totalDays ?? null,
            defaultPassengerCount: 1,
            destinations: output.destinations ?? [],
            strictRequired: false,
            allowId: true,
          },
          errors,
        );
        if (normalized) {
          if (normalized.id) {
            if (seenIds.has(normalized.id)) {
              errors.push(`Duplicate service id ${normalized.id} in update payload.`);
            }
            seenIds.add(normalized.id);
          }
          normalizedServices.push(normalized);
        }
      });
      output.services = normalizedServices;
    }
  }

  if (body.removeServiceIds !== undefined) {
    if (!Array.isArray(body.removeServiceIds)) {
      errors.push('removeServiceIds must be an array.');
    } else {
      const ids = [];
      for (const rawId of body.removeServiceIds) {
        const id = Number(rawId);
        if (!Number.isInteger(id) || id < 1) {
          errors.push('removeServiceIds entries must be positive integers.');
        } else {
          ids.push(id);
        }
      }
      output.removeServiceIds = [...new Set(ids)];
    }
  }

  if (errors.length > 0) {
    throw new ValidationError(errors.join(' '));
  }

  if (Object.keys(output).length === 0) {
    throw new ValidationError('Nothing to update.');
  }

  return output;
}
