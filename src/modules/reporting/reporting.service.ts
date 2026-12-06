import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import { DivergenceEntity } from '../divergences/entities/divergence.entity.js';
import type {
  DivergenceStatus,
  DivergenceType,
} from '../divergences/enums/divergence.enums.js';
import { ImportSourceType } from '../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationRunEntity } from '../reconciliation/entities/reconciliation-run.entity.js';
import { MatchStatus } from '../reconciliation/enums/reconciliation.enums.js';
import type { ReconciliationReportQuery } from './schemas/reporting.schemas.js';

export interface CurrencyMetrics {
  currencyCode: string;
  bankTransactionCount: number;
  financialTransactionCount: number;
  bankTotalCents: string;
  financialTotalCents: string;
  reconciledBankCents: string;
  reconciledFinancialCents: string;
  pendingDifferenceCents: string;
}

export interface ReconciliationReportSummary {
  scope: {
    runId: string | null;
    periodStart: string;
    periodEnd: string;
  };
  totals: {
    bankTransactions: number;
    financialTransactions: number;
    autoMatchedCount: number;
    manualMatchedCount: number;
    totalReconciledMatches: number;
    reconciliationRatePercent: number;
    totalDivergences: number;
  };
  byCurrency: CurrencyMetrics[];
  divergencesByType: Partial<Record<DivergenceType, number>>;
  divergencesByStatus: Partial<Record<DivergenceStatus, number>>;
}

export interface DetailedReportData {
  summary: ReconciliationReportSummary;
  matches: ReconciliationMatchEntity[];
  divergences: DivergenceEntity[];
}

