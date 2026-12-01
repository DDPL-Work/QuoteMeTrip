/**
 * Travel Services & Hero CTA Service (Phase 1)
 */
import { Op } from 'sequelize';
import { getSequelize } from '../../db/sequelize.js';
import { TravelService, HeroCtaConfig } from '../../db/models/index.js';
import { NotFoundError, ConflictError } from '../../utils/errors.js';

export class TravelServiceService {
  /**
   * Public: List all active & published travel services ordered by display_order
   */
  async getPublicServices() {
    return await TravelService.findAll({
      where: {
        isActive: true,
        isPublished: true,
      },
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
      attributes: [
        'id',
        'serviceCode',
        'name',
        'slug',
        'shortDescription',
        'description',
        'icon',
        'featuredImage',
        'galleryImages',
        'features',
        'inclusions',
        'exclusions',
        'displayOrder',
        'ctaLabel',
        'ctaUrl',
        'serviceConfig',
        'seoTitle',
        'seoDescription',
      ],
    });
  }

  /**
   * Public: Get service by slug (or serviceCode fallback)
   */
  async getPublicServiceBySlug(slugOrCode) {
    if (!slugOrCode) return null;
    const clean = String(slugOrCode).trim();

    const service = await TravelService.findOne({
      where: {
        [Op.or]: [
          { slug: clean },
          { serviceCode: clean.toUpperCase() },
        ],
        isActive: true,
        isPublished: true,
      },
      include: [
        {
          model: HeroCtaConfig,
          as: 'heroCtas',
          where: { isVisible: true, isActive: true },
          required: false,
          attributes: ['id', 'ctaCode', 'label', 'badgeText', 'destinationUrl'],
        },
      ],
    });

    return service;
  }

  /**
   * Public: List all visible & active homepage hero CTAs with linked service details
   */
  async getPublicHeroCtas() {
    const ctas = await HeroCtaConfig.findAll({
      where: {
        isVisible: true,
        isActive: true,
      },
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
      include: [
        {
          model: TravelService,
          as: 'service',
          required: false,
          attributes: [
            'id',
            'serviceCode',
            'name',
            'slug',
            'icon',
            'shortDescription',
            'serviceConfig',
            'isActive',
            'isPublished',
          ],
        },
      ],
    });

    // Client Requirement: Disabled or unpublished services must NOT be displayed in Hero CTA sections
    return ctas.filter((cta) => {
      if (cta.service && (!cta.service.isActive || !cta.service.isPublished)) {
        return false;
      }
      return true;
    });
  }

  /**
   * Admin: List all services (optionally filtered by search, including archived if requested)
   */
  async adminListServices({ includeArchived = false, search = '' } = {}) {
    const where = {};
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      where[Op.or] = [
        { name: { [Op.like]: q } },
        { serviceCode: { [Op.like]: q } },
        { slug: { [Op.like]: q } },
      ];
    }

