import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { NormalizedTransactionEntity } from '../../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from '../../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationRunEntity } from '../../reconciliation/entities/reconciliation-run.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { DivergenceStatus, DivergenceType } from '../enums/divergence.enums.js';

@Entity({ name: 'divergences' })
@Index('IDX_divergences_run_id', ['runId'])
@Index('IDX_divergences_type_status', ['type', 'status'])
@Index('IDX_divergences_assigned_to', ['assignedTo'])
export class DivergenceEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId: string;

  @ManyToOne(() => ReconciliationRunEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run: ReconciliationRunEntity;

  @Column({ name: 'match_id', type: 'uuid', nullable: true })
  matchId: string | null;

  @ManyToOne(() => ReconciliationMatchEntity, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'match_id' })
  match: ReconciliationMatchEntity | null;

  @Column({ name: 'primary_transaction_id', type: 'uuid', nullable: true })
  primaryTransactionId: string | null;

  @ManyToOne(() => NormalizedTransactionEntity, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'primary_transaction_id' })
  primaryTransaction: NormalizedTransactionEntity | null;

  @Column({
    type: 'enum',
    enum: DivergenceType,
    enumName: 'divergence_type_enum',
  })
  type: DivergenceType;

  @Column({
    type: 'enum',
    enum: DivergenceStatus,
    enumName: 'divergence_status_enum',
    default: DivergenceStatus.OPEN,
  })
  status: DivergenceStatus;

  @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
  assignedTo: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'assigned_to' })
  assignee: UserEntity | null;

  @Column({ type: 'text', nullable: true })
  justification: string | null;

  @Column({ name: 'resolved_by', type: 'uuid', nullable: true })
  resolvedBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'resolved_by' })
  resolver: UserEntity | null;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
