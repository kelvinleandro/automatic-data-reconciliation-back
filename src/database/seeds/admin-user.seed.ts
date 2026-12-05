import { AppDataSource } from '../data-source.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { UserRole } from '../../modules/users/enums/user-role.enum.js';
import { hashPassword } from '../../modules/users/password.util.js';

async function seedAdminUser(): Promise<void> {
  const email = (
    process.env.SEED_ADMIN_EMAIL ?? 'admin@reconciliation.local'
  )
    .trim()
    .toLowerCase();
  const name = (process.env.SEED_ADMIN_NAME ?? 'System Administrator').trim();
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin12345!';

  await AppDataSource.initialize();

  try {
    const usersRepository = AppDataSource.getRepository(UserEntity);
    const existing = await usersRepository.findOne({ where: { email } });

    if (existing) {
      console.log(`Admin user "${email}" already exists. Skipping seed.`);
      return;
    }

    const passwordHash = await hashPassword(password);
    const admin = usersRepository.create({
      name,
      email,
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
    });

    await usersRepository.save(admin);
    console.log(`Seeded initial admin user "${email}" successfully.`);
  } finally {
    await AppDataSource.destroy();
  }
}

await seedAdminUser();
