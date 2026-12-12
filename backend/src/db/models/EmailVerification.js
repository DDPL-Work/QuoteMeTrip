/**
 * EmailVerification model.
 *
 * Dedicated verification challenge storage for user email confirmation.
 * Implements cryptographic OTP hashing, attempt throttling, single-use,
 * and expiration tracking.
 */
import { DataTypes, Model } from 'sequelize';

export class EmailVerification extends Model {
  static initModel(sequelize) {
    if (EmailVerification.sequelize === sequelize) {
      return EmailVerification;
    }

    EmailVerification.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        userId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          references: { model: 'users', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
          field: 'user_id',
        },
        email: {
          type: DataTypes.STRING(190),
          allowNull: false,
          validate: { isEmail: true },
        },
        otpHash: {
          type: DataTypes.CHAR(64),
          allowNull: false,
          field: 'otp_hash',
        },
        attempts: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,

          
        },
        maxAttempts: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 5,
          field: 'max_attempts',
        },
        expiresAt: {
          type: DataTypes.DATE,
          allowNull: false,
          field: 'expires_at',
        },
        verifiedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'verified_at',
        },
        consumedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'consumed_at',
        },
        ipAddress: {
          type: DataTypes.STRING(45),
          allowNull: true,
          field: 'ip_address',
        },
        userAgent: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'user_agent',
        },
      },
      {
        sequelize,
        tableName: 'email_verifications',
        modelName: 'EmailVerification',
        timestamps: true,
        underscored: true,
        indexes: [
          { fields: ['user_id'] },
          { fields: ['email'] },
          { fields: ['expires_at'] },
        ],
      },
    );

    return EmailVerification;
  }
}

