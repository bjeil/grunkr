import Dexie, { type Table } from 'dexie';
import type {
  BudgetItem,
  Category,
  GrunkrBackup,
  KvEntry,
  Loan,
  NetWorthItem,
  NetWorthSnapshot,
  Person,
  SavingsGoal,
  SharedAccount,
  SharedExpense
} from './types';
import {
  buildDefaultCategories,
  buildDefaultPerson,
  buildSampleData,
  buildSampleSharedSetup
} from './defaults';
import { currentMonth } from './format';

export class GrunkrDB extends Dexie {
  people!: Table<Person, string>;
  sharedAccounts!: Table<SharedAccount, string>;
  sharedExpenses!: Table<SharedExpense, string>;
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
    this.version(2)
      .stores({
        people: 'id, userId, updatedAt, [userId+dirty]',
        sharedAccounts: 'id, userId, updatedAt, [userId+dirty]',
        sharedExpenses: 'id, userId, accountId, updatedAt, [userId+dirty]',
        categories: 'id, userId, kind, updatedAt, [userId+dirty]',
        budgetItems: 'id, userId, kind, categoryId, personId, month, recurrence, updatedAt, [userId+dirty]',
        loans: 'id, userId, updatedAt, [userId+dirty]',
        savingsGoals: 'id, userId, updatedAt, [userId+dirty]',
        netWorthItems: 'id, userId, kind, updatedAt, [userId+dirty]',
        netWorthSnapshots: 'id, userId, month, updatedAt, [userId+dirty]',
        kv: 'key'
      })
      .upgrade(async (tx) => {
        await tx
          .table('budgetItems')
          .toCollection()
          .modify((item: Partial<BudgetItem>) => {
            if (item.personId === undefined) {
              item.personId = null;
            }
          });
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
  people: Person[];
  sharedAccounts: SharedAccount[];
  sharedExpenses: SharedExpense[];
  categories: Category[];
  budgetItems: BudgetItem[];
  loans: Loan[];
  savingsGoals: SavingsGoal[];
  netWorthItems: NetWorthItem[];
  netWorthSnapshots: NetWorthSnapshot[];
}

export async function loadUserDataset(userId: string, database: GrunkrDB = db): Promise<UserDataset> {
  const [
    people,
    sharedAccounts,
    sharedExpenses,
    categories,
    budgetItems,
    loans,
    savingsGoals,
    netWorthItems,
    netWorthSnapshots
  ] = await Promise.all([
    database.people.where('userId').equals(userId).toArray(),
    database.sharedAccounts.where('userId').equals(userId).toArray(),
    database.sharedExpenses.where('userId').equals(userId).toArray(),
    database.categories.where('userId').equals(userId).toArray(),
    database.budgetItems.where('userId').equals(userId).toArray(),
    database.loans.where('userId').equals(userId).toArray(),
    database.savingsGoals.where('userId').equals(userId).toArray(),
    database.netWorthItems.where('userId').equals(userId).toArray(),
    database.netWorthSnapshots.where('userId').equals(userId).toArray()
  ]);

  return {
    people: people.filter((p) => !p.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb')),
    sharedAccounts: sharedAccounts.filter((a) => !a.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb')),
    sharedExpenses: sharedExpenses.filter((e) => !e.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb')),
    categories: categories.filter((c) => !c.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb')),
    budgetItems: budgetItems.filter((i) => !i.deleted).map((i) => ({ ...i, personId: i.personId ?? null })),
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

export async function seedDefaultPeopleIfNeeded(userId: string, database: GrunkrDB = db): Promise<Person[]> {
  let didSeed = false;
  const result = await database.transaction('rw', [database.people, database.kv], async () => {
    const existing = await database.people.where('userId').equals(userId).toArray();
    const active = existing.filter((p) => !p.deleted);
    if (active.length > 0) return active;

    const seededRow = await database.kv.get(`people_seeded:${userId}`);
    if (seededRow?.value) return active;

    const def = buildDefaultPerson(userId);
    await database.people.put(def);
    await database.kv.put({ key: `people_seeded:${userId}`, value: true });
    didSeed = true;
    return [def];
  });

  if (didSeed) {
    emitLocalDataChange();
  }
  return result;
}

export async function loadSampleSharedSetupIntoDb(userId: string, database: GrunkrDB = db): Promise<void> {
  const sample = buildSampleSharedSetup(userId);
  const now = new Date().toISOString();

  await database.transaction(
    'rw',
    [database.people, database.sharedAccounts, database.sharedExpenses, database.kv],
    async () => {
      const existingPeople = (await database.people.where('userId').equals(userId).toArray()).filter((p) => !p.deleted);
      // Remove untouched single default "Meg" profile when loading BE/KL/AME sample
      if (existingPeople.length === 1 && existingPeople[0].name === 'Meg') {
        await database.people.put({ ...existingPeople[0], deleted: true, updatedAt: now, dirty: 1 });
      }
      await database.people.bulkPut(sample.people);
      await database.sharedAccounts.bulkPut(sample.sharedAccounts);
      await database.sharedExpenses.bulkPut(sample.sharedExpenses);
      await database.kv.put({ key: `people_seeded:${userId}`, value: true });
    }
  );
  emitLocalDataChange();
}

export async function loadSampleDataIntoDb(
  userId: string,
  month: string = currentMonth(),
  database: GrunkrDB = db
): Promise<void> {
  const cats = await seedDefaultCategoriesIfNeeded(userId, database);
  const sample = buildSampleData(userId, cats, month);
  const now = new Date().toISOString();

  await database.transaction(
    'rw',
    [
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
      database.budgetItems,
      database.loans,
      database.savingsGoals,
      database.netWorthItems,
      database.netWorthSnapshots,
      database.kv
    ],
    async () => {
      const existingPeople = (await database.people.where('userId').equals(userId).toArray()).filter((p) => !p.deleted);
      if (existingPeople.length === 1 && existingPeople[0].name === 'Meg') {
        await database.people.put({ ...existingPeople[0], deleted: true, updatedAt: now, dirty: 1 });
      }
      await database.people.bulkPut(sample.people);
      await database.sharedAccounts.bulkPut(sample.sharedAccounts);
      await database.sharedExpenses.bulkPut(sample.sharedExpenses);
      await database.budgetItems.bulkPut(sample.budgetItems);
      await database.loans.bulkPut(sample.loans);
      await database.savingsGoals.bulkPut(sample.savingsGoals);
      await database.netWorthItems.bulkPut(sample.netWorthItems);
      await database.netWorthSnapshots.bulkPut(sample.netWorthSnapshots);
      await database.kv.put({ key: `people_seeded:${userId}`, value: true });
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
  const [p, sa, se, b, l, g, n, s] = await Promise.all([
    database.people.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.sharedAccounts.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.sharedExpenses.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.budgetItems.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.loans.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.savingsGoals.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.netWorthItems.where('userId').equals(localUserId).filter((r) => !r.deleted).count(),
    database.categories.where('userId').equals(localUserId).filter((r) => !r.deleted).count()
  ]);
  const contentCount = sa + se + b + l + g + n;
  return contentCount > 0 ? contentCount + p + s : 0;
}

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
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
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

      await migrateTable(database.people);
      await migrateTable(database.categories);
      await migrateTable(database.sharedAccounts);
      await migrateTable(database.sharedExpenses);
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
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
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
        database.people.where('userId').equals(userId).delete(),
        database.sharedAccounts.where('userId').equals(userId).delete(),
        database.sharedExpenses.where('userId').equals(userId).delete(),
        database.categories.where('userId').equals(userId).delete(),
        database.budgetItems.where('userId').equals(userId).delete(),
        database.loans.where('userId').equals(userId).delete(),
        database.savingsGoals.where('userId').equals(userId).delete(),
        database.netWorthItems.where('userId').equals(userId).delete(),
        database.netWorthSnapshots.where('userId').equals(userId).delete(),
        database.kv.delete(`categories_seeded:${userId}`),
        database.kv.delete(`people_seeded:${userId}`)
      ]);
    }
  );
  emitLocalDataChange();
}

export async function exportUserBackup(userId: string, database: GrunkrDB = db): Promise<GrunkrBackup> {
  const data = await loadUserDataset(userId, database);
  return {
    version: 2,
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
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
      database.categories,
      database.budgetItems,
      database.loans,
      database.savingsGoals,
      database.netWorthItems,
      database.netWorthSnapshots
    ],
    async () => {
      if (backup.people) await database.people.bulkPut(stamp(backup.people));
      if (backup.sharedAccounts) await database.sharedAccounts.bulkPut(stamp(backup.sharedAccounts));
      if (backup.sharedExpenses) await database.sharedExpenses.bulkPut(stamp(backup.sharedExpenses));
      await database.categories.bulkPut(stamp(backup.categories));
      await database.budgetItems.bulkPut(
        stamp(backup.budgetItems.map((b) => ({ ...b, personId: b.personId ?? null })))
      );
      await database.loans.bulkPut(stamp(backup.loans));
      await database.savingsGoals.bulkPut(stamp(backup.savingsGoals));
      await database.netWorthItems.bulkPut(stamp(backup.netWorthItems));
      await database.netWorthSnapshots.bulkPut(stamp(backup.netWorthSnapshots));
    }
  );
  emitLocalDataChange();
}
