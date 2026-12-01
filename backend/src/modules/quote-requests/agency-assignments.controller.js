/**
 * Agency / Partner Assignments Controller (Phase 3).
 *
 * Exposes endpoints for partners to list assignments, review requests,
 * and accept or decline with a reason.
 */
import { initModels } from '../../db/models/index.js';
import { NotFoundError, ForbiddenError } from '../../utils/errors.js';
import { PartnerMatchingService } from './partner-matching.service.js';

async function resolvePartner(userId, role) {
  if (role && role !== 'agency') {
    throw new ForbiddenError('Only agency partner accounts can access this resource.');
  }
  const models = initModels();
  const agency = await models.AgencyProfile.findOne({ where: { userId } });
  if (!agency) {
    throw new NotFoundError('Partner agency profile not found.');
  }
  return agency;
}

export async function listMyAssignments(req, res, next) {
  try {
    const partner = await resolvePartner(req.user.id, req.user.role);
    const { status, page, limit } = req.query;
    const result = await PartnerMatchingService.listAgencyAssignments(partner.id, {
      status,
      page,
      limit,
    });
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMyAssignment(req, res, next) {
  try {
    const partner = await resolvePartner(req.user.id, req.user.role);
    const { id } = req.params;
    const assignment = await PartnerMatchingService.getAgencyAssignmentById(id, partner.id);

    return res.status(200).json({
      success: true,
      data: { assignment },
    });
  } catch (err) {
    return next(err);
  }
}

export async function respondToAssignment(req, res, next) {
  try {
    const partner = await resolvePartner(req.user.id, req.user.role);
    const { id } = req.params;
    const { action, declineReason } = req.body;
    const assignment = await PartnerMatchingService.respondToAssignment(id, partner.id, {
      action,
      declineReason,
    });
    return res.status(200).json({
      success: true,
      data: { assignment },
      message: `Assignment successfully ${assignment.status}.`,
    });
  } catch (err) {
    return next(err);
  }
}