    return await TravelService.findAll({
      paranoid: !includeArchived,
      where,
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
      include: [
        {
          model: HeroCtaConfig,
          as: 'heroCtas',
          attributes: ['id', 'ctaCode', 'label', 'isVisible', 'isActive', 'displayOrder'],
        },
      ],
    });
  }

  /**
   * Admin: Get service by ID with complete details
   */
  async adminGetServiceById(id, includeArchived = false) {
    const service = await TravelService.findByPk(id, {
      paranoid: !includeArchived,
      include: [
        {
          model: HeroCtaConfig,
          as: 'heroCtas',
        },
      ],
    });

    if (!service) {
      throw new NotFoundError(`Travel Service with ID "${id}" was not found.`);
    }

    return service;
  }

  /**
   * Admin: Create a new travel service
   */
  async adminCreateService(data) {
    // Check uniqueness for serviceCode and slug
    const existing = await TravelService.findOne({
      paranoid: false,
      where: {
        [Op.or]: [
          { serviceCode: data.serviceCode },
          { slug: data.slug },
        ],
      },
    });

    if (existing) {
      if (existing.serviceCode === data.serviceCode) {
        throw new ConflictError(`Service code "${data.serviceCode}" already exists.`);
      }
      throw new ConflictError(`Slug "${data.slug}" is already in use.`);
    }

    return await TravelService.create(data);
  }

  /**
   * Admin: Update an existing travel service
   */
  async adminUpdateService(id, data) {
    const service = await this.adminGetServiceById(id, false);

    // If serviceCode or slug is being changed, verify uniqueness
    if (
      (data.serviceCode && data.serviceCode !== service.serviceCode) ||
      (data.slug && data.slug !== service.slug)
    ) {
      const conflictWhere = [];
      if (data.serviceCode && data.serviceCode !== service.serviceCode) {
        conflictWhere.push({ serviceCode: data.serviceCode });
      }
      if (data.slug && data.slug !== service.slug) {
        conflictWhere.push({ slug: data.slug });
      }

      const existing = await TravelService.findOne({
        paranoid: false,
        where: {
          [Op.or]: conflictWhere,
          id: { [Op.ne]: id },
        },
      });

      if (existing) {
        if (existing.serviceCode === data.serviceCode) {
          throw new ConflictError(`Service code "${data.serviceCode}" already exists.`);
        }
        throw new ConflictError(`Slug "${data.slug}" is already in use.`);
      }
    }

    await service.update(data);
    return service;
  }

  /**
   * Admin: Toggle status flags (isActive, isPublished)
   */
  async adminToggleServiceStatus(id, { isActive, isPublished }) {
    const service = await this.adminGetServiceById(id, false);
    const updates = {};
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (isPublished !== undefined) updates.isPublished = Boolean(isPublished);

    await service.update(updates);
    return service;
  }

  /**
   * Admin: Soft-delete (archive) a service
   */
  async adminDeleteService(id) {
    const service = await this.adminGetServiceById(id, false);
    await service.destroy();
    return { success: true, message: `Service "${service.name}" has been safely archived.` };
  }

  /**
   * Admin: Reorder travel services
   */
  async adminReorderServices(items) {
    const sequelize = getSequelize();
    return await sequelize.transaction(async (t) => {
      for (const item of items) {
        await TravelService.update(
          { displayOrder: item.displayOrder },
          { where: { id: item.id }, transaction: t },
        );
      }
      return await TravelService.findAll({
        order: [['displayOrder', 'ASC'], ['id', 'ASC']],
        transaction: t,
      });
    });
  }

  /**
   * Admin: List all Hero CTA configs
   */
  async adminListHeroCtas() {
    return await HeroCtaConfig.findAll({
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
      include: [
        {
          model: TravelService,
          as: 'service',
          attributes: ['id', 'serviceCode', 'name', 'slug', 'icon'],
        },
      ],
    });
  }

  /**
   * Admin: Get Hero CTA config by ID
   */
  async adminGetHeroCtaById(id) {
    const cta = await HeroCtaConfig.findByPk(id, {
      include: [
        {
          model: TravelService,
          as: 'service',
        },
      ],
    });

    if (!cta) {
      throw new NotFoundError(`Hero CTA with ID "${id}" was not found.`);
    }

    return cta;
  }

  /**
   * Admin: Create Hero CTA
   */
  async adminCreateHeroCta(data) {
    const existing = await HeroCtaConfig.findOne({
      where: { ctaCode: data.ctaCode },
    });
    if (existing) {
      throw new ConflictError(`CTA code "${data.ctaCode}" already exists.`);
    }

    return await HeroCtaConfig.create(data);
  }

  /**
   * Admin: Update Hero CTA config
   */
  async adminUpdateHeroCta(id, data) {
    const cta = await this.adminGetHeroCtaById(id);

    if (data.ctaCode && data.ctaCode !== cta.ctaCode) {
      const existing = await HeroCtaConfig.findOne({
        where: {
          ctaCode: data.ctaCode,
          id: { [Op.ne]: id },
        },
      });
      if (existing) {
        throw new ConflictError(`CTA code "${data.ctaCode}" already exists.`);
      }
    }

    await cta.update(data);
    return await this.adminGetHeroCtaById(id);
  }

  /**
   * Admin: Delete Hero CTA config
   */
  async adminDeleteHeroCta(id) {
    const cta = await this.adminGetHeroCtaById(id);
    await cta.destroy();
    return { success: true, message: `Hero CTA "${cta.label}" was deleted.` };
  }

  /**
   * Admin: Reorder Hero CTAs atomically
   */
  async adminReorderHeroCtas(items) {
    const sequelize = getSequelize();
    return await sequelize.transaction(async (t) => {
      for (const item of items) {
        await HeroCtaConfig.update(
          { displayOrder: item.displayOrder },
          { where: { id: item.id }, transaction: t },
        );
      }
      return await HeroCtaConfig.findAll({
        order: [['displayOrder', 'ASC'], ['id', 'ASC']],
        include: [
          {
            model: TravelService,
            as: 'service',
            attributes: ['id', 'serviceCode', 'name', 'slug', 'icon'],
          },
        ],
        transaction: t,
      });
    });
  }
}

export const travelServiceService = new TravelServiceService();
export default travelServiceService;
