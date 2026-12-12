import { initModels } from '../../db/models/index.js';

export async function findCommissions(query = {}) {
  const models = initModels();
  const page = Math.max(1, parseInt(query.page || '1', 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(query.pageSize || '20', 10)));
  const offset = (page - 1) * pageSize;

  const where = {};
  if (query.status) {
    where.status = query.status;
  }
  if (query.agencyId || query.partnerId) {
    where.agencyId = parseInt(query.agencyId || query.partnerId, 10);
  }
  if (query.bookingId) {
    where.bookingId = parseInt(query.bookingId, 10);
  }
  if (query.jobId) {
    where.jobId = parseInt(query.jobId, 10);
  }
  if (query.currency) {
    where.currency = query.currency.toUpperCase().trim();
  }

  const { Op } = await import('sequelize');
  if (query.startDate || query.endDate) {
    where.createdAt = {};
    if (query.startDate) where.createdAt[Op.gte] = new Date(query.startDate);
    if (query.endDate) where.createdAt[Op.lte] = new Date(query.endDate);
  }

  const { count, rows } = await models.Commission.findAndCountAll({
    where,
    include: [
      {
        model: models.AgencyProfile,
        as: 'agency',
        attributes: ['id', 'agencyName', 'contactPerson', 'businessEmail', 'city', 'country'],
      },
      {
        model: models.Booking,
        as: 'booking',
        attributes: ['id', 'bookingReference', 'status', 'totalAmount', 'currency'],
      },
      {
        model: models.Job,
        as: 'job',
        attributes: ['id', 'status', 'acceptedAt'],
      },
      {
        model: models.Quotation,
        as: 'quotation',
        attributes: ['id', 'totalAmount', 'currency'],
      },
      {
        model: models.User,
        as: 'confirmer',
        attributes: ['id', 'name', 'email'],
      },
    ],
    order: [[models.sequelize.col('Commission.created_at'), 'DESC']],
    limit: pageSize,
    offset,
  });

  return {
    items: rows,
    pagination: {
      page,
      pageSize,
      totalItems: count,
      totalPages: Math.max(1, Math.ceil(count / pageSize)),
    },
  };
}

export async function findCommissionById(id, { transaction = null } = {}) {
  const models = initModels();
  return models.Commission.findByPk(id, {
    include: [
      {
        model: models.AgencyProfile,
        as: 'agency',
        attributes: ['id', 'agencyName', 'contactPerson', 'businessEmail', 'city', 'country'],
      },
      {
        model: models.Booking,
        as: 'booking',
        include: [{ model: models.BookingPayment, as: 'payments' }],
      },
      {
        model: models.Job,
        as: 'job',
      },
      {
        model: models.Quotation,
        as: 'quotation',
      },
      {
        model: models.User,
        as: 'confirmer',
        attributes: ['id', 'name', 'email'],
      },
      {
        model: models.CommissionStatusHistory,
        as: 'statusHistories',
        include: [{ model: models.User, as: 'changedBy', attributes: ['id', 'name', 'role'] }],
      },
    ],
    order: [[{ model: models.CommissionStatusHistory, as: 'statusHistories' }, 'created_at', 'ASC']],
    transaction,
  });
}

export async function getCommissionSummaryData({ agencyId = null } = {}) {
  const models = initModels();
  const where = {};
  if (agencyId) {
    where.agencyId = parseInt(agencyId, 10);
  }

  const commissions = await models.Commission.findAll({ where });

  let totalCommissionAmount = 0;
  let expectedAmount = 0;
  let receivedAmount = 0;
  let outstandingAmount = 0;
  let adjustedAmount = 0;
  let pendingAmount = 0;
  let confirmedAmount = 0;
  let invoicedAmount = 0;
  let paidAmount = 0;
  let cancelledAmount = 0;

  for (const c of commissions) {
    const amt = parseFloat(c.commissionAmount ?? 0);
    const exp = parseFloat(c.expectedAmount ?? amt);
    const rec = parseFloat(c.receivedAmount ?? 0);
    const out = c.outstandingAmount != null ? parseFloat(c.outstandingAmount) : Math.max(0, exp - rec);
    const adj = parseFloat(c.adjustedAmount ?? 0);

    if (!['cancelled', 'waived'].includes(c.status)) {
      totalCommissionAmount += amt;
      expectedAmount += exp;
      receivedAmount += rec;
      outstandingAmount += out;
      adjustedAmount += adj;
    }

    if (c.status === 'pending') pendingAmount += amt;
    if (c.status === 'confirmed') confirmedAmount += amt;
    if (c.status === 'invoiced') invoicedAmount += amt;
    if (c.status === 'paid') paidAmount += amt;
    if (c.status === 'cancelled') cancelledAmount += amt;
  }

  return {
    totalRecords: commissions.length,
    totalCommissionAmount: Number(totalCommissionAmount.toFixed(2)),
    expectedAmount: Number(expectedAmount.toFixed(2)),
    receivedAmount: Number(receivedAmount.toFixed(2)),
    outstandingAmount: Number(outstandingAmount.toFixed(2)),
    adjustedAmount: Number(adjustedAmount.toFixed(2)),
    pendingAmount: Number(pendingAmount.toFixed(2)),
    confirmedAmount: Number(confirmedAmount.toFixed(2)),
    invoicedAmount: Number(invoicedAmount.toFixed(2)),
    paidAmount: Number(paidAmount.toFixed(2)),
    cancelledAmount: Number(cancelledAmount.toFixed(2)),
  };
}
