/**
 * TravelService Model (Phase 1 — Dynamic Travel Services Management & CMS)
 *
 * Provides database-backed storage and configuration for all service offerings.
 * Controlled dynamically via the Admin Panel and consumed by public service directories,
 * detail pages, and quotation workflows.
 */
import { DataTypes, Model } from 'sequelize';

export const SERVICE_STATUSES = ['draft', 'published', 'archived'];

export class TravelService extends Model {
  static initModel(sequelize) {
    if (TravelService.sequelize === sequelize) {
      return TravelService;
    }

    TravelService.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        serviceCode: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
          field: 'service_code',
        },
        name: {
          type: DataTypes.STRING(120),
          allowNull: false,
          validate: { notEmpty: true },
        },
        slug: {
          type: DataTypes.STRING(120),
          allowNull: false,
          unique: true,
          validate: { notEmpty: true },
        },
        shortDescription: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'short_description',
        },
        description: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
        icon: {
          type: DataTypes.STRING(100),
          allowNull: true,
          defaultValue: 'FiCompass',
        },
        featuredImage: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'featured_image',
        },
        galleryImages: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'gallery_images',
        },
        features: {
          type: DataTypes.JSON,
          allowNull: true,
        },
        inclusions: {
          type: DataTypes.JSON,
          allowNull: true,
        },
        exclusions: {
          type: DataTypes.JSON,
          allowNull: true,
        },
        displayOrder: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,
          field: 'display_order',
        },
        isActive: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
          field: 'is_active',
        },
        isPublished: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
          field: 'is_published',
        },
        seoTitle: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'seo_title',
        },
        seoDescription: {
          type: DataTypes.STRING(500),
          allowNull: true,
          field: 'seo_description',
        },
        ctaLabel: {
          type: DataTypes.STRING(100),
          allowNull: true,
          defaultValue: 'Request Quote',
          field: 'cta_label',
        },
        ctaUrl: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'cta_url',
        },
        serviceConfig: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'service_config',
        },
      },
      {
        sequelize,
        tableName: 'travel_services',
        modelName: 'TravelService',
        timestamps: true,
        paranoid: true, // Soft-delete support (deleted_at)
        underscored: true,
        indexes: [
          { unique: true, fields: ['service_code'] },
          { unique: true, fields: ['slug'] },
          { fields: ['is_active', 'is_published', 'display_order'] },
        ],
      },
    );

    return TravelService;
  }
}
