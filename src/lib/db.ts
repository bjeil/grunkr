import Dexie, { type Table } from 'dexie';
import type {
  BudgetItem,
  Category,
  GrunkrBackup,
  KvEntry,
  Person,
  PlanSnapshot,
  PlanVersion,
  SharedAccount,
  SharedExpense
} from './types';
import { buildDefaultCategories, buildEmptyPlanSnapshot, buildSampleSharedSetup, buildSampleSnapshot } from './defaults';
import { cloneSnapshot, nextVersionNumber } from './versionDiff';
import { createId } from './ids';
import { currentMonth } from './format';

export class GrunkrDB extends Dexie {
  planVersions!: Table<PlanVersion, string>;
  // Legacy tables preserved for automatic v1/v2 -> v3 migration
  people!: Table<Person, string>;
  sharedAccounts!: Table<SharedAccount, string>;
  sharedExpenses!: Table<SharedExpense, string>;
  categories!: Table<Category, string>;
  budgetItems!: Table<BudgetItem, string>;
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
            if (item.personId === undefined) item.personId = null;
          });
      });
    this.version(3).stores({
      planVersions: 'id, userId, status, updatedAt, [userId+dirty]',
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

export function sortPlanVersions(versions: PlanVersion[]): PlanVersion[] {
  const rank: Record<PlanVersion['status'], number> = {
    production: 0,
    draft: 1,
    archived: 2
  };
  return versions
    .filter((v) => !v.deleted)
    .slice()
    .sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return b.versionNumber - a.versionNumber || b.updatedAt.localeCompare(a.updatedAt);
    });
}

export async function loadPlanVersions(userId: string, database: GrunkrDB = db): Promise<PlanVersion[]> {
  const rows = await database.planVersions.where('userId').equals(userId).toArray();
  return sortPlanVersions(rows);
}

/**
 * Sikrer at brukeren har minst én aktiv produksjonsversjon.
 * Kjøres atomisk i Dexie rw-transaksjon (hindrer StrictMode-duplikater).
 * Migrerer eventuelle legacy v1/v2-tabeller automatisk inn i v1 (Produksjon).
 */
export async function ensureInitialProductionVersion(
  userId: string,
  database: GrunkrDB = db
): Promise<PlanVersion[]> {
  let created = false;
  const result = await database.transaction(
    'rw',
    [
      database.planVersions,
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
      database.categories,
      database.budgetItems
    ],
    async () => {
      const existing = await database.planVersions.where('userId').equals(userId).toArray();
      const active = sortPlanVersions(existing);
      if (active.length > 0) return active;

      // Check legacy tables for this userId
      const [legacyPeople, legacyAccounts, legacyExpenses, legacyCats, legacyItems] = await Promise.all([
        database.people.where('userId').equals(userId).toArray(),
        database.sharedAccounts.where('userId').equals(userId).toArray(),
        database.sharedExpenses.where('userId').equals(userId).toArray(),
        database.categories.where('userId').equals(userId).toArray(),
        database.budgetItems.where('userId').equals(userId).toArray()
      ]);

      const now = new Date().toISOString();
      const hasLegacyContent =
        legacyAccounts.some((a) => !a.deleted) ||
        legacyExpenses.some((e) => !e.deleted) ||
        legacyItems.some((i) => !i.deleted);

      let snapshot: PlanSnapshot;
      if (hasLegacyContent) {
        snapshot = {
          people: legacyPeople.filter((p) => !p.deleted),
          sharedAccounts: legacyAccounts.filter((a) => !a.deleted),
          sharedExpenses: legacyExpenses.filter((e) => !e.deleted),
          categories: legacyCats.filter((c) => !c.deleted).length > 0
            ? legacyCats.filter((c) => !c.deleted)
            : buildDefaultCategories(userId, now),
          budgetItems: legacyItems.filter((i) => !i.deleted).map((i) => ({ ...i, personId: i.personId ?? null }))
        };
        if (snapshot.people.length === 0) {
          snapshot.people = buildEmptyPlanSnapshot(userId, now).people;
        }
      } else {
        snapshot = buildEmptyPlanSnapshot(userId, now);
      }

      const v1: PlanVersion = {
        id: createId(),
        userId,
        versionNumber: 1,
        name: 'Startversjon',
        description: hasLegacyContent ? 'Migrert fra tidligere lokal lagring' : 'Første budsjett- og felleskontoversjon',
        status: 'production',
        snapshot,
        parentVersionId: null,
        publishedAt: now,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
        deleted: false,
        dirty: 1
      };

      await database.planVersions.put(v1);
      created = true;
      return [v1];
    }
  );

  if (created) emitLocalDataChange();
  return result;
}

