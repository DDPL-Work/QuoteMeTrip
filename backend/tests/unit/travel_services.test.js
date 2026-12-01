/**
 * Travel Services & Hero CTA Unit Tests (Phase 1)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import assert from 'node:assert';
import { describe, test, before } from 'node:test';
import { initModels } from '../../src/db/models/index.js';
import {
  slugify,
  validateServicePayload,
  validateHeroCtaPayload,
  validateReorderPayload,
} from '../../src/modules/travel-services/travel-service.validation.js';
import { ValidationError, ConflictError } from '../../src/utils/errors.js';
import { travelServiceService } from '../../src/modules/travel-services/travel-service.service.js';

describe('Travel Services Input Validation', () => {
  test('slugify normalizes titles and special characters into URL-friendly slugs', () => {
    assert.strictEqual(slugify('Blue Cruise Charter!'), 'blue-cruise-charter');
    assert.strictEqual(slugify('  Full Turkey Package & Guided Tours  '), 'full-turkey-package-guided-tours');
    assert.strictEqual(slugify('Special Class / Cave Boutique'), 'special-class-cave-boutique');
    assert.strictEqual(slugify('---hello---world---'), 'hello-world');
  });

  test('validateServicePayload creates normalized service data', () => {
    const input = {
      serviceCode: 'yacht_charter',
      name: 'Luxury Yacht Charter',
      slug: 'luxury-yacht-charter',
      shortDescription: 'Sail with top luxury crew',
      description: 'Comprehensive luxury yacht journey in the Aegean.',
      icon: 'FiAnchor',
      featuredImage: '/images/yacht.jpg',
      galleryImages: ['/images/y1.jpg', '/images/y2.jpg'],
      features: ['Private chef', 'Water sports'],
      inclusions: ['Fuel', 'Captain'],
      exclusions: ['Tips'],
      displayOrder: 7,
      isActive: true,
      isPublished: true,
      ctaLabel: 'Charter Yacht',
      ctaUrl: '/travel-services/luxury-yacht-charter',
    };

    const validated = validateServicePayload(input, false);

    assert.strictEqual(validated.serviceCode, 'YACHT_CHARTER');
    assert.strictEqual(validated.name, 'Luxury Yacht Charter');
    assert.strictEqual(validated.slug, 'luxury-yacht-charter');
    assert.strictEqual(validated.icon, 'FiAnchor');
    assert.strictEqual(validated.displayOrder, 7);
    assert.strictEqual(validated.isActive, true);
    assert.strictEqual(validated.isPublished, true);
    assert.deepStrictEqual(validated.inclusions, ['Fuel', 'Captain']);
    assert.deepStrictEqual(validated.exclusions, ['Tips']);
  });

  test('validateServicePayload rejects missing or empty serviceCode', () => {
    assert.throws(
      () => validateServicePayload({ name: 'Test' }, false),
      (err) => err instanceof ValidationError && /serviceCode is required/.test(err.message),
    );

    assert.throws(
      () => validateServicePayload({ serviceCode: '   ', name: 'Test' }, false),
      (err) => err instanceof ValidationError && /serviceCode is required/.test(err.message),
    );
  });

  test('validateServicePayload rejects invalid inclusions or exclusions type', () => {
    assert.throws(
      () => validateServicePayload({ serviceCode: 'TEST', name: 'Test', inclusions: 'Not an array' }, false),
      (err) => err instanceof ValidationError && /inclusions must be an array/.test(err.message),
    );

    assert.throws(
      () => validateServicePayload({ serviceCode: 'TEST', name: 'Test', exclusions: 'Not an array' }, false),
      (err) => err instanceof ValidationError && /exclusions must be an array/.test(err.message),
    );
  });

  test('validateServicePayload rejects negative displayOrder', () => {
    assert.throws(
      () => validateServicePayload({ serviceCode: 'TEST', name: 'Test', displayOrder: -5 }, false),
      (err) => err instanceof ValidationError && /non-negative integer/.test(err.message),
    );
  });
});

describe('Hero CTA Input Validation', () => {
  test('validateHeroCtaPayload creates normalized Hero CTA data', () => {
    const input = {
      ctaCode: 'CUSTOM_CRUISE',
      label: 'Bespoke Cruise',
      serviceId: '2',
      destinationUrl: '/travel-services/blue-cruise',
      badgeText: 'Top Pick',
      displayOrder: '3',
      isVisible: true,
      isActive: true,
    };

    const validated = validateHeroCtaPayload(input, false);

    assert.strictEqual(validated.ctaCode, 'custom_cruise');
    assert.strictEqual(validated.label, 'Bespoke Cruise');
    assert.strictEqual(validated.serviceId, 2);
    assert.strictEqual(validated.destinationUrl, '/travel-services/blue-cruise');
    assert.strictEqual(validated.badgeText, 'Top Pick');
    assert.strictEqual(validated.displayOrder, 3);
    assert.strictEqual(validated.isVisible, true);
    assert.strictEqual(validated.isActive, true);
  });

  test('validateHeroCtaPayload allows null serviceId for standalone CTAs', () => {
    const input = {
      ctaCode: 'custom_link',
      label: 'Special Offers',
      serviceId: null,
      destinationUrl: '/special-offers',
    };

    const validated = validateHeroCtaPayload(input, false);
    assert.strictEqual(validated.serviceId, null);
  });

  test('validateHeroCtaPayload rejects missing label or ctaCode', () => {
    assert.throws(
      () => validateHeroCtaPayload({ ctaCode: 'test' }, false),
      (err) => err instanceof ValidationError && /label is required/.test(err.message),
    );

    assert.throws(
      () => validateHeroCtaPayload({ label: 'Test' }, false),
      (err) => err instanceof ValidationError && /ctaCode is required/.test(err.message),
    );
  });
});

describe('Reorder Items Validation', () => {
  test('validateReorderPayload validates array of items with valid id and displayOrder', () => {
    const input = {
      items: [
        { id: 1, displayOrder: 1 },
        { id: 2, displayOrder: 2 },
      ],
    };

    const validated = validateReorderPayload(input);
    assert.strictEqual(validated.length, 2);
    assert.strictEqual(validated[0].id, 1);
    assert.strictEqual(validated[0].displayOrder, 1);
  });

  test('validateReorderPayload rejects non-array or empty items', () => {
    assert.throws(
      () => validateReorderPayload({ items: [] }),
      (err) => err instanceof ValidationError && /cannot be empty/.test(err.message),
    );

    assert.throws(
      () => validateReorderPayload({}),
      (err) => err instanceof ValidationError && /must contain an "items" array/.test(err.message),
    );
  });
});

describe('Travel Services Public and Admin Service Methods', () => {
  before(() => {
    initModels();
  });
  test('public services list returns initial foundation services', async () => {
    const services = await travelServiceService.getPublicServices();
    assert.ok(Array.isArray(services));
    assert.ok(services.length >= 6);

    const codes = services.map((s) => s.serviceCode);
    assert.ok(codes.includes('BLUE_CRUISE'));
    assert.ok(codes.includes('FULL_TURKEY_PACKAGE'));
    assert.ok(codes.includes('HOTEL_RESERVATION'));
    assert.ok(codes.includes('VEHICLE_WITH_DRIVER'));
    assert.ok(codes.includes('GUIDE_ACTIVITIES'));
    assert.ok(codes.includes('AIRPORT_TRANSFER'));

    // Check ordering: displayOrder should be ascending
    for (let i = 1; i < services.length; i++) {
      assert.ok(services[i].displayOrder >= services[i - 1].displayOrder);
    }
  });

  test('public lookup by slug returns Blue Cruise with hero CTAs', async () => {
    const service = await travelServiceService.getPublicServiceBySlug('blue-cruise');
    assert.ok(service);
    assert.strictEqual(service.serviceCode, 'BLUE_CRUISE');
    assert.strictEqual(service.slug, 'blue-cruise');
    assert.ok(Array.isArray(service.heroCtas));
  });

  test('public hero CTAs list returns all 6 visible CTAs', async () => {
    const ctas = await travelServiceService.getPublicHeroCtas();
    assert.ok(Array.isArray(ctas));
    assert.ok(ctas.length >= 6);

    const codes = ctas.map((c) => c.ctaCode);
    assert.ok(codes.includes('BLUE_CRUISE'));
    assert.ok(codes.includes('FULL_PACKAGE'));
    assert.ok(codes.includes('HOTEL_ONLY'));
    assert.ok(codes.includes('VEHICLE_DRIVER'));
    assert.ok(codes.includes('GUIDE_ACTIVITIES'));
    assert.ok(codes.includes('AIRPORT_TRANSFER'));
  });

  test('admin create rejects duplicate serviceCode with ConflictError', async () => {
    await assert.rejects(
      async () => {
        await travelServiceService.adminCreateService({
          serviceCode: 'BLUE_CRUISE',
          name: 'Another Blue Cruise',
          slug: 'another-blue-cruise-slug',
        });
      },
      (err) => err instanceof ConflictError && /already exists/.test(err.message),
    );
  });

  test('admin create rejects duplicate slug with ConflictError', async () => {
    await assert.rejects(
      async () => {
        await travelServiceService.adminCreateService({
          serviceCode: 'BRAND_NEW_CODE',
          name: 'Duplicate Slug Test',
          slug: 'blue-cruise',
        });
      },
      (err) => err instanceof ConflictError && /already in use/.test(err.message),
    );
  });
});
