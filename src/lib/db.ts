import Dexie, { type Table } from 'dexie';
import type {
  BudgetItem,
  Category,
  GrunkrBackup,
  KvEntry,
  Loan,
  NetWorthItem,
  NetWorthSnapshot,
  SavingsGoal
} from './types';
import { buildDefaultCategories, buildSampleData } from './defaults';
import { currentMonth } from './format';

export class GrunkrDB extends Dexie {
  categories!: Table<Category, string>;
  budgetItems!: Table<BudgetItem, string>;
  loans!: Table<Loan, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  netWorthItems!: Table<NetWorthItem, string>;
  netWorthSnapshots!: Table<NetWorthSnapshot, string>;
  kv!: Table<KvEntry, string>;

  constructor(name = 'grunkr-db') {
    super(name);
    this.version(1).stores({
      categories: 'id, userId, kind, updatedAt, [userId+dirty]',
      budgetItems: 'id, userId, kind, categoryId, month, recurrence, updatedAt, [userId+dirty]',
      loans: 'id, userId, updatedAt, [userId+dirty]',
      savingsGoals: 'id, userId, updatedAt, [userId+dirty]',
      netWorthItems: 'id, userId, kind, updatedAt, [userId+dirty]',
      netWorthSnapshots: 'id, userId, month, updatedAt, [userId+dirty]',
      kv: 'key'
    });
  }
}

export const db = new GrunkrDB();

type ChangeListener = () => void;
const changeListeners = new Set<ChangeListener>();

export function onLocalDataChange(listener: ChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function emitLocalDataChange(): void {
  for (const l of changeListeners) l();
}

export async function kvGet<T>(key: string, database: GrunkrDB = db): Promise<T | undefined> {
  const row = await database.kv.get(key);
  return row?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown, database: GrunkrDB = db): Promise<void> {
  await database.kv.put({ key, value });
}

export interface UserDataset {
  categories: Category[];
  budgetItems: BudgetItem[];
  loans: Loan[];
  savingsGoals: SavingsGoal[];
  netWorthItems: NetWorthItem[];
  netWorthSnapshots: NetWorthSnapshot[];
}

export async function loadUserDataset(userId: string, database: GrunkrDB = db): Promise<UserDataset> {
  const [categories, budgetItems, loans, savingsGoals, netWorthItems, netWorthSnapshots] = await Promise.all([
    database.categories.where('userId').equals(userId).toArray(),
    database.budgetItems.where('userId').equals(userId).toArray(),
    database.loans.where('userId').equals(userId).toArray(),
    database.savingsGoals.where('userId').equals(userId).toArray(),
    database.netWorthItems.where('userId').equals(userId).toArray(),
    database.netWorthSnapshots.where('userId').equals(userId).toArray()
  ]);

  return {
    categories: categories.filter((c) => !c.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb')),
    budgetItems: budgetItems.filter((i) => !i.deleted),
    loans: loans.filter((l) => !l.deleted).sort((a, b) => a.name.localeCompare(b.name, 'nb')),
    savingsGoals: savingsGoals.filter((g) => !g.deleted).sort((a, b) => a.name.localeCompare(b.name, 'nb')),
    netWorthItems: netWorthItems.filter((i) => !i.deleted).sort((a, b) => a.category.localeCompare(b.category, 'nb') || a.name.localeCompare(b.name, 'nb')),
    netWorthSnapshots: netWorthSnapshots.filter((s) => !s.deleted).sort((a, b) => a.month.localeCompare(b.month))
  };
}

export async function seedDefaultCategoriesIfNeeded(userId: string, database: GrunkrDB = db): Promise<Category[]> {
  let didSeed = false;
  const result = await database.transaction('rw', [database.categories, database.kv], async () => {
    const existing = await database.categories.where('userId').equals(userId).toArray();
    const active = existing.filter((c) => !c.deleted);
    if (active.length > 0) return active;

    const seededRow = await database.kv.get(`categories_seeded:${userId}`);
    if (seededRow?.value) return active;

    const defaults = buildDefaultCategories(userId);
    await database.categories.bulkPut(defaults);
    await database.kv.put({ key: `categories_seeded:${userId}`, value: true });
    didSeed = true;
    return defaults;
  });

  if (didSeed) {
    emitLocalDataChange();
  }
  return result;
}

export async function loadSampleDataIntoDb(
  userId: string,
  month: string = currentMonth(),
  database: GrunkrDB = db
): Promise<void> {
  const cats = await seedDefaultCategoriesIfNeeded(userId, database);
  const sample = buildSampleData(userId, cats, month);
  await database.transaction(
    'rw',
    [database.budgetItems, database.loans, database.savingsGoals, database.netWorthItems, database.netWorthSnapshots],
    async () => {
      await database.budgetItems.bulkPut(sample.budgetItems);
      await database.loans.bulkPut(sample.loans);
      await database.savingsGoals.bulkPut(sample.savingsGoals);
      await database.netWorthItems.bulkPut(sample.netWorthItems);
      await database.netWorthSnapshots.bulkPut(sample.netWorthSnapshots);
    }
  );
  emitLocalDataChange();
}

export async function saveEntity<T extends { id: string; updatedAt: string; dirty: 0 | 1 }>(
  table: Table<T, string>,
  item: T
): Promise<void> {
  await table.put({
    ...item,
    updatedAt: new Date().toISOString(),
    dirty: 1
  });
  emitLocalDataChange();
}

export async function softDeleteEntity<T extends { id: string; updatedAt: string; deleted: boolean; dirty: 0 | 1 }>(
  table: Table<T, string>,
  id: string
): Promise<T | null> {
  const existing = await table.get(id);
  if (!existing) return null;
  await table.put({
    ...existing,
    deleted: true,
    updatedAt: new Date().toISOString(),
    dirty: 1
  });
  emitLocalDataChange();
  return existing;
}

export async function restoreEntity<T extends { id: string; updatedAt: string; deleted: boolean; dirty: 0 | 1 }>(
  table: Table<T, string>,
  snapshot: T
): Promise<void> {
  await table.put({
    ...snapshot,
    deleted: false,
    updatedAt: new Date().toISOString(),
    dirty: 1
  });
  emitLocalDataChange();
}

export async function countLocalRecords(localUserId = 'local', database: GrunkrDB = db): Promise<number> {
  const [c, b, l, g, n, s] = await Promise.all([
    database.budgetItems.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.loans.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.savingsGoals.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.netWorthItems.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.netWorthSnapshots.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.categories.where('userId').equals(localUserId).filter((r) => !r.deleted).count()
  ]);
  // Only count user data (excluding untouched default categories if no items exist)
  const contentCount = c + b + l + g + n;
  return contentCount > 0 ? contentCount + s : 0;
}

/**
 * Flytter alle lokale poster ('local') over til innlogget Supabase-bruker og markerer dem for opplasting.
 */
export async function migrateLocalDataToUser(
  targetUserId: string,
  localUserId = 'local',
  database: GrunkrDB = db
): Promise<number> {
  const now = new Date().toISOString();
  let migrated = 0;

  await database.transaction(
    'rw',
    [
      database.categories,
      database.budgetItems,
      database.loans,
      database.savingsGoals,
      database.netWorthItems,
      database.netWorthSnapshots
    ],
    async () => {
      const migrateTable = async <T extends { id: string; userId: string; updatedAt: string; dirty: 0 | 1 }>(
        table: Table<T, string>
      ) => {
        const rows = await table.where('userId').equals(localUserId).toArray();
        if (rows.length === 0) return;
        await table.bulkPut(
          rows.map((r) => ({
            ...r,
            userId: targetUserId,
            updatedAt: now,
            dirty: 1 as const
          }))
        );
        migrated += rows.length;
      };

      await migrateTable(database.categories);
      await migrateTable(database.budgetItems);
      await migrateTable(database.loans);
      await migrateTable(database.savingsGoals);
      await migrateTable(database.netWorthItems);
      await migrateTable(database.netWorthSnapshots);
    }
  );

  if (migrated > 0) {
    emitLocalDataChange();
  }
  return migrated;
}

export async function clearUserData(userId: string, database: GrunkrDB = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.categories,
      database.budgetItems,
      database.loans,
      database.savingsGoals,
      database.netWorthItems,
      database.netWorthSnapshots,
      database.kv
    ],
    async () => {
      await Promise.all([
        database.categories.where('userId').equals(userId).delete(),
        database.budgetItems.where('userId').equals(userId).delete(),
        database.loans.where('userId').equals(userId).delete(),
        database.savingsGoals.where('userId').equals(userId).delete(),
        database.netWorthItems.where('userId').equals(userId).delete(),
        database.netWorthSnapshots.where('userId').equals(userId).delete(),
        database.kv.delete(`categories_seeded:${userId}`)
      ]);
    }
  );
  emitLocalDataChange();
}

