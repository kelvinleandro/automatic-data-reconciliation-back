import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, type Repository } from 'typeorm';
import { UserEntity } from './entities/user.entity.js';
import type { UserRole } from './enums/user-role.enum.js';
import { hashPassword } from './password.util.js';

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface UpdateUserInput {
  name?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
}

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code === '23505';
  }
  return false;
}

export function toUserResponse(user: UserEntity): UserResponse {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly usersRepository: Repository<UserEntity>,
  ) {}

  async create(input: CreateUserInput): Promise<UserResponse> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const passwordHash = await hashPassword(input.password);

    const user = this.usersRepository.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: input.role,
      isActive: true,
    });

    try {
      const saved = await this.usersRepository.save(user);
      return toUserResponse(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `User with email ${normalizedEmail} already exists`,
        );
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    return this.usersRepository.findOne({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async findEntityById(id: string): Promise<UserEntity | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findByIdOrThrow(id: string): Promise<UserResponse> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return toUserResponse(user);
  }

  async findAll(): Promise<UserResponse[]> {
    const users = await this.usersRepository.find({
      order: { createdAt: 'DESC' },
    });
    return users.map(toUserResponse);
  }

  async update(id: string, input: UpdateUserInput): Promise<UserResponse> {
    const changes: Partial<UserEntity> = {};

    if (input.name !== undefined) {
      changes.name = input.name.trim();
    }
    if (input.role !== undefined) {
      changes.role = input.role;
    }
    if (input.isActive !== undefined) {
      changes.isActive = input.isActive;
    }
    if (input.password !== undefined) {
      changes.passwordHash = await hashPassword(input.password);
    }

    if (Object.keys(changes).length > 0) {
      const result = await this.usersRepository.update({ id }, changes);
      if (!result.affected) {
        throw new NotFoundException(`User ${id} not found`);
      }
    }

    return this.findByIdOrThrow(id);
  }

  async deactivate(id: string): Promise<UserResponse> {
    return this.update(id, { isActive: false });
  }
}
