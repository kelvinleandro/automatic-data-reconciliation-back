import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ImportJobEntity } from '../../imports/entities/import-job.entity.js';
import {
  ImportSourceType,
  MovementType,
} from '../../imports/enums/import.enums.js';
import { TransactionDirection } from '../normalizers/money.normalizer.js';

@Entity({ name: 'normalized_transactions' })
@Index('IDX_norm_tx_import_job_id', ['importJobId'])
@Index('IDX_norm_tx_source_currency_date', [
  'sourceType',
  'currencyCode',
  'transactionDate',
])
@Index('IDX_norm_tx_source_reference', ['sourceType', 'referenceCodeNormalized'])
@Index('IDX_norm_tx_source_currency_amount', [
  'sourceType',
  'currencyCode',
  'amountCents',
])
@Index('IDX_norm_tx_source_fingerprint', ['sourceType', 'fingerprint'])
export class NormalizedTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'import_job_id', type: 'uuid' })
  importJobId: string;

  @ManyToOne(() => ImportJobEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'import_job_id' })
  importJob: ImportJobEntity;

  @Column({ name: 'row_number', type: 'int' })
  rowNumber: number;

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

  @Column({ name: 'external_id', type: 'varchar', length: 150, nullable: true })
  externalId: string | null;

  @Column({ name: 'transaction_date', type: 'date' })
  transactionDate: string;

  @Column({ name: 'clearing_date', type: 'date', nullable: true })
  clearingDate: string | null;

  @Column({
    name: 'reference_code',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  referenceCode: string | null;

  @Column({
    name: 'reference_code_normalized',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  referenceCodeNormalized: string | null;

  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  currencyCode: string;

  @Column({ name: 'amount_cents', type: 'bigint' })
  amountCents: string;

  @Column({
    type: 'enum',
    enum: TransactionDirection,
    enumName: 'transaction_direction_enum',
    default: TransactionDirection.UNKNOWN,
  })
  direction: TransactionDirection;

  @Column({
    name: 'counterparty_original',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  counterpartyOriginal: string | null;

  @Column({
    name: 'counterparty_normalized',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  counterpartyNormalized: string | null;

  @Column({ name: 'description_original', type: 'text', nullable: true })
  descriptionOriginal: string | null;

  @Column({ name: 'description_normalized', type: 'text', nullable: true })
  descriptionNormalized: string | null;

  @Column({ type: 'varchar', length: 64 })
  fingerprint: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