export async function exportUserBackup(userId: string, database: GrunkrDB = db): Promise<GrunkrBackup> {
  const data = await loadUserDataset(userId, database);
  return {
    version: 1,
    app: 'grunkr',
    exportedAt: new Date().toISOString(),
    ...data
  };
}

export async function importUserBackup(
  userId: string,
  backup: GrunkrBackup,
  database: GrunkrDB = db
): Promise<void> {
  const now = new Date().toISOString();
  const stamp = <T extends { id: string; userId: string; updatedAt: string; deleted: boolean; dirty: 0 | 1 }>(
    rows: T[]
  ): T[] =>
    rows.map((r) => ({
      ...r,
      userId,
      updatedAt: now,
      deleted: Boolean(r.deleted),
      dirty: 1 as const
    }));

  await database.transaction(
    'rw',
    [
      database.categories,
      database.budgetItems,
      database.loans,
      database.savingsGoals,
      database.netWorthItems,
      database.netWorthSnapshots
    ],
    async () => {
      await database.categories.bulkPut(stamp(backup.categories));
      await database.budgetItems.bulkPut(stamp(backup.budgetItems));
      await database.loans.bulkPut(stamp(backup.loans));
      await database.savingsGoals.bulkPut(stamp(backup.savingsGoals));
      await database.netWorthItems.bulkPut(stamp(backup.netWorthItems));
      await database.netWorthSnapshots.bulkPut(stamp(backup.netWorthSnapshots));
    }
  );
  emitLocalDataChange();
}
