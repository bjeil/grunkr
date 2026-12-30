import { describe, expect, it } from 'vitest';
import { computeGoalProgress, computeSavingsSummary } from '../src/lib/savings';
import { computeNetWorthSummary } from '../src/lib/netWorth';
import type { NetWorthItem, SavingsGoal } from '../src/lib/types';

const now = '2026-12-01T00:00:00.000Z';

describe('savings and net worth calculations', () => {
  it('computes goal progress, ETA, and summary', () => {
    const goals: SavingsGoal[] = [
      {
        id: 'g1',
        userId: 'u',
        name: 'Buffer',
        targetAmount: 100000,
        currentAmount: 70000,
        monthlyContribution: 5000,
        targetDate: null,
        color: '#0f6e56',
        note: '',
        updatedAt: now,
        deleted: false,
        dirty: 0
      },
      {
        id: 'g2',
        userId: 'u',
        name: 'Ferie',
        targetAmount: 20000,
        currentAmount: 25000,
        monthlyContribution: 0,
        targetDate: null,
        color: '#b45309',
        note: '',
        updatedAt: now,
        deleted: false,
        dirty: 0
      }
    ];

    const p1 = computeGoalProgress(goals[0], '2026-12');
    expect(p1.remaining).toBe(30000);
    expect(p1.percentage).toBe(70);
    expect(p1.monthsToTarget).toBe(6);
    expect(p1.projectedMonth).toBe('2027-06');

    const p2 = computeGoalProgress(goals[1], '2026-12');
    expect(p2.isComplete).toBe(true);
    expect(p2.percentage).toBe(100);

    const summary = computeSavingsSummary(goals);
    expect(summary.totalSaved).toBe(95000);
    expect(summary.totalTarget).toBe(120000);
    expect(summary.completedCount).toBe(1);
  });

  it('computes net worth, debt ratio, and category breakdown', () => {
    const items: NetWorthItem[] = [
      { id: '1', userId: 'u', kind: 'asset', category: 'Bolig', name: 'Leilighet', amount: 4000000, note: '', updatedAt: now, deleted: false, dirty: 0 },
      { id: '2', userId: 'u', kind: 'asset', category: 'Fond', name: 'Indeksfond', amount: 1000000, note: '', updatedAt: now, deleted: false, dirty: 0 },
      { id: '3', userId: 'u', kind: 'liability', category: 'Boliglån', name: 'Lån', amount: 2500000, note: '', updatedAt: now, deleted: false, dirty: 0 }
    ];
    const summary = computeNetWorthSummary(items);
    expect(summary.totalAssets).toBe(5000000);
    expect(summary.totalLiabilities).toBe(2500000);
    expect(summary.netWorth).toBe(2500000);
    expect(summary.debtRatio).toBeCloseTo(50, 2);
    expect(summary.assetsByCategory[0].category).toBe('Bolig');
    expect(summary.assetsByCategory[0].percentage).toBeCloseTo(80, 2);
  });
});