export function formatCentsToDecimal(cents: string | bigint): string {
  const value = typeof cents === 'bigint' ? cents : BigInt(cents);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

@Injectable()
export class ReportingService {
  constructor(
    @InjectRepository(ReconciliationRunEntity)
    private readonly runsRepository: Repository<ReconciliationRunEntity>,
    @InjectRepository(ReconciliationMatchEntity)
    private readonly matchesRepository: Repository<ReconciliationMatchEntity>,
    @InjectRepository(DivergenceEntity)
    private readonly divergencesRepository: Repository<DivergenceEntity>,
    @InjectRepository(NormalizedTransactionEntity)
    private readonly transactionsRepository: Repository<NormalizedTransactionEntity>,
  ) {}

  async getReconciliationSummary(
    query: ReconciliationReportQuery,
  ): Promise<ReconciliationReportSummary> {
    const detailed = await this.getDetailedReportData(query);
    return detailed.summary;
  }

  async getDetailedReportData(
    query: ReconciliationReportQuery,
  ): Promise<DetailedReportData> {
    let runIds: string[];
    let periodStart: string;
    let periodEnd: string;
    let bankImportJobId: string | null = null;
    let financialImportJobId: string | null = null;

    if (query.runId) {
      const run = await this.runsRepository.findOne({
        where: { id: query.runId },
      });
      if (!run) {
        throw new NotFoundException(
          `Reconciliation run ${query.runId} not found`,
        );
      }
      runIds = [run.id];
      periodStart = run.periodStart;
      periodEnd = run.periodEnd;
      bankImportJobId = run.bankImportJobId;
      financialImportJobId = run.financialImportJobId;
    } else {
      periodStart = query.periodStart!;
      periodEnd = query.periodEnd!;
      const runs = await this.runsRepository
        .createQueryBuilder('run')
        .where('run.periodStart >= :periodStart', { periodStart })
        .andWhere('run.periodEnd <= :periodEnd', { periodEnd })
        .getMany();
      runIds = runs.map((run) => run.id);
    }

    const transactionsQb = this.transactionsRepository
      .createQueryBuilder('tx')
      .where('tx.transactionDate >= :periodStart', { periodStart })
      .andWhere('tx.transactionDate <= :periodEnd', { periodEnd });

    if (bankImportJobId || financialImportJobId) {
      const importIds = [bankImportJobId, financialImportJobId].filter(
        (id): id is string => Boolean(id),
      );
      transactionsQb.andWhere('tx.importJobId IN (:...importIds)', {
        importIds,
      });
    }

    const transactions = await transactionsQb.getMany();

    const [matches, divergences] =
      runIds.length > 0
        ? await Promise.all([
            this.matchesRepository.find({
              where: { runId: In(runIds) },
              relations: { items: true },
              order: { createdAt: 'DESC' },
            }),
            this.divergencesRepository.find({
              where: { runId: In(runIds) },
              order: { createdAt: 'DESC' },
            }),
          ])
        : [[], []];

    const txById = new Map(transactions.map((tx) => [tx.id, tx]));
    const reconciledTxIds = new Set<string>();

    let autoMatchedCount = 0;
    let manualMatchedCount = 0;

    for (const match of matches) {
      if (
        match.status !== MatchStatus.AUTO_MATCHED &&
        match.status !== MatchStatus.MANUAL_MATCHED
      ) {
        continue;
      }

      if (match.status === MatchStatus.AUTO_MATCHED) {
        autoMatchedCount += 1;
      } else {
        manualMatchedCount += 1;
      }

      for (const item of match.items ?? []) {
        if (item.isActive) {
          reconciledTxIds.add(item.transactionId);
        }
      }
    }

    const currencyAccumulators = new Map<
      string,
      {
        bankTransactionCount: number;
        financialTransactionCount: number;
        bankTotalCents: bigint;
        financialTotalCents: bigint;
        reconciledBankCents: bigint;
        reconciledFinancialCents: bigint;
      }
    >();

    let bankTransactions = 0;
    let financialTransactions = 0;

    for (const tx of transactions) {
      const acc = currencyAccumulators.get(tx.currencyCode) ?? {
        bankTransactionCount: 0,
        financialTransactionCount: 0,
        bankTotalCents: 0n,
        financialTotalCents: 0n,
        reconciledBankCents: 0n,
        reconciledFinancialCents: 0n,
      };

      const amount = BigInt(tx.amountCents);
      const isReconciled = reconciledTxIds.has(tx.id);

      if (tx.sourceType === ImportSourceType.BANK_STATEMENT) {
        bankTransactions += 1;
        acc.bankTransactionCount += 1;
        acc.bankTotalCents += amount;
        if (isReconciled) {
          acc.reconciledBankCents += amount;
        }
      } else {
        financialTransactions += 1;
        acc.financialTransactionCount += 1;
        acc.financialTotalCents += amount;
        if (isReconciled) {
          acc.reconciledFinancialCents += amount;
        }
      }

      currencyAccumulators.set(tx.currencyCode, acc);
    }

    const byCurrency: CurrencyMetrics[] = [...currencyAccumulators.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currencyCode, acc]) => {
        const pendingBank = acc.bankTotalCents - acc.reconciledBankCents;
        const pendingFinancial =
          acc.financialTotalCents - acc.reconciledFinancialCents;
        const pendingDifferenceCents = pendingBank - pendingFinancial;

        return {
          currencyCode,
          bankTransactionCount: acc.bankTransactionCount,
          financialTransactionCount: acc.financialTransactionCount,
          bankTotalCents: acc.bankTotalCents.toString(),
          financialTotalCents: acc.financialTotalCents.toString(),
          reconciledBankCents: acc.reconciledBankCents.toString(),
          reconciledFinancialCents: acc.reconciledFinancialCents.toString(),
          pendingDifferenceCents: pendingDifferenceCents.toString(),
        };
      });

    const totalTransactions = bankTransactions + financialTransactions;
    const reconciledTransactionsInScope = [...reconciledTxIds].filter((id) =>
      txById.has(id),
    ).length;
    const reconciliationRatePercent =
      totalTransactions === 0
        ? 0
        : Math.round(
            (reconciledTransactionsInScope / totalTransactions) * 10_000,
          ) / 100;

    const divergencesByType: Partial<Record<DivergenceType, number>> = {};
    const divergencesByStatus: Partial<Record<DivergenceStatus, number>> = {};

    for (const divergence of divergences) {
      divergencesByType[divergence.type] =
        (divergencesByType[divergence.type] ?? 0) + 1;
      divergencesByStatus[divergence.status] =
        (divergencesByStatus[divergence.status] ?? 0) + 1;
    }

    return {
      summary: {
        scope: {
          runId: query.runId ?? null,
          periodStart,
          periodEnd,
        },
        totals: {
          bankTransactions,
          financialTransactions,
          autoMatchedCount,
          manualMatchedCount,
          totalReconciledMatches: autoMatchedCount + manualMatchedCount,
          reconciliationRatePercent,
          totalDivergences: divergences.length,
        },
        byCurrency,
        divergencesByType,
        divergencesByStatus,
      },
      matches,
      divergences,
    };
  }
}
