import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';

export interface ReconciliationRulesWeights {
  referenceExact: number;
  amountExact: number;
  amountWithinTolerance: number;
  dateExact: number;
  dateWithinWindow: number;
  counterpartySimilarity: number;
  descriptionSimilarity: number;
}

export const DEFAULT_RULES_WEIGHTS: ReconciliationRulesWeights = {
  referenceExact: 35,
  amountExact: 35,
  amountWithinTolerance: 22,
  dateExact: 20,
  dateWithinWindow: 12,
  counterpartySimilarity: 5,
  descriptionSimilarity: 5,
};

@Entity({ name: 'reconciliation_configs' })
export class ReconciliationConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({
    name: 'auto_match_threshold',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: '85.00',
  })
  autoMatchThreshold: string;

  @Column({
    name: 'suggestion_threshold',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: '55.00',
  })
  suggestionThreshold: string;

  @Column({
    name: 'amount_tolerance_percent',
    type: 'numeric',
    precision: 6,
    scale: 3,
    default: '2.000',
  })
  amountTolerancePercent: string;

  @Column({ name: 'date_window_days', type: 'int', default: 1 })
  dateWindowDays: number;

  @Column({ name: 'enable_one_to_many', type: 'boolean', default: true })
  enableOneToMany: boolean;

  @Column({ name: 'max_aggregate_group_size', type: 'int', default: 3 })
  maxAggregateGroupSize: number;

  @Column({ name: 'rules_weights_json', type: 'jsonb' })
  rulesWeights: ReconciliationRulesWeights;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive: boolean;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'updated_by' })
  updater: UserEntity | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
