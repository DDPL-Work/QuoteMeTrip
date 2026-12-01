/**
 * Travel Services & Hero CTA Validation (Phase 1)
 */
import { ValidationError } from '../../utils/errors.js';

export function slugify(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

export function validateServicePayload(body, isUpdate = false) {
  if (!body || typeof body !== 'object') {
    throw new ValidationError('Payload must be a JSON object.');
  }

  const {
    serviceCode,
    name,
    slug,
    shortDescription,
    description,
    icon,
    featuredImage,
    galleryImages,
    features,
    inclusions,
    exclusions,
    displayOrder,
    isActive,
    isPublished,
    seoTitle,
    seoDescription,
    ctaLabel,
    ctaUrl,
    serviceConfig,
  } = body;

  const data = {};

  if (!isUpdate || serviceCode !== undefined) {
    if (!serviceCode || typeof serviceCode !== 'string' || !serviceCode.trim()) {
      throw new ValidationError('serviceCode is required and must be a non-empty string.');
    }
    const cleanCode = serviceCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (cleanCode.length > 50) {
      throw new ValidationError('serviceCode must not exceed 50 characters.');
    }
    data.serviceCode = cleanCode;
  }

  if (!isUpdate || name !== undefined) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new ValidationError('name is required and must be a non-empty string.');
    }
    if (name.trim().length > 120) {
      throw new ValidationError('name must not exceed 120 characters.');
    }
    data.name = name.trim();
  }

  if (!isUpdate || slug !== undefined) {
    const rawSlug = slug && typeof slug === 'string' && slug.trim() ? slug : (name || data.name || '');
    const cleanSlug = slugify(rawSlug);
    if (!cleanSlug) {
      throw new ValidationError('Valid slug is required.');
    }
    if (cleanSlug.length > 120) {
      throw new ValidationError('slug must not exceed 120 characters.');
    }
    data.slug = cleanSlug;
  }

  if (shortDescription !== undefined) {
    data.shortDescription = shortDescription ? String(shortDescription).trim().slice(0, 255) : null;
  }

  if (description !== undefined) {
    data.description = description ? String(description).trim() : null;
  }

  if (icon !== undefined) {
    data.icon = icon ? String(icon).trim().slice(0, 100) : 'FiCompass';
  }

  if (featuredImage !== undefined) {
    data.featuredImage = featuredImage ? String(featuredImage).trim().slice(0, 255) : null;
  }

  if (galleryImages !== undefined) {
    if (galleryImages === null) {
      data.galleryImages = [];
    } else if (Array.isArray(galleryImages)) {
      data.galleryImages = galleryImages.map((img) => String(img).trim()).filter(Boolean);
    } else {
      throw new ValidationError('galleryImages must be an array of image URLs.');
    }
  }

  if (features !== undefined) {
    if (features === null) {
      data.features = [];
    } else if (Array.isArray(features)) {
      data.features = features;
    } else {
      throw new ValidationError('features must be an array.');
    }
  }

  if (inclusions !== undefined) {
    if (inclusions === null) {
      data.inclusions = [];
    } else if (Array.isArray(inclusions)) {
      data.inclusions = inclusions.map((item) => String(item).trim()).filter(Boolean);
    } else {
      throw new ValidationError('inclusions must be an array of strings.');
    }
  }

  if (exclusions !== undefined) {
    if (exclusions === null) {
      data.exclusions = [];
    } else if (Array.isArray(exclusions)) {
      data.exclusions = exclusions.map((item) => String(item).trim()).filter(Boolean);
    } else {
      throw new ValidationError('exclusions must be an array of strings.');
    }
  }

  if (displayOrder !== undefined) {
    const order = Number(displayOrder);
    if (!Number.isInteger(order) || order < 0) {
      throw new ValidationError('displayOrder must be a non-negative integer.');
    }
    data.displayOrder = order;
  }

  if (isActive !== undefined) {
    data.isActive = Boolean(isActive);
  }

  if (isPublished !== undefined) {
    data.isPublished = Boolean(isPublished);
  }

  if (seoTitle !== undefined) {
    data.seoTitle = seoTitle ? String(seoTitle).trim().slice(0, 255) : null;
  }

  if (seoDescription !== undefined) {
    data.seoDescription = seoDescription ? String(seoDescription).trim().slice(0, 500) : null;
  }

  if (ctaLabel !== undefined) {
    data.ctaLabel = ctaLabel ? String(ctaLabel).trim().slice(0, 100) : 'Request Quote';
  }

  if (ctaUrl !== undefined) {
    data.ctaUrl = ctaUrl ? String(ctaUrl).trim().slice(0, 255) : null;
  }

  if (serviceConfig !== undefined) {
    if (serviceConfig === null || typeof serviceConfig === 'object') {
      data.serviceConfig = serviceConfig;
    } else {
      throw new ValidationError('serviceConfig must be a valid JSON object or null.');
    }
  }

  return data;
}

