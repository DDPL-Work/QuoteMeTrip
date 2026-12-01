/**
 * Migration: Create hero_cta_configs table and seed default hero CTAs
 *
 * Implements production-safe idempotency, foreign-key relationships to travel_services,
 * and seeds the 6 foundational homepage hero CTA buttons.
 */
import {
  tableExists,
  ensureIndex,
} from '../migration-helpers.js';

const TABLE_NAME = 'hero_cta_configs';

const INITIAL_HERO_CTAS = [
  {
    cta_code: 'BLUE_CRUISE',
    label: 'Blue Cruise',
    service_code: 'BLUE_CRUISE',
    destination_url: '/travel-services/blue-cruise',
    badge_text: 'Maritime Journey',
    display_order: 1,
    is_visible: true,
    is_active: true,
  },
  {
    cta_code: 'FULL_PACKAGE',
    label: 'Full Package',
    service_code: 'FULL_TURKEY_PACKAGE',
    destination_url: '/travel-services/full-package',
    badge_text: 'All-Inclusive Planning',
    display_order: 2,
    is_visible: true,
    is_active: true,
  },
  {
    cta_code: 'HOTEL_ONLY',
    label: 'Hotel Only',
    service_code: 'HOTEL_RESERVATION',
    destination_url: '/travel-services/hotel-only',
    badge_text: 'Accommodations',
    display_order: 3,
    is_visible: true,
    is_active: true,
  },
  {
    cta_code: 'VEHICLE_DRIVER',
    label: 'Vehicle + Driver',
    service_code: 'VEHICLE_WITH_DRIVER',
    destination_url: '/travel-services/vehicle-driver',
    badge_text: 'Private Transport',
    display_order: 4,
    is_visible: true,
    is_active: true,
  },
  {
    cta_code: 'GUIDE_ACTIVITIES',
    label: 'Guide & Activities',
    service_code: 'GUIDE_ACTIVITIES',
    destination_url: '/travel-services/guide-activities',
    badge_text: 'Experiences & Tours',
    display_order: 5,
    is_visible: true,
    is_active: true,
  },
  {
    cta_code: 'AIRPORT_TRANSFER',
    label: 'Airport Transfer',
    service_code: 'AIRPORT_TRANSFER',
    destination_url: '/travel-services/airport-transfer',
    badge_text: 'Seamless Arrivals',
    display_order: 6,
    is_visible: true,
    is_active: true,
  },
];

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, TABLE_NAME);

  if (!exists) {
    await queryInterface.createTable(TABLE_NAME, {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      cta_code: {
        type: Sequelize.STRING(50),
        allowNull: false,
        unique: true,
      },
      label: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      service_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: {
          model: 'travel_services',
          key: 'id',
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      destination_url: {
        type: Sequelize.STRING(255),
        allowNull: false,
        defaultValue: '/plan-trip',
      },
      badge_text: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      display_order: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      is_visible: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      is_active: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
    });

    await ensureIndex(queryInterface, TABLE_NAME, {
      name: 'idx_hero_cta_configs_service_id',
      fields: ['service_id'],
    });

    await ensureIndex(queryInterface, TABLE_NAME, {
      name: 'idx_hero_cta_configs_visible_order',
      fields: ['is_visible', 'is_active', 'display_order'],
    });
  }

  // Idempotently seed or update initial hero CTAs linking to travel_services
  for (const cta of INITIAL_HERO_CTAS) {
    // Resolve service_id by service_code
    let serviceId = null;
    const [serviceRow] = await queryInterface.sequelize.query(
      `SELECT id FROM \`travel_services\` WHERE \`service_code\` = ? LIMIT 1`,
      { replacements: [cta.service_code] },
    );
    if (serviceRow && serviceRow.length > 0) {
      serviceId = serviceRow[0].id;
    }

    const [existing] = await queryInterface.sequelize.query(
      `SELECT id FROM \`${TABLE_NAME}\` WHERE \`cta_code\` = ? LIMIT 1`,
      { replacements: [cta.cta_code] },
    );

    if (existing && existing.length > 0) {
      await queryInterface.sequelize.query(
        `UPDATE \`${TABLE_NAME}\` SET
          \`label\` = ?, \`service_id\` = ?, \`destination_url\` = ?,
          \`badge_text\` = ?, \`display_order\` = ?, \`is_visible\` = ?,
          \`is_active\` = ?
        WHERE \`cta_code\` = ?`,
        {
          replacements: [
            cta.label, serviceId, cta.destination_url,
            cta.badge_text, cta.display_order, cta.is_visible,
            cta.is_active, cta.cta_code,
          ],
        },
      );
    } else {
      await queryInterface.sequelize.query(
        `INSERT INTO \`${TABLE_NAME}\` (
          \`cta_code\`, \`label\`, \`service_id\`, \`destination_url\`,
          \`badge_text\`, \`display_order\`, \`is_visible\`, \`is_active\`,
          \`created_at\`, \`updated_at\`
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        {
          replacements: [
            cta.cta_code, cta.label, serviceId, cta.destination_url,
            cta.badge_text, cta.display_order, cta.is_visible, cta.is_active,
          ],
        },
      );
    }
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, TABLE_NAME);
  if (exists) {
    await queryInterface.dropTable(TABLE_NAME);
  }
}
