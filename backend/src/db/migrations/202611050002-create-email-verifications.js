/**
 * Additive Migration: Create email_verifications table
 *
 * Implements production-safe idempotency, schema validation, foreign-key
 * verification, and partial recovery.
 */
import {
  tableExists,
  validateExistingColumns,
  validateExistingForeignKeys,
  ensureIndex,
} from '../migration-helpers.js';

const TABLE_NAME = 'email_verifications';

const EXPECTED_COLUMNS = {
  id: {
    typeMatch: /^INT(?:EGER)?\s*UNSIGNED$/i,
    allowNull: false,
    primaryKey: true,
    autoIncrement: true,
  },
  user_id: {
    typeMatch: /^INT(?:EGER)?\s*UNSIGNED$/i,
    allowNull: false,
  },
  email: {
    typeMatch: /^VARCHAR\(190\)$/i,
    allowNull: false,
  },
  otp_hash: {
    typeMatch: /^CHAR\(64\)$/i,
    allowNull: false,
  },
  attempts: {
    typeMatch: /^INT(?:EGER)?\s*UNSIGNED$/i,
    allowNull: false,
    defaultValue: 0,
  },
  max_attempts: {
    typeMatch: /^INT(?:EGER)?\s*UNSIGNED$/i,
    allowNull: false,
    defaultValue: 5,
  },
  expires_at: {
    typeMatch: /^DATETIME$/i,
    allowNull: false,
  },
  verified_at: {
    typeMatch: /^DATETIME$/i,
    allowNull: true,
  },
  consumed_at: {
    typeMatch: /^DATETIME$/i,
    allowNull: true,
  },
  ip_address: {
    typeMatch: /^VARCHAR\(45\)$/i,
    allowNull: true,
  },
  user_agent: {
    typeMatch: /^VARCHAR\(255\)$/i,
    allowNull: true,
  },
  created_at: {
    typeMatch: /^DATETIME$/i,
    allowNull: false,
  },
  updated_at: {
    typeMatch: /^DATETIME$/i,
    allowNull: false,
  },
};

const EXPECTED_FOREIGN_KEYS = [
  {
    columnName: 'user_id',
    referencedTable: 'users',
    referencedColumn: 'id',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  },
];

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, TABLE_NAME);

  if (exists) {
    await validateExistingColumns(queryInterface, TABLE_NAME, EXPECTED_COLUMNS);
    await validateExistingForeignKeys(
      queryInterface.sequelize,
      TABLE_NAME,
      EXPECTED_FOREIGN_KEYS,
    );
  } else {
    await queryInterface.createTable(
      TABLE_NAME,
      {
        id: {
          type: Sequelize.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        user_id: {
          type: Sequelize.INTEGER.UNSIGNED,
          allowNull: false,
          references: {
            model: 'users',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        email: {
          type: Sequelize.STRING(190),
          allowNull: false,
        },
        otp_hash: {
          type: Sequelize.CHAR(64),
          allowNull: false,
        },
        attempts: {
          type: Sequelize.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,
        },
        max_attempts: {
          type: Sequelize.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 5,
        },
        expires_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        verified_at: {
          type: Sequelize.DATE,
          allowNull: true,
        },
        consumed_at: {
          type: Sequelize.DATE,
          allowNull: true,
        },
        ip_address: {
          type: Sequelize.STRING(45),
          allowNull: true,
        },
        user_agent: {
          type: Sequelize.STRING(255),
          allowNull: true,
        },
        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.fn('NOW'),
        },
        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.fn('NOW'),
        },
      },
      {
        engine: 'InnoDB',
        charset: 'utf8mb4',
        collate: 'utf8mb4_unicode_ci',
      },
    );
  }

  await ensureIndex(queryInterface, TABLE_NAME, {
    fields: ['user_id'],
    name: 'idx_email_verifications_user_id',
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    fields: ['email'],
    name: 'idx_email_verifications_email',
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    fields: ['expires_at'],
    name: 'idx_email_verifications_expires_at',
  });
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, TABLE_NAME);
  if (exists) {
    await queryInterface.dropTable(TABLE_NAME);
  }
}

