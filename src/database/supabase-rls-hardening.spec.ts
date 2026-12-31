import * as fs from 'node:fs';
import * as path from 'node:path';
import { jest } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { HardenPublicSchemaRlsAndSupabaseDataApi1765601300000 } from '../migrations/1765601300000-HardenPublicSchemaRlsAndSupabaseDataApi';

function collectEntityTableNames(rootDir: string): string[] {
  const results: string[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.entity.ts')) {
        continue;
      }
      const source = fs.readFileSync(fullPath, 'utf8');
      const match = source.match(/@Entity\(\s*['"]([^'"]+)['"]\s*\)/);
      if (match?.[1]) {
        results.push(match[1]);
      }
    }
  };

  walk(rootDir);
  return results.sort();
}

describe('HardenPublicSchemaRlsAndSupabaseDataApi1765601300000', () => {
  it('cobre todas as entidades TypeORM, tabelas de junção e tabela migrations', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const entityTables = collectEntityTableNames(srcRoot);
    const joinAndMetaTables = ['match_players', 'team_players', 'migrations'];
    const expectedTables = Array.from(
      new Set([...entityTables, ...joinAndMetaTables]),
    ).sort();

    expect([
      ...HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES,
    ]).toEqual(expectedTables);
  });

  it('habilita RLS (sem FORCE) e revoga grants de PUBLIC/anon/authenticated no up()', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
      }),
    } as unknown as QueryRunner;

    const migration =
      new HardenPublicSchemaRlsAndSupabaseDataApi1765601300000();
    await migration.up(queryRunner);

    for (const table of HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES) {
      expect(queries).toContain(
        `ALTER TABLE IF EXISTS "public"."${table}" ENABLE ROW LEVEL SECURITY`,
      );
      expect(
        queries.some(
          (sql) =>
            sql.includes(
              `REVOKE ALL ON TABLE "public"."${table}" FROM PUBLIC`,
            ) && sql.includes(`ARRAY['anon', 'authenticated']`),
        ),
      ).toBe(true);
    }

    expect(
      queries.some((sql) => sql.includes('FORCE ROW LEVEL SECURITY')),
    ).toBe(false);
    expect(
      queries.some((sql) =>
        sql.includes(
          'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
        ),
      ),
    ).toBe(true);
    expect(
      queries.some((sql) =>
        sql.includes(
          'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I',
        ),
      ),
    ).toBe(true);
    expect(
      queries.some((sql) =>
        sql.includes(
          'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I',
        ),
      ),
    ).toBe(true);
  });

  it('desabilita RLS em todas as tabelas no down() sem restaurar grants públicos', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
      }),
    } as unknown as QueryRunner;

    const migration =
      new HardenPublicSchemaRlsAndSupabaseDataApi1765601300000();
    await migration.down(queryRunner);

    expect(queries).toHaveLength(
      HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES.length,
    );
    for (const table of HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES) {
      expect(queries).toContain(
        `ALTER TABLE IF EXISTS "public"."${table}" DISABLE ROW LEVEL SECURITY`,
      );
    }
    expect(queries.some((sql) => /\bGRANT\b/i.test(sql))).toBe(false);
  });
});
