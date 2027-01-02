import type { Table } from 'dexie';
import { db as defaultDb, kvGet, kvSet, onLocalDataChange, type GrunkrDB } from './db';
import { isCloudEnabled, supabase as defaultSupabase } from './supabase';
import type { PlanVersion, PlanVersionRow, SyncMeta, SyncState } from './types';

const LAST_SYNC_KEY = 'grunkr_last_sync';
const CURSOR_KEY = 'grunkr_cursor';
const PULL_PAGE_SIZE = 200;
const PUSH_BATCH_SIZE = 50;

export interface SyncQueryResult<R> {
  data: R[] | null;
  error: { message: string } | null;
}

export interface SyncClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (col: string, val: string) => {
        gt: (col: string, val: string) => {
          order: (col: string, opts: { ascending: boolean }) => {
            range: (from: number, to: number) => PromiseLike<SyncQueryResult<any>>;
          };
        };
        order: (col: string, opts: { ascending: boolean }) => {
          range: (from: number, to: number) => PromiseLike<SyncQueryResult<any>>;
        };
      };
    };
    upsert: (rows: any[], opts: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }>;
  };
}

export const planVersionToRow = (v: PlanVersion): PlanVersionRow => ({
  id: v.id,
  user_id: v.userId,
  version_number: v.versionNumber,
  name: v.name,
  description: v.description ?? '',
  status: v.status,
  snapshot: v.snapshot,
  parent_version_id: v.parentVersionId ?? null,
  published_at: v.publishedAt ?? null,
  archived_at: v.archivedAt ?? null,
  created_at: v.createdAt,
  updated_at: v.updatedAt,
  deleted: v.deleted
});

