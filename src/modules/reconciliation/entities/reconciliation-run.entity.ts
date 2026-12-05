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
import { ReconciliationRunStatus } from '../enums/reconciliation.enums.js';
import { ReconciliationConfigEntity } from './reconciliation-config.entity.js';

@Entity({ name: 'reconciliation_runs' })
@Index('IDX_reconciliation_runs_status', ['status'])
@Index('IDX_reconciliation_runs_created_at', ['createdAt'])
export class ReconciliationRunEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'config_id', type: 'uuid' })
  configId: string;

  @ManyToOne(() => ReconciliationConfigEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'config_id' })
  config: ReconciliationConfigEntity;

  @Column({ name: 'period_start', type: 'date' })
  periodStart: string;

  @Column({ name: 'period_end', type: 'date' })
  periodEnd: string;

  @Column({ name: 'bank_import_job_id', type: 'uuid', nullable: true })
  bankImportJobId: string | null;

  @Column({ name: 'financial_import_job_id', type: 'uuid', nullable: true })
  financialImportJobId: string | null;

  @Column({
    type: 'enum',
    enum: ReconciliationRunStatus,
    enumName: 'reconciliation_run_status_enum',
    default: ReconciliationRunStatus.QUEUED,
  })
  status: ReconciliationRunStatus;

  @Column({ name: 'summary_json', type: 'jsonb', nullable: true })
  summary: Record<string, unknown> | null;

  @Column({ name: 'triggered_by', type: 'uuid', nullable: true })
  triggeredBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'triggered_by' })
  triggerUser: UserEntity | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;
}
