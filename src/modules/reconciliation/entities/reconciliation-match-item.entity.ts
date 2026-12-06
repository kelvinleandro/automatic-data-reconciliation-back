import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ImportSourceType } from '../../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from '../../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from './reconciliation-match.entity.js';

@Entity({ name: 'reconciliation_match_items' })
@Index('IDX_reconciliation_match_items_match_id', ['matchId'])
@Index('UQ_reconciliation_match_items_active_tx', ['transactionId'], {
  unique: true,
  where: '"is_active" = true',
})
export class ReconciliationMatchItemEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'match_id', type: 'uuid' })
  matchId: string;

  @ManyToOne(() => ReconciliationMatchEntity, (match) => match.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'match_id' })
  match: Relation<ReconciliationMatchEntity>;

  @Column({ name: 'transaction_id', type: 'uuid' })
  transactionId: string;

  @ManyToOne(() => NormalizedTransactionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transaction_id' })
  transaction: NormalizedTransactionEntity;

  @Column({
    type: 'enum',
    enum: ImportSourceType,
    enumName: 'import_source_type_enum',
  })
  side: ImportSourceType;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
