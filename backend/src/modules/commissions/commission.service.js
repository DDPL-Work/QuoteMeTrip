import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import * as repository from './commission.repository.js';
import {
  COMMISSION_DEFAULT_RATE_PERCENT,
  COMMISSION_STATUSES,
  COMMISSION_TRANSITIONS,
  COMMISSION_ERROR_CODES,
} from './commission.constants.js';
import { logAudit } from '../audit/audit.service.js';

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function calculateCommission(jobAmount, ratePercentage = COMMISSION_DEFAULT_RATE_PERCENT) {
  const rawBase = jobAmount != null ? Number(jobAmount) : 0;
  const rawRate = ratePercentage != null ? Number(ratePercentage) : COMMISSION_DEFAULT_RATE_PERCENT;
  if (!Number.isFinite(rawBase) || rawBase < 0) {
    throw new ValidationError('Job amount must be a non-negative number.', {
      code: COMMISSION_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 100) {
    throw new ValidationError('Commission rate must be between 0 and 100.', {
      code: COMMISSION_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  const base = round2(rawBase);
  const amount = round2((base * rawRate) / 100);
  return {
    jobAmount: base,
    commissionRate: rawRate,
    commissionAmount: amount,
  };
}

export async function createCommissionForJob(
  jobId,
  { transaction = null, customRate = null } = {},
) {
  const models = initModels();
  const run = async (t) => {
    const job = await models.Job.findByPk(jobId, {
      include: [{ model: models.Quotation, as: 'quotation' }],
      transaction: t,
    });
    if (!job || !job.quotation) {
      throw new NotFoundError('Job or quotation not found.', {
        code: COMMISSION_ERROR_CODES.NOT_FOUND,
      });
    }

    const existing = await models.Commission.findOne({ where: { jobId: job.id }, transaction: t });
    if (existing) {
      return existing;
    }

    const jobAmount = parseFloat(job.quotation.totalAmount || job.quotation.priceTotal || 0);
    const rate = customRate !== null ? parseFloat(customRate) : COMMISSION_DEFAULT_RATE_PERCENT;
    const calc = calculateCommission(jobAmount, rate);

    const commission = await models.Commission.create(
      {
        agencyId: job.agencyId,
        jobId: job.id,
        quotationId: job.quotationId,
        jobAmount: calc.jobAmount,
        commissionRate: calc.commissionRate,
        commissionAmount: calc.commissionAmount,
        expectedAmount: calc.commissionAmount,
        receivedAmount: 0.0,
        outstandingAmount: calc.commissionAmount,
        currency: job.quotation.currency || 'USD',
        status: 'pending',
      },
      { transaction: t },
    );

    await models.CommissionStatusHistory.create(
      {
        commissionId: commission.id,
        fromStatus: null,
        toStatus: 'pending',
        changedByUserId: null,
        reason: 'Commission generated for accepted job',
      },
      { transaction: t },
    );

    return commission;
  };

  if (transaction) {
    return run(transaction);
  }
  return withTransaction(run);
}

export async function listCommissions(query) {
  return repository.findCommissions(query);
}

export async function getCommissionById(id) {
  const commission = await repository.findCommissionById(id);
  if (!commission) {
    throw new NotFoundError('Commission record not found.', {
      code: COMMISSION_ERROR_CODES.NOT_FOUND,
    });
  }
  return commission;
}

export async function updateCommissionStatus(
  id,
  {
    status,
    notes = null,
    receivedAmount = null,
    adjustedAmount = null,
    reason = null,
  },
  actorUserId,
  context = {},
) {
  const models = initModels();
  let updated;

  await withTransaction(async (t) => {
    const commission = await repository.findCommissionById(id, { transaction: t });
    if (!commission) {
      throw new NotFoundError('Commission record not found.', {
        code: COMMISSION_ERROR_CODES.NOT_FOUND,
      });
    }

    const beforeState = commission.toJSON();
    if (!COMMISSION_STATUSES.includes(status)) {
      throw new ValidationError(`Invalid commission status '${status}'.`, {
        code: COMMISSION_ERROR_CODES.INVALID_STATUS,
      });
    }
    const allowedTransitions = COMMISSION_TRANSITIONS[beforeState.status] || [];
    if (!allowedTransitions.includes(status)) {
      throw new ValidationError(
        `Cannot transition commission from '${beforeState.status}' to '${status}'.`,
        { code: COMMISSION_ERROR_CODES.INVALID_STATUS },
      );
    }

    const updateData = { status };
    const currentExpected = round2(beforeState.expectedAmount ?? beforeState.commissionAmount ?? 0);
    const prevReceived = round2(beforeState.receivedAmount ?? 0);
    let amountChange = null;

    if (notes !== null) {
      updateData.notes = notes;
    }

    if (['confirmed', 'paid'].includes(status)) {
      updateData.confirmedBy = actorUserId;
      updateData.confirmedAt = new Date();
    }

    if (adjustedAmount !== null) {
      const parsedAdj = Number(adjustedAmount);
      if (!Number.isFinite(parsedAdj) || parsedAdj < 0) {
        throw new ValidationError('adjustedAmount must be a non-negative finite number.', {
          code: COMMISSION_ERROR_CODES.VALIDATION_ERROR,
        });
      }
      updateData.adjustedAmount = round2(parsedAdj);
    }

    if (receivedAmount !== null) {
      const parsedRec = Number(receivedAmount);
      if (!Number.isFinite(parsedRec) || parsedRec < 0) {
        throw new ValidationError('receivedAmount must be a non-negative finite number.', {
          code: COMMISSION_ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const nextReceived = round2(parsedRec);
      if (nextReceived > currentExpected) {
        throw new ValidationError(
          `receivedAmount (${nextReceived}) cannot exceed expectedAmount (${currentExpected}).`,
          { code: COMMISSION_ERROR_CODES.VALIDATION_ERROR },
        );
      }
      updateData.receivedAmount = nextReceived;
      updateData.outstandingAmount = Math.max(0, round2(currentExpected - nextReceived));
      amountChange = round2(nextReceived - prevReceived);
    }

    if (status === 'paid' && receivedAmount === null) {
      updateData.receivedAmount = currentExpected;
      updateData.outstandingAmount = 0.0;
      amountChange = round2(currentExpected - prevReceived);
    } else if (status === 'paid' && updateData.receivedAmount < currentExpected) {
      throw new ValidationError(
        `Cannot mark commission as 'paid' when receivedAmount (${updateData.receivedAmount}) is less than expectedAmount (${currentExpected}).`,
        { code: COMMISSION_ERROR_CODES.INVALID_STATUS },
      );
    }

    await commission.update(updateData, { transaction: t });
    updated = commission;

    // Record in CommissionStatusHistory
    await models.CommissionStatusHistory.create(
      {
        commissionId: commission.id,
        fromStatus: beforeState.status,
        toStatus: status,
        changedByUserId: actorUserId,
        amountChange,
        reason: reason || notes || `Status changed from ${beforeState.status} to ${status}`,
      },
      { transaction: t },
    );

    await logAudit(
      {
        actorUserId,
        action: 'commission.updated',
        entityType: 'commission',
        entityId: commission.id,
        beforeState: { status: beforeState.status, notes: beforeState.notes },
        afterState: { status: updated.status, notes: updated.notes },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  return repository.findCommissionById(updated.id);
}

export async function getCommissionSummary({ agencyId = null } = {}) {
  return repository.getCommissionSummaryData({ agencyId });
}
