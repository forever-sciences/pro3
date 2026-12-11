import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { AnalyticsEvent, DashboardConfig, WidgetKey } from './types';

export const WIDGET_KEYS: WidgetKey[] = ['trend', 'sources', 'devices', 'pages', 'funnel', 'events'];
export class EventStore {
  private db: DatabaseSync;
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(join(directory, 'pulse.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, timestamp TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS events_time ON events(timestamp);
      CREATE INDEX IF NOT EXISTS events_user_time ON events(user_id, timestamp);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  }
  insert(events: AnalyticsEvent[]): number {
    const statement = this.db.prepare('INSERT OR IGNORE INTO events(id, user_id, timestamp, payload) VALUES (?, ?, ?, ?)');
    let inserted = 0;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const event of events) inserted += Number(statement.run(event.id, event.userId, event.timestamp, JSON.stringify(event)).changes);
      this.db.exec('COMMIT');
      return inserted;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  all(): AnalyticsEvent[] {
    return this.db.prepare('SELECT payload FROM events ORDER BY timestamp, rowid').all().map(row => JSON.parse(String(row.payload)) as AnalyticsEvent);
  }
  recent(since: string): AnalyticsEvent[] {
    return this.db.prepare('SELECT payload FROM events WHERE timestamp >= ? ORDER BY timestamp, rowid').all(since).map(row => JSON.parse(String(row.payload)) as AnalyticsEvent);
  }
  dashboard(): DashboardConfig {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'dashboard'").get();
    return row ? JSON.parse(String(row.value)) as DashboardConfig : { widgets: [...WIDGET_KEYS] };
  }
  saveDashboard(config: DashboardConfig): void {
    this.db.prepare("INSERT INTO settings(key,value) VALUES ('dashboard',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(config));
  }
  health(): { status: 'ok'; storage: 'sqlite'; events: number } {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM events').get();
    return { status: 'ok', storage: 'sqlite', events: Number(row?.count ?? 0) };
  }
  close(): void { this.db.close(); }
}

const globalStore = globalThis as typeof globalThis & { __pulseStores?: Map<string, EventStore> };
export function getStore(): EventStore {
  const directory = resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || join(process.cwd(), 'data'));
  const stores = globalStore.__pulseStores ??= new Map();
  let store = stores.get(directory);
  if (!store) { store = new EventStore(directory); stores.set(directory, store); }
  return store;
}
