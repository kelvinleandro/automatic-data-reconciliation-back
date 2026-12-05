import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';
import {
  ImportJobStatus,
  ImportSourceType,
  MovementType,
} from '../enums/import.enums.js';
import { ColumnMappingEntity } from './column-mapping.entity.js';

@Entity({ name: 'import_jobs' })
@Index('IDX_import_jobs_file_hash', ['fileHash'])
@Index('IDX_import_jobs_status', ['status'])
@Index('IDX_import_jobs_created_at', ['createdAt'])
export class ImportJobEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName: string;

  @Column({ name: 'file_hash', type: 'varchar', length: 64 })
  fileHash: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 150 })
  mimeType: string;

  @Column({ name: 'storage_key', type: 'varchar', length: 500, unique: true })
  storageKey: string;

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

  @Column({ name: 'column_mapping_id', type: 'uuid', nullable: true })
  columnMappingId: string | null;

  @ManyToOne(() => ColumnMappingEntity, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'column_mapping_id' })
  columnMapping: ColumnMappingEntity | null;

  @Column({
    type: 'enum',
    enum: ImportJobStatus,
    enumName: 'import_job_status_enum',
    default: ImportJobStatus.PENDING,
  })
  status: ImportJobStatus;

  @Column({ name: 'total_rows', type: 'int', default: 0 })
  totalRows: number;

  @Column({ name: 'processed_rows', type: 'int', default: 0 })
  processedRows: number;

  @Column({ name: 'error_rows', type: 'int', default: 0 })
  errorRows: number;

  @Column({ name: 'error_summary', type: 'jsonb', nullable: true })
  errorSummary: Record<string, unknown> | null;

  @Column({ name: 'uploaded_by', type: 'uuid', nullable: true })
  uploadedBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'uploaded_by' })
  uploader: UserEntity | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;
}
