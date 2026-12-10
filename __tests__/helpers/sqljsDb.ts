/** In-memory SQLite (sql.js) implementing the app's DB interface, so tests run real SQL. */
import initSqlJs from 'sql.js';
import type { DB, Param } from '@/data/db';
import { migrate } from '@/data/db';

export async function createTestDb(): Promise<DB> {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  const all = <T>(sql: string, params: Param[]): T[] => {
    const stmt = raw.prepare(sql);
    stmt.bind(params as (string | number | null)[]);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    stmt.free();
    return rows;
  };
  const db: DB = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params) {
      raw.run(sql, params as (string | number | null)[]);
      const changes = raw.getRowsModified();
      const id = raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] as number;
      return { changes, lastInsertRowId: id ?? 0 };
    },
    async getAllAsync(sql, params) {
      return all(sql, params);
    },
    async getFirstAsync(sql, params) {
      return (all(sql, params)[0] ?? null) as never;
    },
    async withTransactionAsync(fn) {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  await migrate(db);
  return db;
}
