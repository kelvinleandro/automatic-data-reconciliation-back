import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from './enums/user-role.enum.js';
import {
  type CreateUserDto,
  createUserSchema,
  type UpdateUserDto,
  updateUserSchema,
  userIdParamSchema,
} from './schemas/user.schemas.js';
import { type UserResponse, UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Return the currently authenticated user profile' })
  getMe(@CurrentUser() user: UserResponse): UserResponse {
    return user;
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a new user (ADMIN only)' })
  create(@Body({ schema: createUserSchema }) body: CreateUserDto): Promise<UserResponse> {
    return this.usersService.create(body);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all users (ADMIN only)' })
  findAll(): Promise<UserResponse[]> {
    return this.usersService.findAll();
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get user details by ID (ADMIN only)' })
  findOne(
    @Param('id', { schema: userIdParamSchema }) id: string,
  ): Promise<UserResponse> {
    return this.usersService.findByIdOrThrow(id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update user fields or active status (ADMIN only)' })
  update(
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserDto,
  ): Promise<UserResponse> {
    return this.usersService.update(id, body);
  }
}