export async function savePlanVersion(
  version: PlanVersion,
  database: GrunkrDB = db
): Promise<PlanVersion> {
  const stamped: PlanVersion = {
    ...version,
    updatedAt: new Date().toISOString(),
    dirty: 1
  };
  await database.planVersions.put(stamped);
  emitLocalDataChange();
  return stamped;
}

export async function createDraftFromVersion(
  userId: string,
  source: PlanVersion,
  name: string,
  description = '',
  database: GrunkrDB = db
): Promise<PlanVersion> {
  const now = new Date().toISOString();
  const created = await database.transaction('rw', database.planVersions, async () => {
    const all = await database.planVersions.where('userId').equals(userId).toArray();
    const versionNumber = nextVersionNumber(all);
    const draft: PlanVersion = {
      id: createId(),
      userId,
      versionNumber,
      name: name.trim() || `Utkast v${versionNumber}`,
      description: description.trim(),
      status: 'draft',
      snapshot: cloneSnapshot(source.snapshot),
      parentVersionId: source.id,
      publishedAt: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      deleted: false,
      dirty: 1
    };
    await database.planVersions.put(draft);
    return draft;
  });
  emitLocalDataChange();
  return created;
}

export async function publishDraftToProduction(
  userId: string,
  draftId: string,
  meta?: { name?: string; description?: string },
  database: GrunkrDB = db
): Promise<PlanVersion | null> {
  const now = new Date().toISOString();
  const updated = await database.transaction('rw', database.planVersions, async () => {
    const draft = await database.planVersions.get(draftId);
    if (!draft || draft.deleted || draft.status === 'production') return null;

    const all = await database.planVersions.where('userId').equals(userId).toArray();
    for (const v of all) {
      if (!v.deleted && v.status === 'production' && v.id !== draftId) {
        await database.planVersions.put({
          ...v,
          status: 'archived',
          archivedAt: now,
          updatedAt: now,
          dirty: 1
        });
      }
    }

    const nextProd: PlanVersion = {
      ...draft,
      name: meta?.name?.trim() || draft.name,
      description: meta?.description !== undefined ? meta.description.trim() : draft.description,
      status: 'production',
      publishedAt: now,
      archivedAt: null,
      updatedAt: now,
      dirty: 1
    };
    await database.planVersions.put(nextProd);
    return nextProd;
  });

  if (updated) emitLocalDataChange();
  return updated;
}

export async function softDeletePlanVersion(
  id: string,
  database: GrunkrDB = db
): Promise<PlanVersion | null> {
  const existing = await database.planVersions.get(id);
  if (!existing || existing.status === 'production') return null;
  await database.planVersions.put({
    ...existing,
    deleted: true,
    updatedAt: new Date().toISOString(),
    dirty: 1
  });
  emitLocalDataChange();
  return existing;
}

export async function restorePlanVersion(
  snapshot: PlanVersion,
  database: GrunkrDB = db
): Promise<void> {
  await database.planVersions.put({
    ...snapshot,
    deleted: false,
    updatedAt: new Date().toISOString(),
    dirty: 1
  });
  emitLocalDataChange();
}

export function applySampleToSnapshot(
  current: PlanSnapshot,
  userId: string,
  month: string = currentMonth()
): PlanSnapshot {
  const cats = current.categories.filter((c) => !c.deleted).length > 0
    ? current.categories.filter((c) => !c.deleted)
    : buildDefaultCategories(userId);
  return buildSampleSnapshot(userId, cats, month);
}

export function applySampleSharedToSnapshot(
  current: PlanSnapshot,
  userId: string
): PlanSnapshot {
  const sample = buildSampleSharedSetup(userId);
  return {
    ...current,
    people: sample.people,
    sharedAccounts: sample.sharedAccounts,
    sharedExpenses: sample.sharedExpenses
  };
}

export async function countLocalPlanVersions(
  localUserId = 'local',
  database: GrunkrDB = db
): Promise<number> {
  const rows = await database.planVersions.where('userId').equals(localUserId).toArray();
  const active = rows.filter((v) => !v.deleted);
  const hasContent = active.some(
    (v) =>
      v.snapshot.sharedAccounts.length > 0 ||
      v.snapshot.sharedExpenses.length > 0 ||
      v.snapshot.budgetItems.length > 0
  );
  return hasContent ? active.length : 0;
}

