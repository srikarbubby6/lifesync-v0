/** On phones: the app's database is expo-sqlite (a file on the device). The web demo uses DbProvider.web.tsx. */
import React, { createContext, useContext, useMemo } from 'react';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { DATABASE_NAME, DB, migrate } from './db';

export function adaptDb(db: SQLiteDatabase): DB {
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, params) => db.runAsync(sql, params),
    getAllAsync: <T,>(sql: string, params: (string | number | null)[]) => db.getAllAsync<T>(sql, params),
    getFirstAsync: <T,>(sql: string, params: (string | number | null)[]) => db.getFirstAsync<T>(sql, params),
    withTransactionAsync: (fn) => db.withTransactionAsync(fn),
  };
}

const DbCtx = createContext<DB | null>(null);

function Bridge({ children }: { children: React.ReactNode }) {
  const sqlite = useSQLiteContext();
  const db = useMemo(() => adaptDb(sqlite), [sqlite]);
  return <DbCtx.Provider value={db}>{children}</DbCtx.Provider>;
}

export function DbProvider({ children }: { children: React.ReactNode }) {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={(db) => migrate(adaptDb(db))}>
      <Bridge>{children}</Bridge>
    </SQLiteProvider>
  );
}

export function useDb(): DB {
  const db = useContext(DbCtx);
  if (!db) throw new Error('useDb outside DbProvider');
  return db;
}
