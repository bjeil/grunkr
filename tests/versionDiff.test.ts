import { describe, expect, it } from 'vitest';
import { buildDefaultCategories, buildSampleSnapshot } from '../src/lib/defaults';
import { cloneSnapshot, computePlanDiff, nextVersionNumber, resolveProductionVersion } from '../src/lib/versionDiff';
import { createId } from '../src/lib/ids';
import type { PlanVersion } from '../src/lib/types';

describe('Version control diff engine', () => {
  it('preserves all entity IDs when cloning and produces zero diff for identical snapshots', () => {
    const cats = buildDefaultCategories('local');
    const base = buildSampleSnapshot('local', cats, '2027-01');
    const cloned = cloneSnapshot(base);

    expect(cloned.people.map((p) => p.id)).toEqual(base.people.map((p) => p.id));
    expect(cloned.sharedExpenses.map((e) => e.id)).toEqual(base.sharedExpenses.map((e) => e.id));
    expect(cloned.budgetItems.map((i) => i.id)).toEqual(base.budgetItems.map((i) => i.id));

    const diff = computePlanDiff(base, cloned, '2027-01');
    expect(diff.hasChanges).toBe(false);
    expect(diff.totalChangesCount).toBe(0);
    expect(diff.grandSharedDelta).toBe(0);
  });

  it('detects added, removed, and modified shared expenses with exact per-person deltas', () => {
    const cats = buildDefaultCategories('local');
    const base = buildSampleSnapshot('local', cats, '2027-01');
    const target = cloneSnapshot(base);

    const be = target.people.find((p) => p.name === 'BE')!;
    const kl = target.people.find((p) => p.name === 'KL')!;

    // Modify Strøm from 3 000 -> 4 000 (50/50 BE & KL => +500 each)
    const strom = target.sharedExpenses.find((e) => e.name === 'Strøm')!;
    strom.amount = 4000;

    // Remove Streaming + CL (488, 50/50 BE & KL => -244 each)
    target.sharedExpenses = target.sharedExpenses.filter((e) => e.name !== 'Streaming + CL');

    // Add new shared expense for BE & KL (600, 50/50 => +300 each)
    target.sharedExpenses.push({
      id: createId(),
      userId: 'local',
      accountId: strom.accountId,
      name: 'Ny fiber',
      groupLabel: 'Likedeling',
      amount: 600,
      splitType: 'even',
      participantIds: [be.id, kl.id],
      splitShares: {},
      note: '',
      sortOrder: 99,
      updatedAt: '2027-01-02T12:00:00.000Z',
      deleted: false,
      dirty: 1
    });

    const diff = computePlanDiff(base, target, '2027-01');
    expect(diff.hasChanges).toBe(true);
    expect(diff.sharedExpenseChanges).toHaveLength(3);

    const stromDiff = diff.sharedExpenseChanges.find((c) => c.name === 'Strøm')!;
    expect(stromDiff.kind).toBe('modified');
    expect(stromDiff.amountDelta).toBe(1000);
    expect(stromDiff.perPersonDeltas[be.id]).toBe(500);
    expect(stromDiff.perPersonDeltas[kl.id]).toBe(500);

    const streamingDiff = diff.sharedExpenseChanges.find((c) => c.name === 'Streaming + CL')!;
    expect(streamingDiff.kind).toBe('removed');
    expect(streamingDiff.amountDelta).toBe(-488);

    const fiberDiff = diff.sharedExpenseChanges.find((c) => c.name === 'Ny fiber')!;
    expect(fiberDiff.kind).toBe('added');
    expect(fiberDiff.amountDelta).toBe(600);

    // Grand delta = +1000 - 488 + 600 = +1112
    expect(diff.grandSharedDelta).toBe(1112);

    const beSummary = diff.summaryByPerson.find((s) => s.personId === be.id)!;
    expect(beSummary.sharedDelta).toBe(556);
    expect(beSummary.balanceDelta).toBe(-556);
  });

  it('detects ownership share changes and personal budget item changes', () => {
    const cats = buildDefaultCategories('local');
    const base = buildSampleSnapshot('local', cats, '2027-01');
    const target = cloneSnapshot(base);

    const be = target.people.find((p) => p.name === 'BE')!;
    be.ownershipShare = 5;

    const salary = target.budgetItems.find((i) => i.kind === 'income' && i.personId === be.id);
    if (salary) {
      salary.amount += 2500;
    } else {
      target.budgetItems.push({
        id: createId(),
        userId: 'local',
        kind: 'income',
        name: 'Lønnsøkning BE',
        categoryId: cats.find((c) => c.kind === 'income')?.id ?? null,
        personId: be.id,
        amount: 2500,
        recurrence: 'recurring',
        month: '2027-01',
        endMonth: null,
        monthOverrides: {},
        note: '',
        updatedAt: '2027-01-02T12:00:00.000Z',
        deleted: false,
        dirty: 1
      });
    }

    const diff = computePlanDiff(base, target, '2027-01');
    expect(diff.peopleChanges.some((c) => c.id === be.id && c.kind === 'modified')).toBe(true);
    expect(diff.budgetItemChanges.length).toBe(1);
    const beSummary = diff.summaryByPerson.find((s) => s.personId === be.id)!;
    expect(beSummary.incomeDelta).toBe(2500);
  });

  it('resolves latest published production version and computes next version number', () => {
    const empty = buildSampleSnapshot('local', buildDefaultCategories('local'), '2027-01');
    const mk = (num: number, status: PlanVersion['status'], publishedAt: string | null): PlanVersion => ({
      id: `v${num}`,
      userId: 'local',
      versionNumber: num,
      name: `v${num}`,
      description: '',
      status,
      snapshot: empty,
      parentVersionId: null,
      publishedAt,
      archivedAt: null,
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
      deleted: false,
      dirty: 0
    });

    const versions = [
      mk(1, 'archived', '2027-01-01T10:00:00.000Z'),
      mk(2, 'production', '2027-01-02T10:00:00.000Z'),
      mk(3, 'draft', null)
    ];

    expect(resolveProductionVersion(versions)?.id).toBe('v2');
    expect(nextVersionNumber(versions)).toBe(4);
  });
});
