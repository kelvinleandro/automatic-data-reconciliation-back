import path from 'node:path';
import { DataSource } from 'typeorm';

const databasePort = Number(process.env.DB_PORT ?? 5432);

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number.isNaN(databasePort) ? 5432 : databasePort,
  username: process.env.DB_USERNAME ?? 'recon',
  password: process.env.DB_PASSWORD ?? 'recon_dev_password',
  database: process.env.DB_NAME ?? 'reconciliation',
  entities: [path.join(import.meta.dirname, '../**/*.entity.{js,ts}')],
  migrations: [path.join(import.meta.dirname, 'migrations/*.{js,ts}')],
  synchronize: false,
});

export default AppDataSource;
