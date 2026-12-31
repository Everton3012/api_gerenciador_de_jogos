import { DataSource, DataSourceOptions } from 'typeorm';
import { config } from 'dotenv';
import * as path from 'node:path';
import { resolveDatabaseConnectionConfig } from '../database/database-ssl.util';

config();

const resolved = resolveDatabaseConnectionConfig(process.env);

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: resolved.url,
  entities: [path.join(__dirname, '..', '**', '*.entity.js')],
  migrations: [path.join(__dirname, '..', 'migrations', '*.js')],
  ssl: resolved.ssl,
  synchronize: false,
};

const dataSource = new DataSource(dataSourceOptions);
export default dataSource;
