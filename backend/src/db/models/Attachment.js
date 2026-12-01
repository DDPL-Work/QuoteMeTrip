/**
 * Attachment Model (Phase 3).
 *
 * Polymorphic attachment storage for quotations, itineraries, brochures, and requests.
 */
import { DataTypes, Model } from 'sequelize';

export class Attachment extends Model {
  static initModel(sequelize) {
    if (Attachment.sequelize === sequelize) {
      return Attachment;
    }

    Attachment.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        attachableType: {
          type: DataTypes.STRING(60),
          allowNull: false,
          field: 'attachable_type',
        },
        attachableId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'attachable_id',
        },
        fileName: {
          type: DataTypes.STRING(255),
          allowNull: false,
          field: 'file_name',
        },
        fileUrl: {
          type: DataTypes.TEXT,
          allowNull: false,
          field: 'file_url',
        },
        fileSize: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'file_size',
        },
        mimeType: {
          type: DataTypes.STRING(100),
          allowNull: true,
          field: 'mime_type',
        },
        uploadedBy: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'uploaded_by',
          references: {
            model: 'users',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'created_at',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'updated_at',
        },
      },
      {
        sequelize,
        tableName: 'attachments',
        modelName: 'Attachment',
        timestamps: true,
        underscored: true,
      },
    );

    return Attachment;
  }
}
