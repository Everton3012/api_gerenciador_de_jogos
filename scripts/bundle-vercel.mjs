import { build } from 'esbuild';
import { mkdirSync, statSync } from 'node:fs';
import * as path from 'node:path';

const entryPoint = path.resolve(process.cwd(), 'dist', 'vercel.js');
const outfile = path.resolve(process.cwd(), 'dist', 'vercel.cjs');
const publicDir = path.resolve(process.cwd(), 'public');

// Mantém apenas módulos nativos / assets CJS puros e peer dependencies opcionais não instaladas fora do bundle.
// Todos os pacotes ESM do NestJS 12 (@nestjs/*, cache-manager, etc.) são empacotados em CJS puro,
// eliminando ERR_REQUIRE_ESM no loader de bytecode da Vercel (/opt/rust/nodejs.js).
const external = [
  'bcrypt',
  'pg',
  'pg-native',
  'typeorm',
  'swagger-ui-dist',
  '@nestjs/microservices',
  '@nestjs/microservices/*',
  '@nestjs/websockets',
  '@nestjs/websockets/*',
  '@nestjs/platform-fastify',
  '@fastify/static',
  '@fastify/view',
  'mysql',
  'mysql2',
  'sqlite3',
  'better-sqlite3',
  'oracledb',
  'mssql',
  'mongodb',
  'sql.js',
  'ioredis',
  'redis',
  'pg-query-stream',
  '@sap/hana-client',
  'hdb-pool',
  'react-native-sqlite-storage',
  '@google-cloud/spanner',
  'typeorm-aurora-data-api-driver',
  'cockroachdb',
  'sap-hdb',
  'ts-node',
  'fsevents',
  'graphql',
  'hbs',
  'ejs',
  'pug',
];

await build({
  entryPoints: [entryPoint],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outfile,
  keepNames: true,
  sourcemap: false,
  logLevel: 'info',
  define: {
    'import.meta.url': '__vercelImportMetaUrl',
  },
  banner: {
    js: "const __vercelImportMetaUrl = require('node:url').pathToFileURL(__filename).href;",
  },
  external,
});

mkdirSync(publicDir, { recursive: true });
const sizeMb = (statSync(outfile).size / (1024 * 1024)).toFixed(2);
console.log(`Vercel CJS bundle generated at ${outfile} (${sizeMb} MB)`);
