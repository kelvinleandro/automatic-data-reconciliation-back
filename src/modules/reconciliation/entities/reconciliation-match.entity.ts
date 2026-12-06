import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../enums/reconciliation.enums.js';
import { ReconciliationMatchItemEntity } from './reconciliation-match-item.entity.js';
import { ReconciliationRunEntity } from './reconciliation-run.entity.js';

@Entity({ name: 'reconciliation_matches' })
@Index('IDX_reconciliation_matches_run_id', ['runId'])
@Index('IDX_reconciliation_matches_status', ['status'])
export class ReconciliationMatchEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId: string;

  @ManyToOne(() => ReconciliationRunEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'run_id' })
  run: ReconciliationRunEntity;

  @Column({
    type: 'enum',
    enum: MatchCardinality,
    enumName: 'match_cardinality_enum',
    default: MatchCardinality.ONE_TO_ONE,
  })
  cardinality: MatchCardinality;

  @Column({
    name: 'match_type',
    type: 'enum',
    enum: MatchType,
    enumName: 'match_type_enum',
  })
  matchType: MatchType;

  @Column({
    type: 'enum',
    enum: MatchStatus,
    enumName: 'match_status_enum',
  })
  status: MatchStatus;

  @Column({
    name: 'confidence_score',
    type: 'numeric',
    precision: 5,
    scale: 2,
  })
  confidenceScore: string;

  @Column({ name: 'amount_variance_cents', type: 'bigint', nullable: true })
  amountVarianceCents: string | null;

  @Column({
    name: 'amount_variance_percent',
    type: 'numeric',
    precision: 7,
    scale: 4,
    nullable: true,
  })
  amountVariancePercent: string | null;

  @Column({ name: 'date_variance_days', type: 'int', nullable: true })
  dateVarianceDays: number | null;

  @Column({ name: 'matched_rules_json', type: 'jsonb' })
  matchedRules: string[];

  @Column({ name: 'decided_by', type: 'uuid', nullable: true })
  decidedBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'decided_by' })
  decider: UserEntity | null;

  @Column({ type: 'text', nullable: true })
  justification: string | null;

  @OneToMany(() => ReconciliationMatchItemEntity, (item) => item.match)
  items: Relation<ReconciliationMatchItemEntity[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
