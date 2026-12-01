/**
 * Quotation repository (Phase 5). Queries only.
 */
import { initModels } from '../../db/models/index.js';

export async function findActiveQuotation(travelRequestId, agencyId, { transaction = null } = {}) {
  const models = initModels();
  return models.Quotation.findOne({
    where: { travelRequestId, agencyId, status: ['draft', 'submitted'] },
    transaction,
  });
}

export async function findQuotationById(
  quotationId,
  { transaction = null, lock = undefined, modelsProvider = initModels } = {},
) {
  const models = modelsProvider();
  return models.Quotation.findByPk(quotationId, {
    include: [
      { model: models.QuotationItem, as: 'items' },
      { model: models.QuotationStatusHistory, as: 'statusHistories' },
      { model: models.Attachment, as: 'attachments' },
      { model: models.AgencyProfile, as: 'agency' },
      ...(models.QuotationServiceScope
        ? [{ model: models.QuotationServiceScope, as: 'serviceScopes' }]
        : []),
      ...(models.QuoteRequestService
        ? [{ model: models.QuoteRequestService, as: 'coveredServices' }]
        : []),
    ],
    transaction,
    ...(lock ? { lock } : {}),
  });
}