export async function migrateLocalPlanVersionsToUser(
  targetUserId: string,
  localUserId = 'local',
  database: GrunkrDB = db
): Promise<number> {
  const now = new Date().toISOString();
  let migrated = 0;

  await database.transaction('rw', database.planVersions, async () => {
    const localRows = await database.planVersions.where('userId').equals(localUserId).toArray();
    const activeLocal = localRows.filter((v) => !v.deleted);
    if (activeLocal.length === 0) return;

    const existingTarget = (await database.planVersions.where('userId').equals(targetUserId).toArray()).filter(
      (v) => !v.deleted
    );
    const hasTargetProd = existingTarget.some((v) => v.status === 'production');
    let nextNum = nextVersionNumber(existingTarget);

    for (const v of activeLocal) {
      const status: PlanVersion['status'] =
        v.status === 'production' && hasTargetProd ? 'draft' : v.status;
      await database.planVersions.put({
        ...v,
        userId: targetUserId,
        versionNumber: hasTargetProd ? nextNum++ : v.versionNumber,
        status,
        name: v.status === 'production' && hasTargetProd ? `${v.name} (lokal)` : v.name,
        updatedAt: now,
        dirty: 1
      });
      migrated++;
    }
  });

  if (migrated > 0) emitLocalDataChange();
  return migrated;
}

export async function clearUserData(userId: string, database: GrunkrDB = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.planVersions,
      database.people,
      database.sharedAccounts,
      database.sharedExpenses,
      database.categories,
      database.budgetItems,
      database.kv
    ],
    async () => {
      await Promise.all([
        database.planVersions.where('userId').equals(userId).delete(),
        database.people.where('userId').equals(userId).delete(),
        database.sharedAccounts.where('userId').equals(userId).delete(),
        database.sharedExpenses.where('userId').equals(userId).delete(),
        database.categories.where('userId').equals(userId).delete(),
        database.budgetItems.where('userId').equals(userId).delete(),
        database.kv.delete(`categories_seeded:${userId}`),
        database.kv.delete(`people_seeded:${userId}`)
      ]);
    }
  );
  emitLocalDataChange();
}

export async function exportUserBackup(userId: string, database: GrunkrDB = db): Promise<GrunkrBackup> {
  const planVersions = await loadPlanVersions(userId, database);
  return {
    version: 3,
    app: 'grunkr',
    exportedAt: new Date().toISOString(),
    planVersions
  };
}

export async function importUserBackup(
  userId: string,
  backup: GrunkrBackup,
  database: GrunkrDB = db
): Promise<void> {
  const now = new Date().toISOString();

  await database.transaction('rw', database.planVersions, async () => {
    if (Array.isArray(backup.planVersions) && backup.planVersions.length > 0) {
      await database.planVersions.bulkPut(
        backup.planVersions.map((v) => ({
          ...v,
          userId,
          updatedAt: now,
          deleted: Boolean(v.deleted),
          dirty: 1 as const
        }))
      );
      return;
    }

    // Legacy v1/v2 backup -> import as a new draft (or production if none exists)
    const existing = (await database.planVersions.where('userId').equals(userId).toArray()).filter((v) => !v.deleted);
    const hasProd = existing.some((v) => v.status === 'production');
    const snapshot: PlanSnapshot = {
      people: backup.people && backup.people.length > 0 ? backup.people : buildEmptyPlanSnapshot(userId, now).people,
      sharedAccounts: backup.sharedAccounts ?? [],
      sharedExpenses: backup.sharedExpenses ?? [],
      categories: backup.categories && backup.categories.length > 0 ? backup.categories : buildDefaultCategories(userId, now),
      budgetItems: (backup.budgetItems ?? []).map((b) => ({ ...b, personId: b.personId ?? null }))
    };

    const versionNumber = nextVersionNumber(existing);
    await database.planVersions.put({
      id: createId(),
      userId,
      versionNumber,
      name: `Importert backup v${versionNumber}`,
      description: 'Importert fra JSON-sikkerhetskopi',
      status: hasProd ? 'draft' : 'production',
      snapshot,
      parentVersionId: null,
      publishedAt: hasProd ? null : now,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      deleted: false,
      dirty: 1
    });
  });

  emitLocalDataChange();
}
