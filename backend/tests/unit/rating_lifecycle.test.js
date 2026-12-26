import test from 'node:test';
import assert from 'node:assert/strict';
import { RatingService } from '../../src/modules/ratings/rating.service.js';
import { Booking, Job, Rating } from '../../src/db/models/index.js';

const svc = new RatingService();

test('_validateRatingValue accepts integers 1..5', () => {
  for (const v of [1, 2, 3, 4, 5]) {
    assert.equal(svc._validateRatingValue(v), v);
  }
});

test('_validateRatingValue rejects out-of-range or non-integer values', () => {
  for (const bad of [0, 6, -1, 3.5, NaN, 'abc', null]) {
    assert.throws(() => svc._validateRatingValue(bad), /between 1 and 5/i);
  }
});

test('_buildDistribution computes accurate average and star counts', () => {
  const result = svc._buildDistribution([
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
    { rating: 2 },
  ]);
  assert.equal(result.ratingCount, 4);
  assert.equal(result.averageRating, 4);
  assert.deepEqual(result.distribution, { 1: 0, 2: 1, 3: 0, 4: 1, 5: 2 });
});

test('submitBookingRating queries Booking by customerId (not travellerId)', async () => {
  const origFindBooking = Booking.findOne;
  let capturedWhere = null;
  Booking.findOne = async (opts) => {
    capturedWhere = opts.where;
    return null;
  };
  try {
    await assert.rejects(
      () => svc.submitBookingRating(86, 11, 4),
      (err) => err.statusCode === 403 && /does not belong to you/i.test(err.message),
    );
    assert.deepEqual(capturedWhere, { id: 86, customerId: 11 });
  } finally {
    Booking.findOne = origFindBooking;
  }
});

test('submitBookingRating rejects booking without matching travelRequestId', async () => {
  const origFindBooking = Booking.findOne;
  Booking.findOne = async () => ({
    id: 86,
    customerId: 11,
    partnerId: 660,
    travelRequestId: null,
    status: 'completed',
  });
  try {
    await assert.rejects(
      () => svc.submitBookingRating(86, 11, 5),
      (err) => err.statusCode === 409 && /not linked to a completed trip/i.test(err.message),
    );
  } finally {
    Booking.findOne = origFindBooking;
  }
});

test('submitBookingRating derives agencyId from booking.partnerId and enforces duplicate guard', async () => {
  const origFindBooking = Booking.findOne;
  const origFindJob = Job.findOne;
  const origFindRating = Rating.findOne;
  const origCreateRating = Rating.create;
  let capturedQuery = null;
  let createdPayload = null;

  Booking.findOne = async () => ({
    id: 86,
    customerId: 11,
    partnerId: 660,
    travelRequestId: 265,
    status: 'completed',
  });
  Job.findOne = async (opts) => {
    capturedQuery = opts.where;
    return { id: 55, travelRequestId: 265, travellerId: 11, agencyId: 660, status: 'completed' };
  };
  Rating.findOne = async () => null;
  Rating.create = async (data) => {
    createdPayload = data;
    return { id: 1, ...data };
  };

  try {
    const res = await svc.submitBookingRating(86, 11, 5);
    assert.deepEqual(capturedQuery, {
      travelRequestId: 265,
      travellerId: 11,
      agencyId: 660,
    });
    assert.deepEqual(createdPayload, {
      jobId: 55,
      travelRequestId: 265,
      travellerId: 11,
      agencyId: 660,
      rating: 5,
    });
    assert.equal(res.rating, 5);
    assert.equal(res.celebrationEligible, true);

    Rating.findOne = async () => ({ id: 1, jobId: 55 });
    await assert.rejects(
      () => svc.submitBookingRating(86, 11, 4),
      (err) => err.statusCode === 409 && /already been reviewed/i.test(err.message),
    );

    // 4-star rating should NOT trigger celebration
    Rating.findOne = async () => null;
    const res4 = await svc.submitBookingRating(86, 11, 4);
    assert.equal(res4.rating, 4);
    assert.equal(res4.celebrationEligible, false);
  } finally {
    Booking.findOne = origFindBooking;
    Job.findOne = origFindJob;
    Rating.findOne = origFindRating;
    Rating.create = origCreateRating;
  }
});
