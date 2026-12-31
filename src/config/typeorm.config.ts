import { DataSource, DataSourceOptions } from 'typeorm';
import { config } from 'dotenv';

config();

const useSsl = process.env.DATABASE_SSL === 'true';
const rejectUnauthorized =
  process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/migrations/*.js'],
  ssl: useSsl ? { rejectUnauthorized } : false,
  synchronize: false,
};

const dataSource = new DataSource(dataSourceOptions);
export default dataSource;