export const rowToPlanVersion = (r: PlanVersionRow): PlanVersion => ({
  id: r.id,
  userId: r.user_id,
  versionNumber: r.version_number,
  name: r.name,
  description: r.description ?? '',
  status: r.status,
  snapshot: r.snapshot ?? {
    people: [],
    sharedAccounts: [],
    sharedExpenses: [],
    categories: [],
    budgetItems: []
  },
  parentVersionId: r.parent_version_id ?? null,
  publishedAt: r.published_at ?? null,
  archivedAt: r.archived_at ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

async function pullTableRows<R>(
  tableName: string,
  userId: string,
  client: SyncClient,
  sinceCursor: string | null
): Promise<R[]> {
  const rows: R[] = [];
  let offset = 0;

  while (true) {
    const base = client.from(tableName).select('*').eq('user_id', userId);
    const filtered = sinceCursor ? base.gt('updated_at', sinceCursor) : base;
    const { data, error } = await filtered
      .order('updated_at', { ascending: true })
      .range(offset, offset + PULL_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`${tableName} pull: ${error.message}`);
    }
    const page = (data ?? []) as R[];
    rows.push(...page);
    if (page.length < PULL_PAGE_SIZE) break;
    offset += PULL_PAGE_SIZE;
  }

  return rows;
}

export async function syncTable<T extends SyncMeta, R extends { updated_at: string }>(
  table: Table<T, string>,
  tableName: string,
  userId: string,
  client: SyncClient,
  toRow: (item: T) => R,
  fromRow: (row: R) => T,
  database: GrunkrDB = defaultDb
): Promise<{ pushed: number; pulled: number }> {
  const cursorKey = `${CURSOR_KEY}:${userId}:${tableName}`;
  const existingCursor = (await kvGet<string>(cursorKey, database)) ?? null;

  const cloudRows = await pullTableRows<R>(tableName, userId, client, existingCursor);
  let pulled = 0;
  let maxCursor = existingCursor;

  if (cloudRows.length > 0) {
    await table.db.transaction('rw', table, async () => {
      for (const raw of cloudRows) {
        if (raw.updated_at && (!maxCursor || Date.parse(raw.updated_at) > Date.parse(maxCursor))) {
          maxCursor = raw.updated_at;
        }
        const incoming = fromRow(raw);
        const local = await table.get(incoming.id);
        const incomingTs = Date.parse(incoming.updatedAt);
        const localTs = local ? Date.parse(local.updatedAt) : -Infinity;
        if (!local || local.dirty === 0 || incomingTs > localTs) {
          if (
            local &&
            local.dirty === 0 &&
            incoming.updatedAt === local.updatedAt &&
            incoming.deleted === local.deleted
          ) {
            continue;
          }
          await table.put({ ...incoming, dirty: 0 });
          pulled++;
        }
      }
    });
  }

  const dirtyRows = await table.where('[userId+dirty]').equals([userId, 1]).toArray();
  let pushed = 0;

  for (let i = 0; i < dirtyRows.length; i += PUSH_BATCH_SIZE) {
    const batch = dirtyRows.slice(i, i + PUSH_BATCH_SIZE);
    const { error } = await client.from(tableName).upsert(batch.map(toRow), { onConflict: 'id' });
    if (error) {
      throw new Error(`${tableName} push: ${error.message}`);
    }
    await table.db.transaction('rw', table, async () => {
      for (const row of batch) {
        if (row.updatedAt && (!maxCursor || Date.parse(row.updatedAt) > Date.parse(maxCursor))) {
          maxCursor = row.updatedAt;
        }
        const current = await table.get(row.id);
        if (current && current.updatedAt === row.updatedAt) {
          await table.put({ ...current, dirty: 0 });
        }
      }
    });
    pushed += batch.length;
  }

  if (maxCursor && maxCursor !== existingCursor) {
    await kvSet(cursorKey, maxCursor, database);
  }

  return { pushed, pulled };
}

type Listener = (state: SyncState) => void;

export class SyncManager {
  private userId: string | null = null;
  private activePromise: Promise<void> | null = null;
  private queued = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribeLocal: (() => void) | null = null;
  private listeners = new Set<Listener>();
  private state: SyncState = {
    status: 'idle',
    lastSyncAt: null,
    lastError: null,
    pendingPush: 0
  };

  constructor(
    private database: GrunkrDB = defaultDb,
    private client: SyncClient | null = defaultSupabase as unknown as SyncClient | null,
    private enabled: boolean = isCloudEnabled,
    private onDataUpdated?: () => void
  ) {}

  getState(): SyncState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private setState(partial: Partial<SyncState>): void {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) l(this.state);
  }

  async countPending(userId: string): Promise<number> {
    return this.database.planVersions.where('[userId+dirty]').equals([userId, 1]).count();
  }

  async start(userId: string, onDataUpdated?: () => void): Promise<void> {
    this.stop();
    this.userId = userId;
    if (onDataUpdated) this.onDataUpdated = onDataUpdated;

    if (!this.enabled || !this.client) {
      this.setState({ status: 'idle', lastError: null, pendingPush: 0 });
      return;
    }

    const last = await kvGet<string>(`${LAST_SYNC_KEY}:${userId}`, this.database);
    const pendingPush = await this.countPending(userId);
    this.setState({ lastSyncAt: last ?? null, pendingPush });

    this.unsubscribeLocal = onLocalDataChange(() => {
      if (this.userId) {
        void this.countPending(this.userId).then((n) => this.setState({ pendingPush: n }));
      }
      this.scheduleSync(1200);
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }

    this.intervalTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void this.syncNow();
      }
    }, 60_000);

    // Wait for initial pull so App.tsx pulls cloud versions before bootstrapping v1
    await this.syncNow();
  }

  stop(): void {
    this.userId = null;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.unsubscribeLocal) {
      this.unsubscribeLocal();
      this.unsubscribeLocal = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
    this.setState({ status: 'idle', lastError: null, pendingPush: 0 });
  }

  private handleOnline = (): void => {
    void this.syncNow();
  };

  private handleOffline = (): void => {
    this.setState({ status: 'offline' });
  };

  scheduleSync(delayMs = 1200): void {
    if (!this.enabled || !this.client || !this.userId) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow();
    }, delayMs);
  }

  syncNow(): Promise<void> {
    if (!this.enabled || !this.client || !this.userId) return Promise.resolve();
    if (this.activePromise) {
      this.queued = true;
      return this.activePromise;
    }
    const userId = this.userId;

    const run = async (): Promise<void> => {
      do {
        this.queued = false;
        if (this.userId !== userId) break;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const pending = await this.countPending(userId);
          this.setState({ status: 'offline', pendingPush: pending });
          break;
        }
        this.setState({ status: 'syncing', lastError: null });
        try {
          const res = await syncTable(
            this.database.planVersions,
            'plan_versions',
            userId,
            this.client!,
            planVersionToRow,
            rowToPlanVersion,
            this.database
          );

          const now = new Date().toISOString();
          await kvSet(`${LAST_SYNC_KEY}:${userId}`, now, this.database);
          const pending = await this.countPending(userId);
          this.setState({ status: 'idle', lastSyncAt: now, lastError: null, pendingPush: pending });

          if (res.pulled > 0) {
            this.onDataUpdated?.();
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const pending = await this.countPending(userId);
          this.setState({ status: 'error', lastError: msg, pendingPush: pending });
        }
      } while (this.queued && this.userId === userId);
    };

    this.activePromise = run().finally(() => {
      this.activePromise = null;
    });
    return this.activePromise;
  }
}

export const syncManager = new SyncManager();
