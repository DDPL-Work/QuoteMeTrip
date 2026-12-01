/**
 * Quotation output mappers (Phase 5, reveal-aware in Phase 6).
 *
 * Contact protection lives here: agency serializers expose only
 * public business fields until the request's contact is revealed
 * (live job post-acceptance). Email, phone, WhatsApp, and other
 * private contact fields are never included while hidden.
 */
import { getAgencyContact } from '../contact/contact-visibility.js';

function toPublicItem(item) {
  return {
    id: item.id,
    itemType: item.itemType,
    title: item.title,
    description: item.description,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    totalPrice: Number(item.totalPrice),
    metadata: item.metadata ?? null,
  };
}

export function toPublicAgencySnippet(agency, { revealed = false } = {}) {
  if (!agency) {
    return null;
  }
  const snippet = getAgencyContact(agency, { revealed });
  if (agency.ratingSummary !== undefined) {
    snippet.ratingSummary = agency.ratingSummary;
  }
  return snippet;
}

function sanitizeBranding(branding, { redact = false } = {}) {
  if (!branding || typeof branding !== 'object') {
    return branding ?? null;
  }
  if (!redact) {
    return branding;
  }
  return {
    agencyName: branding.agencyName ?? null,
    logoUrl: branding.logoUrl ?? null,
    footerBannerUrl: branding.footerBannerUrl ?? null,
  };
}

export function toPublicQuotation(
  quotation,
  { agency = null, revealed = false, redactContact = false } = {},
) {
  const items = (quotation.items || []).slice().sort((a, b) => a.id - b.id);
  const version = Number(quotation.version ?? 1) || 1;
  const scopeIds = new Set(
    (quotation.serviceScopes || [])
      .map((s) => Number(s.quoteRequestServiceId))
      .filter((id) => Number.isInteger(id) && id > 0),
  );
  const coveredServicesRaw = Array.isArray(quotation.coveredServices)
    ? quotation.coveredServices
    : [];
  const coveredServices = (
    scopeIds.size > 0 ? coveredServicesRaw.filter((s) => scopeIds.has(Number(s.id))) : []
  ).map((s) => ({
    id: s.id,
    serviceType: s.serviceType,
    destinationCity: s.destinationCity ?? null,
    startDate: s.startDate ?? null,
    endDate: s.endDate ?? null,
    durationDays: s.durationDays ?? null,
    passengerCount: s.passengerCount ?? null,
  }));
  const coveredServiceIds = Array.from(scopeIds);

  return {
    id: quotation.id,
    travelRequestId: quotation.travelRequestId,
    quoteRequestId: quotation.quoteRequestId ?? null,
    quoteAssignmentId: quotation.quoteAssignmentId ?? null,
    agencyId: quotation.agencyId,
    status: quotation.status,
    isSelected: quotation.status === 'accepted_by_customer' || quotation.status === 'accepted',
    version,
    parentQuotationId: quotation.parentQuotationId ?? null,
    isRevised: version > 1,
    quotationType: quotation.quotationType,
    offerScope: quotation.offerScope ?? null,
    coveredServiceIds,
    coveredServices,
    currency: quotation.currency,
    subtotal: Number(quotation.subtotal),
    taxRate: Number(quotation.taxRate ?? 0),
    taxAmount: Number(quotation.taxAmount ?? 0),
    taxLabel: quotation.taxLabel ?? null,
    totalAmount: Number(quotation.totalAmount),
    validUntil: quotation.validUntil,
    notes: quotation.notes,
    cancellationPolicy: quotation.cancellationPolicy ?? null,
    termsConditions: quotation.termsConditions ?? null,
    itinerarySummary: quotation.itinerarySummary ?? null,
    greeting: quotation.greeting ?? null,
    packageOverview: quotation.packageOverview ?? null,
    itineraryDays: Array.isArray(quotation.itineraryDays) ? quotation.itineraryDays : [],
    paymentDetails: quotation.paymentDetails ?? null,
    inclusions: Array.isArray(quotation.inclusions) ? quotation.inclusions : [],
    exclusions: Array.isArray(quotation.exclusions) ? quotation.exclusions : [],
    termsSections: Array.isArray(quotation.termsSections) ? quotation.termsSections : [],
    branding: sanitizeBranding(quotation.branding, {
      redact: Boolean((redactContact || agency !== null) && !revealed),
    }),
    submittedAt: quotation.submittedAt,
    items: items.map(toPublicItem),
    statusHistories: quotation.statusHistories || [],
    attachments: quotation.attachments || [],
    agency: agency ? toPublicAgencySnippet(agency, { revealed }) : undefined,
    createdAt: quotation.createdAt,
    updatedAt: quotation.updatedAt,
  };
}