export function validateHeroCtaPayload(body, isUpdate = false) {
  if (!body || typeof body !== 'object') {
    throw new ValidationError('Payload must be a JSON object.');
  }

  const {
    ctaCode,
    label,
    serviceId,
    destinationUrl,
    badgeText,
    displayOrder,
    isVisible,
    isActive,
  } = body;

  const data = {};

  if (!isUpdate || ctaCode !== undefined) {
    if (!ctaCode || typeof ctaCode !== 'string' || !ctaCode.trim()) {
      throw new ValidationError('ctaCode is required and must be a non-empty string.');
    }
    const cleanCode = ctaCode.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (cleanCode.length > 50) {
      throw new ValidationError('ctaCode must not exceed 50 characters.');
    }
    data.ctaCode = cleanCode;
  }

  if (!isUpdate || label !== undefined) {
    if (!label || typeof label !== 'string' || !label.trim()) {
      throw new ValidationError('label is required and must be a non-empty string.');
    }
    if (label.trim().length > 100) {
      throw new ValidationError('label must not exceed 100 characters.');
    }
    data.label = label.trim();
  }

  if (serviceId !== undefined) {
    if (serviceId === null || serviceId === '') {
      data.serviceId = null;
    } else {
      const sId = Number(serviceId);
      if (!Number.isInteger(sId) || sId <= 0) {
        throw new ValidationError('serviceId must be a positive integer or null.');
      }
      data.serviceId = sId;
    }
  }

  if (destinationUrl !== undefined) {
    if (!destinationUrl || typeof destinationUrl !== 'string' || !destinationUrl.trim()) {
      throw new ValidationError('destinationUrl cannot be empty.');
    }
    data.destinationUrl = destinationUrl.trim().slice(0, 255);
  }

  if (badgeText !== undefined) {
    data.badgeText = badgeText ? String(badgeText).trim().slice(0, 100) : null;
  }

  if (displayOrder !== undefined) {
    const order = Number(displayOrder);
    if (!Number.isInteger(order) || order < 0) {
      throw new ValidationError('displayOrder must be a non-negative integer.');
    }
    data.displayOrder = order;
  }

  if (isVisible !== undefined) {
    data.isVisible = Boolean(isVisible);
  }

  if (isActive !== undefined) {
    data.isActive = Boolean(isActive);
  }

  return data;
}

export function validateReorderPayload(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.items)) {
    throw new ValidationError('Payload must contain an "items" array.');
  }

  if (body.items.length === 0) {
    throw new ValidationError('"items" array cannot be empty.');
  }

  const items = body.items.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new ValidationError(`Item at index ${index} must be an object with id and displayOrder.`);
    }
    const id = Number(item.id);
    const displayOrder = Number(item.displayOrder !== undefined ? item.displayOrder : index);

    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError(`Item at index ${index} must have a valid positive integer id.`);
    }
    if (!Number.isInteger(displayOrder) || displayOrder < 0) {
      throw new ValidationError(`Item at index ${index} must have a non-negative displayOrder.`);
    }

    return { id, displayOrder };
  });

  return items;
}
