import { DataTypes, Model } from 'sequelize';

export const USER_ROLES = ['traveller', 'agency', 'admin'];
export const USER_STATUSES = ['active', 'inactive', 'suspended'];

export class User extends Model {
  static initModel(sequelize) {
    if (User.sequelize === sequelize) {
      return User;
    }
    User.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        name: {
          type: DataTypes.STRING(120),
          allowNull: false,
          validate: { notEmpty: true },
        },
        email: {
          type: DataTypes.STRING(190),
          allowNull: false,
          unique: true,
          validate: { isEmail: true },
        },
        passwordHash: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'password_hash',
        },
        lastLoginAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'last_login_at',
        },
        role: {
          type: DataTypes.ENUM(...USER_ROLES),
          allowNull: false,
          defaultValue: 'traveller',
        },
        status: {
          type: DataTypes.ENUM(...USER_STATUSES),
          allowNull: false,
          defaultValue: 'active',
        },
        isEmailVerified: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          field: 'is_email_verified',
        },
        emailVerifiedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'email_verified_at',
        },
      },
      {
        sequelize,
        tableName: 'users',
        modelName: 'User',
        indexes: [
          { unique: true, fields: ['email'] },
          { fields: ['role'] },
          { fields: ['status'] },
        ],
      },
    );

    return User;
  }
}
