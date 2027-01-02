import { describe, expect, it } from 'vitest';
import {
  GrunkrDB,
  createDraftFromVersion,
  ensureInitialProductionVersion,
  loadPlanVersions,
  migrateLocalPlanVersionsToUser,
  publishDraftToProduction,
  savePlanVersion
} from '../src/lib/db';
import { SyncManager, type SyncClient } from '../src/lib/sync';
import { createId } from '../src/lib/ids';
import { applySampleToSnapshot } from '../src/lib/db';

function createMockSupabase(initial: Record<string, any[]> = {}) {
  const store: Record<string, any[]> = {
    plan_versions: [],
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

describe('Dexie v3 plan_versions & SyncManager', () => {
  it('never creates duplicate initial production versions when called concurrently (StrictMode)', async () => {
    const db = new GrunkrDB(`test-v3-concurrent-${createId()}`);
    const [r1, r2] = await Promise.all([
      ensureInitialProductionVersion('local', db),
      ensureInitialProductionVersion('local', db)
    ]);
    const all = await loadPlanVersions('local', db);
    expect(all).toHaveLength(1);
    expect(r1).toHaveLength(1);
    expect(r2).toHaveLength(1);
    expect(all[0].status).toBe('production');
    expect(all[0].versionNumber).toBe(1);
    await db.delete();
  });

  it('creates drafts, publishes draft atomically, and archives previous production', async () => {
    const db = new GrunkrDB(`test-v3-publish-${createId()}`);
    const [v1] = await ensureInitialProductionVersion('local', db);
    const enriched = await savePlanVersion(
      { ...v1, snapshot: applySampleToSnapshot(v1.snapshot, 'local', '2027-01') },
      db
    );

    const draft = await createDraftFromVersion('local', enriched, 'Utkast 2027', 'Testendringer', db);
    expect(draft.status).toBe('draft');
    expect(draft.versionNumber).toBe(2);
    expect(draft.parentVersionId).toBe(v1.id);

    const published = await publishDraftToProduction('local', draft.id, { name: 'Budsjett 2027' }, db);
    expect(published?.status).toBe('production');
    expect(published?.name).toBe('Budsjett 2027');

    const all = await loadPlanVersions('local', db);
    expect(all).toHaveLength(2);
    expect(all[0].id).toBe(draft.id);
    expect(all[0].status).toBe('production');
    expect(all[1].id).toBe(v1.id);
    expect(all[1].status).toBe('archived');
    expect(all[1].archivedAt).toBeTruthy();

    await db.delete();
  });

  it('migrates local versions to cloud user and syncs plan_versions with LWW', async () => {
    const db = new GrunkrDB(`test-v3-sync-${createId()}`);
    const [v1] = await ensureInitialProductionVersion('local', db);
    await savePlanVersion(
      {
        ...v1,
        snapshot: applySampleToSnapshot(v1.snapshot, 'local', '2027-01'),
        updatedAt: '2027-01-01T10:00:00.000Z'
      },
      db
    );

    const migrated = await migrateLocalPlanVersionsToUser('user-1', 'local', db);
    expect(migrated).toBe(1);

    const remoteId = createId();
    const { client, store, callOrder } = createMockSupabase({
      plan_versions: [
        {
          id: remoteId,
          user_id: 'user-1',
          version_number: 2,
          name: 'Fra sky',
          description: 'Opprettet på annen enhet',
          status: 'draft',
          snapshot: {
            people: [],
            sharedAccounts: [],
            sharedExpenses: [],
            categories: [],
            budgetItems: []
          },
          parent_version_id: null,
          published_at: null,
          archived_at: null,
          created_at: '2027-01-02T09:00:00.000Z',
          updated_at: '2027-01-02T10:00:00.000Z',
          deleted: false
        }
      ]
    });

    const manager = new SyncManager(db, client, true);
    await manager.start('user-1');
    manager.stop();

    expect(callOrder[0]).toBe('plan_versions');
    const localVersions = await loadPlanVersions('user-1', db);
    expect(localVersions.some((v) => v.name === 'Fra sky' && v.status === 'draft')).toBe(true);
    expect(store.plan_versions.some((r) => r.id === v1.id)).toBe(true);
    expect(await manager.countPending('user-1')).toBe(0);

    await db.delete();
  });
});
