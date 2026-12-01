/**
 * HeroCtaConfig Model (Phase 1 — Homepage Hero CTA Management)
 *
 * Provides database-backed storage and controls for homepage service selection tabs/CTAs.
 * Administrators can change labels, visibility, ordering, badges, and target URLs.
 */
import { DataTypes, Model } from 'sequelize';

export class HeroCtaConfig extends Model {
  static initModel(sequelize) {
    if (HeroCtaConfig.sequelize === sequelize) {
      return HeroCtaConfig;
    }

    HeroCtaConfig.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        ctaCode: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
          field: 'cta_code',
        },
        label: {
          type: DataTypes.STRING(100),
          allowNull: false,
          validate: { notEmpty: true },
        },
        serviceId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'service_id',
          references: {
            model: 'travel_services',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        destinationUrl: {
          type: DataTypes.STRING(255),
          allowNull: false,
          defaultValue: '/plan-trip',
          field: 'destination_url',
        },
        badgeText: {
          type: DataTypes.STRING(100),
          allowNull: true,
          field: 'badge_text',
        },
        displayOrder: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,
          field: 'display_order',
        },
        isVisible: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
          field: 'is_visible',
        },
        isActive: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
          field: 'is_active',
        },
      },
      {
        sequelize,
        tableName: 'hero_cta_configs',
        modelName: 'HeroCtaConfig',
        timestamps: true,
        paranoid: false,
        underscored: true,
        indexes: [
          { unique: true, fields: ['cta_code'] },
          { fields: ['service_id'] },
          { fields: ['is_visible', 'is_active', 'display_order'] },
        ],
      },
    );

    return HeroCtaConfig;
  }
}
