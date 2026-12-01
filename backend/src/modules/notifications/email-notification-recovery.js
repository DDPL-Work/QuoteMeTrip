/**
 * Email Notification Recovery Service.
 *
 * Provides safe reconciliation for notification records left in `pending`
 * status due to unexpected process crashes or unhandled server shutdowns.
 *
 * Invariants:
 * - Does NOT blindly resend emails (which could cause duplicate deliveries if the
 *   provider already accepted the email prior to a crash).
 * - Identifies stale pending records using configurable timestamp thresholds (default: 10m).
 * - Distinguishes active dispatches from orphaned records.
 * - Atomically marks orphaned pending records as 'failed' with explicit audit reasoning.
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

  try {
    const staleRecords = await models.Notification.findAll({
      where: {
        channel: 'email',
        status: 'pending',
        createdAt: {
          [Op.lt]: staleTime,
        },
      },
      limit: maxBatch,
      order: [['createdAt', 'ASC']],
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

