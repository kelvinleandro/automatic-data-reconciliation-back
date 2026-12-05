import { z } from 'zod';
import { UserRole } from '../enums/user-role.enum.js';

export const userIdParamSchema = z.uuid();

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.email(),
  password: z.string().min(8).max(128),
  role: z.enum(UserRole),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    role: z.enum(UserRole),
    isActive: z.boolean(),
    password: z.string().min(8).max(128),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type UpdateUserDto = z.infer<typeof updateUserSchema>;
