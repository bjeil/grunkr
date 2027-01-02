import type { Table } from 'dexie';
import { db as defaultDb, kvGet, kvSet, onLocalDataChange, type GrunkrDB } from './db';
import { isCloudEnabled, supabase as defaultSupabase } from './supabase';
import type {
  BudgetItem,
  BudgetItemRow,
  Category,
  CategoryRow,
  Loan,
  LoanRow,
  NetWorthItem,
  NetWorthItemRow,
  NetWorthSnapshot,
  NetWorthSnapshotRow,
  Person,
  PersonRow,
  SavingsGoal,
  SavingsGoalRow,
  SharedAccount,
  SharedAccountRow,
  SharedExpense,
  SharedExpenseRow,
  SyncMeta,
  SyncState
} from './types';

const LAST_SYNC_KEY = 'grunkr_last_sync';
const CURSOR_KEY = 'grunkr_cursor';
const PULL_PAGE_SIZE = 500;
const PUSH_BATCH_SIZE = 100;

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

const num = (v: number | string | null | undefined, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// Mappers
const personToRow = (p: Person): PersonRow => ({
  id: p.id,
  user_id: p.userId,
  name: p.name,
  ownership_share: p.ownershipShare,
  color: p.color,
  included_shared_account_ids: p.includedSharedAccountIds ?? [],
  sort_order: p.sortOrder,
  updated_at: p.updatedAt,
  deleted: p.deleted
});

const rowToPerson = (r: PersonRow): Person => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  ownershipShare: num(r.ownership_share),
  color: r.color,
  includedSharedAccountIds: Array.isArray(r.included_shared_account_ids) ? r.included_shared_account_ids : [],
  sortOrder: r.sort_order,
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const sharedAccountToRow = (a: SharedAccount): SharedAccountRow => ({
  id: a.id,
  user_id: a.userId,
  name: a.name,
  description: a.description ?? '',
  sort_order: a.sortOrder,
  updated_at: a.updatedAt,
  deleted: a.deleted
});

const rowToSharedAccount = (r: SharedAccountRow): SharedAccount => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  description: r.description ?? '',
  sortOrder: r.sort_order,
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const sharedExpenseToRow = (e: SharedExpense): SharedExpenseRow => ({
  id: e.id,
  user_id: e.userId,
  account_id: e.accountId,
  name: e.name,
  group_label: e.groupLabel ?? '',
  amount: e.amount,
  split_type: e.splitType,
  participant_ids: e.participantIds ?? [],
  split_shares: e.splitShares ?? {},
  note: e.note ?? '',
  sort_order: e.sortOrder,
  updated_at: e.updatedAt,
  deleted: e.deleted
});

const rowToSharedExpense = (r: SharedExpenseRow): SharedExpense => ({
  id: r.id,
  userId: r.user_id,
  accountId: r.account_id,
  name: r.name,
  groupLabel: r.group_label ?? '',
  amount: num(r.amount),
  splitType: r.split_type,
  participantIds: Array.isArray(r.participant_ids) ? r.participant_ids : [],
  splitShares: r.split_shares && typeof r.split_shares === 'object' ? r.split_shares : {},
  note: r.note ?? '',
  sortOrder: r.sort_order,
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const categoryToRow = (c: Category): CategoryRow => ({
  id: c.id,
  user_id: c.userId,
  name: c.name,
  kind: c.kind,
  color: c.color,
  sort_order: c.sortOrder,
  updated_at: c.updatedAt,
  deleted: c.deleted
});

const rowToCategory = (r: CategoryRow): Category => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  kind: r.kind,
  color: r.color,
  sortOrder: r.sort_order,
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const budgetItemToRow = (b: BudgetItem): BudgetItemRow => ({
  id: b.id,
  user_id: b.userId,
  kind: b.kind,
  name: b.name,
  category_id: b.categoryId,
  person_id: b.personId ?? null,
  amount: b.amount,
  recurrence: b.recurrence,
  month: b.month,
  end_month: b.endMonth,
  month_overrides: b.monthOverrides ?? {},
  note: b.note ?? '',
  updated_at: b.updatedAt,
  deleted: b.deleted
});

const rowToBudgetItem = (r: BudgetItemRow): BudgetItem => ({
  id: r.id,
  userId: r.user_id,
  kind: r.kind,
  name: r.name,
  categoryId: r.category_id,
  personId: r.person_id ?? null,
  amount: num(r.amount),
  recurrence: r.recurrence,
  month: r.month,
  endMonth: r.end_month,
  monthOverrides: r.month_overrides ?? {},
  note: r.note ?? '',
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const loanToRow = (l: Loan): LoanRow => ({
  id: l.id,
  user_id: l.userId,
  name: l.name,
  loan_type: l.loanType,
  principal: l.principal,
  annual_rate: l.annualRate,
  term_years: l.termYears,
  payments_per_year: l.paymentsPerYear,
  term_fee: l.termFee,
  start_month: l.startMonth,
  extra_payment: l.extraPayment,
  lump_sum_amount: l.lumpSumAmount,
  lump_sum_term: l.lumpSumTerm,
  rate_delta: l.rateDelta,
  updated_at: l.updatedAt,
  deleted: l.deleted
});

const rowToLoan = (r: LoanRow): Loan => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  loanType: r.loan_type,
  principal: num(r.principal),
  annualRate: num(r.annual_rate),
  termYears: num(r.term_years),
  paymentsPerYear: r.payments_per_year,
  termFee: num(r.term_fee),
  startMonth: r.start_month,
  extraPayment: num(r.extra_payment),
  lumpSumAmount: num(r.lump_sum_amount),
  lumpSumTerm: r.lump_sum_term,
  rateDelta: num(r.rate_delta),
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const goalToRow = (g: SavingsGoal): SavingsGoalRow => ({
  id: g.id,
  user_id: g.userId,
  name: g.name,
  target_amount: g.targetAmount,
  current_amount: g.currentAmount,
  monthly_contribution: g.monthlyContribution,
  target_date: g.targetDate,
  color: g.color,
  note: g.note ?? '',
  updated_at: g.updatedAt,
  deleted: g.deleted
});

const rowToGoal = (r: SavingsGoalRow): SavingsGoal => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  targetAmount: num(r.target_amount),
  currentAmount: num(r.current_amount),
  monthlyContribution: num(r.monthly_contribution),
  targetDate: r.target_date,
  color: r.color,
  note: r.note ?? '',
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const netWorthItemToRow = (i: NetWorthItem): NetWorthItemRow => ({
  id: i.id,
  user_id: i.userId,
  kind: i.kind,
  category: i.category,
  name: i.name,
  amount: i.amount,
  note: i.note ?? '',
  updated_at: i.updatedAt,
  deleted: i.deleted
});

const rowToNetWorthItem = (r: NetWorthItemRow): NetWorthItem => ({
  id: r.id,
  userId: r.user_id,
  kind: r.kind,
  category: r.category,
  name: r.name,
  amount: num(r.amount),
  note: r.note ?? '',
  updatedAt: r.updated_at,
  deleted: r.deleted,
  dirty: 0
});

const snapshotToRow = (s: NetWorthSnapshot): NetWorthSnapshotRow => ({
  id: s.id,
  user_id: s.userId,
  month: s.month,
  total_assets: s.totalAssets,
  total_liabilities: s.totalLiabilities,
  net_worth: s.netWorth,
  updated_at: s.updatedAt,
  deleted: s.deleted
});

const rowToSnapshot = (r: NetWorthSnapshotRow): NetWorthSnapshot => ({
  id: r.id,
  userId: r.user_id,
  month: r.month,
  totalAssets: num(r.total_assets),
  totalLiabilities: num(r.total_liabilities),
  netWorth: num(r.net_worth),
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
    const counts = await Promise.all([
      this.database.people.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.sharedAccounts.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.sharedExpenses.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.categories.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.budgetItems.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.loans.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.savingsGoals.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.netWorthItems.where('[userId+dirty]').equals([userId, 1]).count(),
      this.database.netWorthSnapshots.where('[userId+dirty]').equals([userId, 1]).count()
    ]);
    return counts.reduce((s, n) => s + n, 0);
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
      this.scheduleSync(1500);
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

    void this.syncNow();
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

  scheduleSync(delayMs = 1500): void {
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
          // Strict FK order: people -> categories -> shared_accounts -> shared_expenses -> budget_items -> rest
          const rPeople = await syncTable(this.database.people, 'people', userId, this.client!, personToRow, rowToPerson, this.database);
          const rCats = await syncTable(this.database.categories, 'categories', userId, this.client!, categoryToRow, rowToCategory, this.database);
          const rAccs = await syncTable(this.database.sharedAccounts, 'shared_accounts', userId, this.client!, sharedAccountToRow, rowToSharedAccount, this.database);
          const rExps = await syncTable(this.database.sharedExpenses, 'shared_expenses', userId, this.client!, sharedExpenseToRow, rowToSharedExpense, this.database);
          const rBudget = await syncTable(this.database.budgetItems, 'budget_items', userId, this.client!, budgetItemToRow, rowToBudgetItem, this.database);
          const rLoans = await syncTable(this.database.loans, 'loans', userId, this.client!, loanToRow, rowToLoan, this.database);
          const rGoals = await syncTable(this.database.savingsGoals, 'savings_goals', userId, this.client!, goalToRow, rowToGoal, this.database);
          const rNw = await syncTable(this.database.netWorthItems, 'net_worth_items', userId, this.client!, netWorthItemToRow, rowToNetWorthItem, this.database);
          const rSnaps = await syncTable(this.database.netWorthSnapshots, 'net_worth_snapshots', userId, this.client!, snapshotToRow, rowToSnapshot, this.database);

          const now = new Date().toISOString();
          await kvSet(`${LAST_SYNC_KEY}:${userId}`, now, this.database);
          const pending = await this.countPending(userId);
          this.setState({ status: 'idle', lastSyncAt: now, lastError: null, pendingPush: pending });

          const pulledTotal =
            rPeople.pulled +
            rCats.pulled +
            rAccs.pulled +
            rExps.pulled +
            rBudget.pulled +
            rLoans.pulled +
            rGoals.pulled +
            rNw.pulled +
            rSnaps.pulled;
          if (pulledTotal > 0) {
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
