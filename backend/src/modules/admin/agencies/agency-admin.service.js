import { Op } from 'sequelize';
import { initModels } from '../../../db/models/index.js';
import { withTransaction } from '../../../db/transaction.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../utils/errors.js';
import * as repository from './agency-admin.repository.js';
import { AGENCY_ADMIN_ERROR_CODES } from './agency-admin.constants.js';
import { logAudit } from '../../audit/audit.service.js';
import {
  emitNotificationEvent,
  NOTIFICATION_EVENTS,
} from '../../notifications/notification-events.js';

async function revokeAgencySessions(models, userId, transaction) {
  if (!userId || !models.AuthSession?.update) return;
  await models.AuthSession.update(
    { revokedAt: new Date() },
    {
      where: {
        userId,
        revokedAt: { [Op.is]: null },
      },
      transaction,
    },
  ).catch(() => {});
}

async function countAgencyDependencies(models, agency) {
  const safeCount = async (model, where) => {
    if (!model?.count) return 0;
    try {
      return await model.count({ where });
    } catch {
      return 0;
    }
  };

  const [quotations, bookings, memberships, documents] = await Promise.all([
    safeCount(models.Quotation, { agencyId: agency.id }),
    safeCount(models.Booking, { partnerId: agency.id }),
    safeCount(models.AgencyMembership, { agencyId: agency.id }),
    safeCount(models.AgencyDocument, { agencyId: agency.id }),
  ]);

  return { quotations, bookings, memberships, documents };
}

export async function listAgencies(query) {
  return repository.findAgencies(query);
}

export async function getAgencyById(id) {
  const agency = await repository.findAgencyById(id);
  if (!agency) {
    throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
  }
  return agency;
}

