import { describe, expect, it } from 'vitest';
import {
  GrunkrDB,
  loadUserDataset,
  migrateLocalDataToUser,
  saveEntity,
  seedDefaultCategoriesIfNeeded,
  seedDefaultPeopleIfNeeded
} from '../src/lib/db';
import { SyncManager, type SyncClient } from '../src/lib/sync';
import { createId } from '../src/lib/ids';

function createMockSupabase(initial: Record<string, any[]> = {}) {
  const store: Record<string, any[]> = {
    people: [],
    shared_accounts: [],
    shared_expenses: [],
    categories: [],
    budget_items: [],
    loans: [],
    savings_goals: [],
    net_worth_items: [],
    net_worth_snapshots: [],
    ...initial
  };
  const callOrder: string[] = [];

  const client: SyncClient = {
    from(table: string) {
      callOrder.push(table);
      return {
        select() {
          return {
            eq(col: string, val: string) {
              const baseRows = (store[table] ?? []).filter((r) => r[col] === val);
              const makeOrder = (rows: any[]) => ({
                order(orderCol: string, opts: { ascending: boolean }) {
                  const sorted = rows.slice().sort((a, b) => {
                    const diff = Date.parse(a[orderCol]) - Date.parse(b[orderCol]);
                    return opts.ascending ? diff : -diff;
                  });
                  return {
                    async range(from: number, to: number) {
                      return { data: sorted.slice(from, to + 1), error: null };
                    }
                  };
                }
              });
              return {
                ...makeOrder(baseRows),
                gt(gtCol: string, gtVal: string) {
                  const filtered = baseRows.filter((r) => Date.parse(r[gtCol]) > Date.parse(gtVal));
                  return makeOrder(filtered);
                }
              };
            }
          };
        },
        async upsert(rows: any[]) {
          for (const incoming of rows) {
            const arr = store[table];
            const idx = arr.findIndex((r) => r.id === incoming.id);
            if (idx === -1) {
              arr.push(incoming);
            } else if (Date.parse(incoming.updated_at) >= Date.parse(arr[idx].updated_at)) {
              arr[idx] = incoming;
            }
          }
          return { error: null };
        }
      };
    }
  };

  return { client, store, callOrder };
}

describe('Dexie v2 persistence and SyncManager', () => {
  it('seeds defaults, migrates local data to user, and syncs in strict FK order with LWW', async () => {
    const db = new GrunkrDB(`test-db-${createId()}`);
    const cats = await seedDefaultCategoriesIfNeeded('local', db);
    const people = await seedDefaultPeopleIfNeeded('local', db);
    expect(cats.length).toBeGreaterThanOrEqual(8);
    expect(people).toHaveLength(1);

    const accId = createId();
    await saveEntity(db.sharedAccounts, {
      id: accId,
      userId: 'local',
      name: 'FELLES BOLIG',
      description: '',
      sortOrder: 0,
      updatedAt: '2026-12-01T10:00:00.000Z',
      deleted: false,
      dirty: 1
    });

    const expId = createId();
    await saveEntity(db.sharedExpenses, {
      id: expId,
      userId: 'local',
      accountId: accId,
      name: 'Villaforsikring',
      groupLabel: 'Eierandel',
      amount: 541,
      splitType: 'ownership',
      participantIds: [people[0].id],
      splitShares: {},
      note: '',
      sortOrder: 0,
      updatedAt: '2026-12-01T10:00:00.000Z',
      deleted: false,
      dirty: 1
    });

    const itemId = createId();
    await saveEntity(db.budgetItems, {
      id: itemId,
      userId: 'local',
      kind: 'expense',
      name: 'Husleie',
      categoryId: cats[0].id,
      personId: people[0].id,
      amount: 12000,
      recurrence: 'recurring',
      month: '2026-12',
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: '2026-12-01T10:00:00.000Z',
      deleted: false,
      dirty: 1
    });

    const migrated = await migrateLocalDataToUser('user-1', 'local', db);
    expect(migrated).toBe(cats.length + people.length + 3);

    const remoteNewerCatId = createId();
    const { client, store, callOrder } = createMockSupabase({
      categories: [
        {
          id: remoteNewerCatId,
          user_id: 'user-1',
          name: 'Fra sky',
          kind: 'expense',
          color: '#2563EB',
          sort_order: 99,
          updated_at: '2026-12-30T10:00:00.000Z',
          deleted: false
        }
      ]
    });

    const manager = new SyncManager(db, client, true);
    await manager.start('user-1');
    await manager.syncNow();
    manager.stop();

    // Strict FK order: people -> categories -> shared_accounts -> shared_expenses -> budget_items
    expect(callOrder.indexOf('people')).toBeLessThan(callOrder.indexOf('budget_items'));
    expect(callOrder.indexOf('categories')).toBeLessThan(callOrder.indexOf('budget_items'));
    expect(callOrder.indexOf('shared_accounts')).toBeLessThan(callOrder.indexOf('shared_expenses'));

    const data = await loadUserDataset('user-1', db);
    expect(data.categories.some((c) => c.name === 'Fra sky')).toBe(true);
    expect(store.shared_accounts.some((r) => r.id === accId)).toBe(true);
    expect(store.shared_expenses.some((r) => r.id === expId)).toBe(true);
    expect(store.budget_items.some((r) => r.id === itemId && r.person_id === people[0].id)).toBe(true);
    expect(await manager.countPending('user-1')).toBe(0);

    await db.delete();
  });

  it('never creates duplicate default categories or people when called concurrently (StrictMode)', async () => {
    const db = new GrunkrDB(`test-db-concurrent-${createId()}`);
    const [c1, c2, p1, p2] = await Promise.all([
      seedDefaultCategoriesIfNeeded('local', db),
      seedDefaultCategoriesIfNeeded('local', db),
      seedDefaultPeopleIfNeeded('local', db),
      seedDefaultPeopleIfNeeded('local', db)
    ]);
    const all = await loadUserDataset('local', db);
    expect(all.categories).toHaveLength(10);
    expect(c1).toHaveLength(10);
    expect(c2).toHaveLength(10);
    expect(all.people).toHaveLength(1);
    expect(p1).toHaveLength(1);
    expect(p2).toHaveLength(1);
    await db.delete();
  });
});
