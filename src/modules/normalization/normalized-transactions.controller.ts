import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import {
  type NormalizedTransactionResponse,
  NormalizedTransactionsService,
  type PaginatedTransactionsResponse,
} from './normalized-transactions.service.js';
import {
  type ListTransactionsQuery,
  listTransactionsQuerySchema,
  transactionIdParamSchema,
} from './schemas/transaction.schemas.js';

@ApiTags('Transactions')
@ApiBearerAuth()
@Controller('transactions')
export class NormalizedTransactionsController {
  constructor(
    private readonly transactionsService: NormalizedTransactionsService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({
    summary:
      'Search and list normalized transactions (filterable by unmatched status, source, currency, period, IDs, or text)',
  })
  findAll(
    @Query({ schema: listTransactionsQuerySchema }) query: ListTransactionsQuery,
  ): Promise<PaginatedTransactionsResponse> {
    return this.transactionsService.findAll(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Get normalized transaction details by ID' })
  findOne(
    @Param('id', { schema: transactionIdParamSchema }) id: string,
  ): Promise<NormalizedTransactionResponse> {
    return this.transactionsService.findByIdOrThrow(id);
  }
}