export async function approveAgency(id, actorUserId, context = {}) {
  let beforeState;
  let updatedAgency;

  await withTransaction(async (t) => {
    const agency = await repository.findAgencyById(id, { transaction: t });
    if (!agency) {
      throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
    }
    beforeState = agency.toJSON();
    await agency.update({ status: 'approved' }, { transaction: t });
    updatedAgency = agency;

    await logAudit(
      {
        actorUserId,
        action: 'agency.approved',
        entityType: 'agency',
        entityId: agency.id,
        beforeState: { status: beforeState.status },
        afterState: { status: 'approved' },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  emitNotificationEvent(NOTIFICATION_EVENTS.AGENCY_APPROVED, { agencyId: id });
  return updatedAgency;
}

export async function rejectAgency(id, reason = null, actorUserId, context = {}) {
  let beforeState;
  let updatedAgency;

  await withTransaction(async (t) => {
    const agency = await repository.findAgencyById(id, { transaction: t });
    if (!agency) {
      throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
    }
    beforeState = agency.toJSON();
    await agency.update({ status: 'rejected' }, { transaction: t });
    updatedAgency = agency;

    await logAudit(
      {
        actorUserId,
        action: 'agency.rejected',
        entityType: 'agency',
        entityId: agency.id,
        beforeState: { status: beforeState.status },
        afterState: { status: 'rejected', reason },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  emitNotificationEvent(NOTIFICATION_EVENTS.AGENCY_REJECTED, { agencyId: id, reason });
  return updatedAgency;
}

export async function suspendAgency(id, reason = null, actorUserId, context = {}) {
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (cleanReason.length < 3) {
    throw new ValidationError('A suspension reason of at least 3 characters is required.');
  }

  const models = initModels();
  let beforeState;
  let updatedAgency;

  await withTransaction(async (t) => {
    const agency = await repository.findAgencyById(id, { transaction: t });
    if (!agency) {
      throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
    }
    beforeState = agency.toJSON();
    await agency.update({ status: 'suspended' }, { transaction: t });

    if (agency.userId && models.User?.update) {
      await models.User.update(
        { status: 'suspended' },
        { where: { id: agency.userId }, transaction: t },
      );
      await revokeAgencySessions(models, agency.userId, t);
    }

    updatedAgency = agency;

    await logAudit(
      {
        actorUserId,
        action: 'agency.suspended',
        entityType: 'agency',
        entityId: agency.id,
        beforeState: { status: beforeState.status },
        afterState: {
          status: 'suspended',
          reason: cleanReason,
          internalNotes: context.notes || null,
          suspendedAt: new Date().toISOString(),
        },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  let notificationStatus = 'queued';
  try {
    emitNotificationEvent(NOTIFICATION_EVENTS.AGENCY_SUSPENDED, {
      agencyId: updatedAgency.id,
      reason: cleanReason,
    });
  } catch {
    notificationStatus = 'failed';
  }

  return {
    ...(typeof updatedAgency.toJSON === 'function' ? updatedAgency.toJSON() : updatedAgency),
    notificationStatus,
  };
}

export async function reactivateAgency(id, actorUserId, context = {}) {
  const cleanReason = typeof context.reason === 'string' ? context.reason.trim() : '';
  const models = initModels();
  let beforeState;
  let updatedAgency;

  await withTransaction(async (t) => {
    const agency = await repository.findAgencyById(id, { transaction: t });
    if (!agency) {
      throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
    }
    beforeState = agency.toJSON();
    await agency.update({ status: 'approved' }, { transaction: t });

    if (agency.userId && models.User?.update) {
      await models.User.update(
        { status: 'active' },
        { where: { id: agency.userId }, transaction: t },
      );
    }

    updatedAgency = agency;

    await logAudit(
      {
        actorUserId,
        action: 'agency.reactivated',
        entityType: 'agency',
        entityId: agency.id,
        beforeState: { status: beforeState.status },
        afterState: {
          status: 'approved',
          reason: cleanReason || 'Reactivated by administrator',
          reactivatedAt: new Date().toISOString(),
        },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  let notificationStatus = 'queued';
  try {
    emitNotificationEvent(NOTIFICATION_EVENTS.AGENCY_REACTIVATED, {
      agencyId: updatedAgency.id,
      reason: cleanReason || null,
    });
  } catch {
    notificationStatus = 'failed';
  }

  return {
    ...(typeof updatedAgency.toJSON === 'function' ? updatedAgency.toJSON() : updatedAgency),
    notificationStatus,
  };
}

export async function getAgencyDeletionCheck(id) {
  const models = initModels();
  const agency = await repository.findAgencyById(id);
  if (!agency) {
    throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
  }

  const dependencies = await countAgencyDependencies(models, agency);
  const isSuspended = agency.status === 'suspended';

  return {
    agencyId: agency.id,
    agencyName: agency.agencyName || agency.companyName || `Agency #${agency.id}`,
    currentStatus: agency.status,
    isSuspended,
    canArchiveDelete: isSuspended,
    retentionMode: 'archive_first',
    dependencies,
    blockerReason: isSuspended
      ? null
      : 'Agency must be suspended before it can be archived or deleted.',
  };
}

export async function deleteAgencyArchived(id, { reason, confirmed = false } = {}, actorUserId, context = {}) {
  if (!confirmed) {
    throw new ValidationError('Explicit confirmation acknowledgement is required to delete an agency.');
  }
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (cleanReason.length < 3) {
    throw new ValidationError('A deletion reason of at least 3 characters is required.');
  }

  const models = initModels();
  let result;

  await withTransaction(async (t) => {
    const agency = await repository.findAgencyById(id, { transaction: t });
    if (!agency) {
      throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
    }

    if (agency.status !== 'suspended') {
      throw new ConflictError(
        'Agency must be suspended before deletion. Suspend the agency first and notify them via email.',
      );
    }

    const dependencies = await countAgencyDependencies(models, agency);
    const ownerUser =
      agency.userId && models.User?.findByPk
        ? await models.User.findByPk(agency.userId, { transaction: t })
        : null;

    if (ownerUser && ownerUser.status === 'inactive') {
      result = {
        archived: true,
        alreadyArchived: true,
        agencyId: agency.id,
        status: agency.status,
        accountStatus: 'inactive',
        dependencies,
      };
      return;
    }

    if (ownerUser) {
      await ownerUser.update({ status: 'inactive' }, { transaction: t });
      await revokeAgencySessions(models, ownerUser.id, t);
    }

    await logAudit(
      {
        actorUserId,
        action: 'agency.archived_deleted',
        entityType: 'agency',
        entityId: agency.id,
        beforeState: {
          status: agency.status,
          accountStatus: ownerUser?.status || 'unknown',
        },
        afterState: {
          status: 'suspended',
          accountStatus: 'inactive',
          archived: true,
          reason: cleanReason,
          dependencies,
          archivedAt: new Date().toISOString(),
        },
        ipAddress: context.ip,
      },
      { transaction: t },
    );

    result = {
      archived: true,
      alreadyArchived: false,
      agencyId: agency.id,
      status: agency.status,
      accountStatus: 'inactive',
      dependencies,
      preservedHistoricalRecords: true,
    };
  });

  return result;
}

export async function resendLifecycleEmail(id, actorUserId, context = {}) {
  const agency = await repository.findAgencyById(id);
  if (!agency) {
    throw new NotFoundError('Agency not found.', { code: AGENCY_ADMIN_ERROR_CODES.NOT_FOUND });
  }

  const eventType =
    agency.status === 'suspended'
      ? NOTIFICATION_EVENTS.AGENCY_SUSPENDED
      : agency.status === 'approved'
        ? NOTIFICATION_EVENTS.AGENCY_REACTIVATED
        : null;

  if (!eventType) {
    throw new ConflictError(`No lifecycle email available for agency status "${agency.status}".`);
  }

  await logAudit({
    actorUserId,
    action: 'agency.lifecycle_email_retried',
    entityType: 'agency',
    entityId: agency.id,
    beforeState: { status: agency.status },
    afterState: { eventType, retriedAt: new Date().toISOString() },
    ipAddress: context.ip,
  });

  emitNotificationEvent(eventType, {
    agencyId: agency.id,
    reason: context.reason || null,
    isRetry: true,
  });

  return { agencyId: agency.id, eventType, notificationStatus: 'queued' };
}

export async function verifyDocument(agencyId, documentId, actorUserId, context = {}) {
  const models = initModels();
  let updatedDoc;

  await withTransaction(async (t) => {
    const doc = await models.AgencyDocument.findOne({
      where: { id: documentId, agencyId },
      transaction: t,
    });
    if (!doc) {
      throw new NotFoundError('Agency document not found.', {
        code: AGENCY_ADMIN_ERROR_CODES.DOCUMENT_NOT_FOUND,
      });
    }

    const beforeState = doc.toJSON();
    await doc.update(
      {
        status: 'approved',
        verifiedBy: actorUserId,
        verifiedAt: new Date(),
      },
      { transaction: t },
    );
    updatedDoc = doc;

    await logAudit(
      {
        actorUserId,
        action: 'document.verified',
        entityType: 'document',
        entityId: doc.id,
        beforeState: { status: beforeState.status },
        afterState: { status: 'approved', verifiedBy: actorUserId },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  emitNotificationEvent(NOTIFICATION_EVENTS.DOCUMENT_VERIFIED, { agencyId, documentId });
  return updatedDoc;
}

export async function rejectDocument(agencyId, documentId, note = null, actorUserId, context = {}) {
  const models = initModels();
  let updatedDoc;

  await withTransaction(async (t) => {
    const doc = await models.AgencyDocument.findOne({
      where: { id: documentId, agencyId },
      transaction: t,
    });
    if (!doc) {
      throw new NotFoundError('Agency document not found.', {
        code: AGENCY_ADMIN_ERROR_CODES.DOCUMENT_NOT_FOUND,
      });
    }

    const beforeState = doc.toJSON();
    await doc.update(
      {
        status: 'rejected',
        verifiedBy: actorUserId,
        verifiedAt: new Date(),
        verificationNote: note,
      },
      { transaction: t },
    );
    updatedDoc = doc;

    await logAudit(
      {
        actorUserId,
        action: 'document.rejected',
        entityType: 'document',
        entityId: doc.id,
        beforeState: { status: beforeState.status },
        afterState: { status: 'rejected', verificationNote: note },
        ipAddress: context.ip,
      },
      { transaction: t },
    );
  });

  emitNotificationEvent(NOTIFICATION_EVENTS.DOCUMENT_REJECTED, { agencyId, documentId, note });
  return updatedDoc;
}
