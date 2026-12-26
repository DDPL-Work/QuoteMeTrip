import { Rating, Job, Booking, AgencyProfile, User, AuditLog } from '../../db/models/index.js';
import { logAudit } from '../audit/audit.service.js';

export class RatingService {
  _validateRatingValue(ratingValue) {
    const num = Number(ratingValue);
    if (!Number.isInteger(num) || num < 1 || num > 5) {
      throw new Error('Rating must be an integer between 1 and 5');
    }
    return num;
  }

  _buildDistribution(ratings = []) {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    for (const r of ratings) {
      const val = Number(r.rating);
      if (val >= 1 && val <= 5) {
        counts[val] += 1;
        sum += val;
      }
    }
    const ratingCount = ratings.length;
    const averageRating = ratingCount === 0 ? 0 : Number((sum / ratingCount).toFixed(1));
    return { averageRating, ratingCount, distribution: counts };
  }

  async submitRating(jobId, travellerId, ratingValue) {
    const validRating = this._validateRatingValue(ratingValue);

    const job = await Job.findOne({
      where: { id: jobId, travellerId },
    });

    if (!job) {
      throw new Error('Job not found or does not belong to you');
    }

    if (job.status !== 'completed') {
      throw new Error('Can only rate completed jobs');
    }

    const existing = await Rating.findOne({ where: { jobId } });
    if (existing) {
      throw new Error('Job already rated');
    }

    return Rating.create({
      jobId: job.id,
      travelRequestId: job.travelRequestId,
      travellerId: job.travellerId,
      agencyId: job.agencyId,
      rating: validRating,
    });
  }

  async submitBookingRating(bookingId, travellerId, ratingValue, feedback = {}) {
    const validRating = this._validateRatingValue(ratingValue);
    const cleanTitle = typeof feedback?.title === 'string' ? feedback.title.trim().slice(0, 120) : '';
    const cleanComment =
      typeof feedback?.comment === 'string' ? feedback.comment.trim().slice(0, 1000) : '';

    // Booking ownership column is `customerId` (field: `customer_id`), NOT `travellerId`.
    const booking = await Booking.findOne({
      where: { id: bookingId, customerId: travellerId },
    });

    if (!booking) {
      const err = new Error('Booking not found or does not belong to you');
      err.statusCode = 403;
      throw err;
    }

    if (booking.status !== 'completed') {
      const err = new Error('Can only rate completed bookings');
      err.statusCode = 400;
      throw err;
    }

    // Resolve the exact associated Job strictly matching this booking's travelRequestId,
    // customerId, and agency (partnerId). Never fall back to unrelated jobs.
    if (!booking.travelRequestId) {
      const err = new Error(
        'This booking is not linked to a completed trip request record yet and cannot be rated.',
      );
      err.statusCode = 409;
      throw err;
    }

    const job = await Job.findOne({
      where: {
        travelRequestId: booking.travelRequestId,
        travellerId: booking.customerId,
        agencyId: booking.partnerId,
      },
    });

    if (!job || job.status !== 'completed') {
      const err = new Error(
        'No completed trip job record matches this booking yet. Reviews require an exact completed booking-to-trip association.',
      );
      err.statusCode = 409;
      throw err;
    }

    const existing = await Rating.findOne({ where: { jobId: job.id } });
    if (existing) {
      const err = new Error('This booking has already been reviewed');
      err.statusCode = 409;
      throw err;
    }

    // Never trust frontend-supplied travellerId or agencyId; always derive from verified booking/job.
    const created = await Rating.create({
      jobId: job.id,
      travelRequestId: booking.travelRequestId,
      travellerId: booking.customerId,
      agencyId: booking.partnerId,
      rating: validRating,
    });

    // Persist optional written feedback safely in the audit trail without modifying DB schema.
    if (cleanTitle || cleanComment) {
      await logAudit({
        actorUserId: booking.customerId,
        action: 'rating.review_submitted',
        entityType: 'booking',
        entityId: booking.id,
        afterState: {
          ratingId: created?.id || null,
          jobId: job.id,
          agencyId: booking.partnerId,
          rating: validRating,
          title: cleanTitle || null,
          comment: cleanComment || null,
        },
      }).catch(() => {});
    }

    const plainCreated = typeof created?.toJSON === 'function' ? created.toJSON() : { ...created };
    return {
      ...plainCreated,
      celebrationEligible: validRating > 4,
    };
  }

