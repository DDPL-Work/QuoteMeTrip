import * as service from './commission.service.js';
import { initModels } from '../../db/models/index.js';

export async function getCommissions(req, res, next) {
  try {
    const result = await service.listCommissions(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCommissionSummary(req, res, next) {
  try {
    const summary = await service.getCommissionSummary();
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}

export async function getAgencyCommissions(req, res, next) {
  try {
    const models = initModels();
    const agency = await models.AgencyProfile.findOne({ where: { userId: req.user.id } });
    if (!agency) {
      return res.json({ success: true, data: { items: [], pagination: { totalItems: 0 } } });
    }
    const query = { ...req.query, agencyId: agency.id };
    const result = await service.listCommissions(query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getAgencyCommissionSummary(req, res, next) {
  try {
    const models = initModels();
    const agency = await models.AgencyProfile.findOne({ where: { userId: req.user.id } });
    if (!agency) {
      return res.json({
        success: true,
        data: { totalRecords: 0, totalCommissionAmount: 0, pendingAmount: 0, paidAmount: 0 },
      });
    }
    const summary = await service.getCommissionSummary({ agencyId: agency.id });
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
}

export async function getCommission(req, res, next) {
  try {
    const commission = await service.getCommissionById(req.params.id);
    res.json({ success: true, data: commission });
  } catch (err) {
    next(err);
  }
}

export async function updateCommissionStatus(req, res, next) {
  try {
    const commission = await service.updateCommissionStatus(req.params.id, req.body, req.user.id, {
      ip: req.ip,
    });
    res.json({ success: true, data: commission });
  } catch (err) {
    next(err);
  }
}
