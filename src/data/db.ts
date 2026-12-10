/**
 * Minimal async database interface. expo-sqlite's SQLiteDatabase satisfies it on device;
 * tests use an in-memory sql.js adapter with real SQL, so constraints are actually exercised.
 */
export type Param = string | number | null;

export interface DB {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: Param[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, params: Param[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: Param[]): Promise<T | null>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

export const DATABASE_NAME = 'lifesync.db';
export const DATABASE_VERSION = 1;

/** PRD p.10 minimum logical data model. Every row carries userId and every query filters by it. */
const V1 = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS user_profile (
  userId TEXT PRIMARY KEY NOT NULL,
  onboardingComplete INTEGER NOT NULL DEFAULT 0,
  preferredName TEXT,
  timeZone TEXT NOT NULL,
  reminderOffsets TEXT NOT NULL,
  interests TEXT,
  workHours TEXT,
  profession TEXT,
  updatedAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS event_draft (
  draftId TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL,
  intent TEXT NOT NULL,
  title TEXT,
  start TEXT,
  missingFields TEXT NOT NULL,
  status TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_draft_user ON event_draft(userId);
CREATE TABLE IF NOT EXISTS event (
  eventId TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL,
  title TEXT NOT NULL,
  startInstant INTEGER NOT NULL,
  timeZone TEXT NOT NULL,
  duration INTEGER,
  location TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  sourceDraftId TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_event_user_start ON event(userId, startInstant);
CREATE TABLE IF NOT EXISTS reminder (
  reminderId TEXT PRIMARY KEY NOT NULL,
  eventId TEXT NOT NULL REFERENCES event(eventId) ON DELETE CASCADE,
  userId TEXT NOT NULL,
  offsetMinutes INTEGER NOT NULL,
  triggerInstant INTEGER NOT NULL,
  nativeId TEXT,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminder_user ON reminder(userId, eventId);
`;

export async function migrate(db: DB): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  if (current >= DATABASE_VERSION) {
    await db.execAsync('PRAGMA foreign_keys = ON;');
    return;
  }
  if (current < 1) await db.execAsync(V1);
  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
