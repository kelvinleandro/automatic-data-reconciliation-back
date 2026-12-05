import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';
import { ImportSourceType, MovementType } from '../enums/import.enums.js';
import type { ColumnMappingConfig } from '../schemas/column-mapping.schemas.js';

@Entity({ name: 'column_mappings' })
export class ColumnMappingEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({
    name: 'source_type',
    type: 'enum',
    enum: ImportSourceType,
    enumName: 'import_source_type_enum',
  })
  sourceType: ImportSourceType;

  @Column({
    name: 'movement_type',
    type: 'enum',
    enum: MovementType,
    enumName: 'movement_type_enum',
    default: MovementType.GENERAL,
  })
  movementType: MovementType;

  @Column({ name: 'mapping_config_json', type: 'jsonb' })
  mappingConfig: ColumnMappingConfig;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  creator: UserEntity | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
