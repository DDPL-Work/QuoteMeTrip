/**
 * Partner Assignment Controller (Phase 3).
 *
 * REST endpoints for admin partner matching, manual assignment, reassignment,
 * and listing assignments.
 */
import { PartnerMatchingService } from './partner-matching.service.js';

export async function getSuggestions(req, res, next) {
  try {
    const { id } = req.params;
    const result = await PartnerMatchingService.getSuggestionsForRequest(id);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function createAssignments(req, res, next) {
  try {
    const { id } = req.params;
    const { partnerIds, serviceIds, assignments, deadlineAt, notes } = req.body;
    const result = await PartnerMatchingService.assignPartners(
      id,
      { partnerIds, serviceIds, assignments, deadlineAt, notes },
      req.user?.id,
    );
    return res.status(201).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listAssignments(req, res, next) {
  try {
    const { id } = req.params;
    const assignments = await PartnerMatchingService.listAssignments(id);
    return res.status(200).json({
      success: true,
      data: {
        quoteRequestId: Number(id),
        assignments,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function removeAssignment(req, res, next) {
  try {
    const { id, partnerId } = req.params;
    const result = await PartnerMatchingService.removeAssignment(id, partnerId, req.user?.id);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}
