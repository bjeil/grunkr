import { describe, expect, it } from 'vitest';
import {
  computeMonthlySummary,
  computeMonthlyTrend,
  filterBudgetItemsForPerson,
  resolveItemsForMonth
} from '../src/lib/budget';
import type { BudgetItem, Category } from '../src/lib/types';

const now = '2026-12-01T00:00:00.000Z';
const cats: Category[] = [
  { id: 'c-inc', userId: 'u', name: 'Lønn', kind: 'income', color: '#0f6e56', sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
  { id: 'c-home', userId: 'u', name: 'Bolig', kind: 'expense', color: '#0f6e56', sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
  { id: 'c-food', userId: 'u', name: 'Mat', kind: 'expense', color: '#c2410c', sortOrder: 1, updatedAt: now, deleted: false, dirty: 0 }
];

const items: BudgetItem[] = [
  {
    id: 'b-salary',
    userId: 'u',
    kind: 'income',
    name: 'Lønn',
    categoryId: 'c-inc',
    personId: 'be',
    amount: 40000,
    recurrence: 'recurring',
    month: '2026-09',
    endMonth: null,
    monthOverrides: {},
    note: '',
    updatedAt: now,
    deleted: false,
    dirty: 0
  },
  {
    id: 'b-rent',
    userId: 'u',
    kind: 'expense',
    name: 'Boliglån',
    categoryId: 'c-home',
    personId: 'be',
    amount: 15000,
    recurrence: 'recurring',
    month: '2026-09',
    endMonth: '2026-11',
    monthOverrides: { '2026-10': { amount: 16500 } },
    note: '',
    updatedAt: now,
    deleted: false,
    dirty: 0
  },
  {
    id: 'b-food',
    userId: 'u',
    kind: 'expense',
    name: 'Dagligvarer',
    categoryId: 'c-food',
    personId: null, // legacy item
    amount: 6000,
    recurrence: 'recurring',
    month: '2026-09',
    endMonth: null,
    monthOverrides: { '2026-11': { skipped: true } },
    note: '',
    updatedAt: now,
    deleted: false,
    dirty: 0
  },
  {
    id: 'b-one',
    userId: 'u',
    kind: 'expense',
    name: 'Bilservice',
    categoryId: 'c-food',
    personId: 'kl',
    amount: 3000,
    recurrence: 'one_time',
    month: '2026-10',
    endMonth: null,
    monthOverrides: {},
    note: '',
    updatedAt: now,
    deleted: false,
    dirty: 0
  }
];

describe('budget resolution, multi-person filtering, and shared contributions', () => {
  it('handles recurring start/end months and one-time items', () => {
    expect(resolveItemsForMonth(items, '2026-08')).toHaveLength(0);
    expect(resolveItemsForMonth(items, '2026-09').map((r) => r.item.id)).toEqual(['b-salary', 'b-rent', 'b-food']);
    expect(resolveItemsForMonth(items, '2026-10').map((r) => r.item.id)).toEqual(['b-salary', 'b-rent', 'b-food', 'b-one']);
    expect(resolveItemsForMonth(items, '2026-12').map((r) => r.item.id)).toEqual(['b-salary', 'b-food']);
  });

  it('applies per-month overrides, skips, and shared account contributions', () => {
    const oct = computeMonthlySummary(items, cats, '2026-10', [
      { accountId: 'sa1', accountName: 'FELLES BOLIG', amount: 2500, color: '#0e7490' }
    ]);
    expect(oct.incomeTotal).toBe(40000);
    expect(oct.personalExpenseTotal).toBe(25500);
    expect(oct.sharedExpenseTotal).toBe(2500);
    expect(oct.fixedExpenseTotal).toBe(25000); // 16500 override + 6000 + 2500 shared
    expect(oct.oneTimeExpenseTotal).toBe(3000);
    expect(oct.expenseTotal).toBe(28000);
    expect(oct.balance).toBe(12000);
    expect(oct.savingsRate).toBeCloseTo(30, 2);
    expect(oct.expensesByCategory.some((c) => c.name === 'Felles: FELLES BOLIG')).toBe(true);

    const nov = computeMonthlySummary(items, cats, '2026-11');
    expect(nov.expenseTotal).toBe(15000); // food skipped
  });

  it('filters items per person while assigning legacy null personId to fallback primary person', () => {
    expect(filterBudgetItemsForPerson(items, 'be', 'be').map((i) => i.id)).toEqual(['b-salary', 'b-rent', 'b-food']);
    expect(filterBudgetItemsForPerson(items, 'kl', 'be').map((i) => i.id)).toEqual(['b-one']);
    expect(filterBudgetItemsForPerson(items, null, 'be')).toHaveLength(4);
  });

  it('computes multi-month trend including shared monthly total', () => {
    const trend = computeMonthlyTrend(items, '2026-12', 4, 1000);
    expect(trend.map((t) => t.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(trend[1].balance).toBe(13500);
    expect(trend[3].expense).toBe(7000);
  });
});
