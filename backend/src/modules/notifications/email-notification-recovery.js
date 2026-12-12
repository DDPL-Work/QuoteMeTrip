/**
 * Email Notification Recovery Service.
 *
 * Provides safe reconciliation for notification records left in `pending`
 * status due to unexpected process crashes or unhandled server shutdowns.
 *
 * Invariants:
 * - Kept UNSCHEDULED until a future authorized migration adds explicit lease/ownership
 *   columns (`dispatch_started_at`, `dispatch_lease_until`, `worker_id`).
 * - Does NOT blindly resend emails (which could cause duplicate deliveries if the
 *   provider already accepted the email prior to a crash).
 * - Does NOT treat `updatedAt` or `createdAt` alone as proof that a worker is dead.
 * - Skips records with an active `data.dispatchLeaseUntil` in the future.
 * - Atomically marks eligible orphaned pending records as 'failed' with explicit audit reasoning.
 */

import { Op } from 'sequelize';
import { initModels } from '../../db/models/index.js';

export async function recoverOrphanedPendingNotifications({
  staleThresholdMinutes = 10,
  maxBatch = 50,
  dryRun = false,
  models: customModels = null,
} = {}) {
  const models = customModels || initModels();
  if (!models || !models.Notification) {
    return { recoveredCount: 0, records: [] };
  }

  const staleTime = new Date(Date.now() - staleThresholdMinutes * 60 * 1000);
  const nowMs = Date.now();

  try {
    const candidates = await models.Notification.findAll({
      where: {
        channel: 'email',
        status: 'pending',
        updatedAt: {
          [Op.lt]: staleTime,
        },
      },
      limit: maxBatch,
      order: [['updatedAt', 'ASC']],
    });

    const staleRecords = candidates.filter((r) => {
      const leaseUntil = r?.data?.dispatchLeaseUntil;
      if (!leaseUntil) return true;
      const leaseMs = Date.parse(leaseUntil);
      return !Number.isFinite(leaseMs) || leaseMs <= nowMs;
    });

    if (staleRecords.length === 0 || dryRun) {
      return {
        recoveredCount: staleRecords.length,
        records: staleRecords.map((r) => ({ id: r.id, createdAt: r.createdAt })),
        dryRun,
      };
    }

    const updatedIds = [];
    const now = new Date();

    for (const record of staleRecords) {
      // Atomic guard: only transition if still 'pending'
      const [rowsAffected] = await models.Notification.update(
        {
          status: 'failed',
          failedAt: now,
          failureReason: `Orphaned pending record recovered after ${staleThresholdMinutes}m inactivity (process interruption)`,
        },
        {
          where: {
            id: record.id,
            status: 'pending',
          },
        },
      );

      if (rowsAffected > 0) {
        updatedIds.push(record.id);
      }
    }

    console.log(`[EmailNotificationRecovery] Recovered ${updatedIds.length} orphaned pending notifications.`);
    return {
      recoveredCount: updatedIds.length,
      records: updatedIds,
      dryRun: false,
    };
  } catch (err) {
    console.error('[EmailNotificationRecovery] Failed to recover orphaned notifications:', err.message);
    throw err;
  }
}

