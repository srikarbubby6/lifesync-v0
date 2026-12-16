/** Phones never seed demo data. The web demo's version is seed.web.ts. */
import type { AuthService } from '@/auth/authService';
import type { DB } from '@/data/db';
import type { NotificationPort } from '@/notifications/port';

export async function maybeSeedDemo(_db: DB, _auth: AuthService, _port: NotificationPort): Promise<void> {}
