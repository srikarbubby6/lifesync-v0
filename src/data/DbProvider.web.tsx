/**
 * Web demo database: the same SQLite schema and queries, run in the browser by sql.js
 * (SQLite compiled to WebAssembly). The data is saved in this browser only (localStorage),
 * so every visitor gets their own private copy. Nothing is sent anywhere.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { View } from 'react-native';
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import type { Database } from 'sql.js';
import { DB, migrate, Param } from './db';

const KEY = 'lifesync-demo-db';
const DbCtx = createContext<DB | null>(null);

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function wrap(raw: Database): DB {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inTx = false;
  const persist = () => {
    if (inTx) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        localStorage.setItem(KEY, toBase64(raw.export()));
      } catch {
        // Private browsing or storage full: the demo keeps working for this visit.
      }
    }, 150);
  };
  const all = <T,>(sql: string, params: Param[]): T[] => {
    const stmt = raw.prepare(sql);
    stmt.bind(params as (string | number | null)[]);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    stmt.free();
    return rows;
  };
  return {
    async execAsync(sql) {
      raw.exec(sql);
      persist();
    },
    async runAsync(sql, params) {
      raw.run(sql, params as (string | number | null)[]);
      const changes = raw.getRowsModified();
      const id = raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] as number;
      persist();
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
      inTx = true;
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        inTx = false;
        persist();
      }
    },
  };
}

/** Clears the demo's saved data (used by the demo page's "Start over"). */
export function resetWebDemoData() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export function DbProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const SQL = await initSqlJs({ locateFile: () => `${process.env.EXPO_BASE_URL ?? ''}/sql-wasm.wasm` });
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(KEY);
      } catch {}
      let raw: Database;
      try {
        raw = saved ? new SQL.Database(fromBase64(saved)) : new SQL.Database();
      } catch {
        raw = new SQL.Database();
      }
      const wrapped = wrap(raw);
      await migrate(wrapped);
      if (alive) setDb(wrapped);
    })();
    return () => {
      alive = false;
    };
  }, []);
  if (!db) return <View style={{ flex: 1 }} />;
  return <DbCtx.Provider value={db}>{children}</DbCtx.Provider>;
}

export function useDb(): DB {
  const db = useContext(DbCtx);
  if (!db) throw new Error('useDb outside DbProvider');
  return db;
}