  async getRatingForJob(jobId) {
    return Rating.findOne({ where: { jobId } });
  }

  async _attachFeedbackFromAudit(ratings = []) {
    if (!Array.isArray(ratings) || ratings.length === 0 || !AuditLog?.findAll) {
      return ratings;
    }

    let logs = [];
    try {
      logs = await AuditLog.findAll({
        where: { action: 'rating.review_submitted' },
        attributes: ['entityId', 'afterState'],
        order: [['id', 'DESC']],
      });
    } catch {
      return ratings;
    }

    const byRatingId = new Map();
    const byJobId = new Map();
    for (const log of logs) {
      const state = log?.afterState || {};
      const entry = {
        title: state.title || null,
        comment: state.comment || null,
        bookingId: log.entityId || null,
      };
      if (state.ratingId != null && !byRatingId.has(Number(state.ratingId))) {
        byRatingId.set(Number(state.ratingId), entry);
      }
      if (state.jobId != null && !byJobId.has(Number(state.jobId))) {
        byJobId.set(Number(state.jobId), entry);
      }
    }

    return ratings.map((r) => {
      const plain = typeof r.toJSON === 'function' ? r.toJSON() : { ...r };
      const fb = byRatingId.get(Number(plain.id)) || byJobId.get(Number(plain.jobId)) || null;
      return {
        ...plain,
        title: plain.title || fb?.title || null,
        comment: plain.comment || fb?.comment || null,
        bookingId: plain.bookingId || fb?.bookingId || null,
      };
    });
  }

  async getTravellerRatings(travellerId) {
    const rows = await Rating.findAll({
      where: { travellerId },
      include: [
        { model: AgencyProfile, as: 'agency', attributes: ['id', 'agencyName'] },
        { model: Job, as: 'job', attributes: ['id', 'status', 'completedAt', 'travelRequestId'] },
      ],
      order: [['created_at', 'DESC']],
    });
    return this._attachFeedbackFromAudit(rows);
  }

  async getAgencyRatingSummary(agencyId) {
    const ratings = await Rating.findAll({ where: { agencyId } });
    return this._buildDistribution(ratings);
  }

  async getRatingsForAgencyUser(userId) {
    const agency = await AgencyProfile.findOne({ where: { userId } });
    if (!agency) {
      return {
        agencyId: null,
        summary: { averageRating: 0, ratingCount: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
        ratings: [],
      };
    }

    const rows = await Rating.findAll({
      where: { agencyId: agency.id },
      include: [
        { model: User, as: 'traveller', attributes: ['id', 'name'] },
        { model: Job, as: 'job', attributes: ['id', 'status', 'completedAt', 'travelRequestId'] },
      ],
      order: [['created_at', 'DESC']],
    });

    const ratings = await this._attachFeedbackFromAudit(rows);

    return {
      agencyId: agency.id,
      agencyName: agency.agencyName,
      summary: this._buildDistribution(ratings),
      ratings,
    };
  }

  async getAllRatings() {
    const rows = await Rating.findAll({
      include: [
        { model: AgencyProfile, as: 'agency', attributes: ['id', 'agencyName'] },
        { model: User, as: 'traveller', attributes: ['id', 'name'] },
        { model: Job, as: 'job', attributes: ['id', 'status', 'completedAt'] },
      ],
      order: [['created_at', 'DESC']],
    });
    return this._attachFeedbackFromAudit(rows);
  }

  async getGlobalRatingSummary() {
    const ratings = await Rating.findAll();
    const { averageRating, ratingCount, distribution } = this._buildDistribution(ratings);
    return { totalRatings: ratingCount, averageRating, distribution };
  }
}

export const ratingService = new RatingService();
