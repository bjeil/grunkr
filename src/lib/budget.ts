import type { BudgetItem, Category } from './types';
import { monthRange } from './format';

export interface ResolvedBudgetItem {
  item: BudgetItem;
  effectiveAmount: number;
  isOverridden: boolean;
  isSkipped: boolean;
}

export function isItemActiveInMonth(item: BudgetItem, month: string): boolean {
  if (item.deleted) return false;
  if (item.recurrence === 'one_time') {
    return item.month === month;
  }
  if (item.month > month) return false;
  if (item.endMonth && item.endMonth < month) return false;
  return true;
}

export function resolveItemsForMonth(
  items: BudgetItem[],
  month: string,
  options?: { includeSkipped?: boolean }
): ResolvedBudgetItem[] {
  const result: ResolvedBudgetItem[] = [];
  for (const item of items) {
    if (!isItemActiveInMonth(item, month)) continue;
    const override = item.recurrence === 'recurring' ? item.monthOverrides?.[month] : undefined;
    const isSkipped = Boolean(override?.skipped);
    if (isSkipped && !options?.includeSkipped) continue;
    const isOverridden = !isSkipped && typeof override?.amount === 'number';
    const effectiveAmount = isSkipped
      ? 0
      : typeof override?.amount === 'number'
        ? override.amount
        : item.amount;

    result.push({
      item,
      effectiveAmount,
      isOverridden,
      isSkipped
    });
  }
  return result;
}

export interface CategoryTotal {
  categoryId: string | null;
  name: string;
  color: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface MonthlySummary {
  month: string;
  incomeTotal: number;
  expenseTotal: number;
  balance: number;
  savingsRate: number;
  fixedExpenseTotal: number;
  oneTimeExpenseTotal: number;
  fixedIncomeTotal: number;
  oneTimeIncomeTotal: number;
  expensesByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
}

function buildCategoryTotals(
  entries: ResolvedBudgetItem[],
  categories: Category[],
  total: number
): CategoryTotal[] {
  const map = new Map<string, { categoryId: string | null; name: string; color: string; amount: number; count: number }>();
  const catById = new Map(categories.filter((c) => !c.deleted).map((c) => [c.id, c]));

  for (const entry of entries) {
    if (entry.isSkipped) continue;
    const cat = entry.item.categoryId ? catById.get(entry.item.categoryId) : undefined;
    const key = cat ? cat.id : '__uncategorized__';
    const existing = map.get(key);
    if (existing) {
      existing.amount += entry.effectiveAmount;
      existing.count += 1;
    } else {
      map.set(key, {
        categoryId: cat ? cat.id : null,
        name: cat ? cat.name : 'Ukategorisert',
        color: cat ? cat.color : '#64748B',
        amount: entry.effectiveAmount,
        count: 1
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.amount - a.amount)
    .map((row) => ({
      ...row,
      percentage: total > 0 ? (row.amount / total) * 100 : 0
    }));
}

export function computeMonthlySummary(
  items: BudgetItem[],
  categories: Category[],
  month: string
): MonthlySummary {
  const resolved = resolveItemsForMonth(items, month, { includeSkipped: false });
  const incomes = resolved.filter((r) => r.item.kind === 'income');
  const expenses = resolved.filter((r) => r.item.kind === 'expense');

  const incomeTotal = incomes.reduce((sum, r) => sum + r.effectiveAmount, 0);
  const expenseTotal = expenses.reduce((sum, r) => sum + r.effectiveAmount, 0);
  const balance = incomeTotal - expenseTotal;
  const savingsRate = incomeTotal > 0 ? (balance / incomeTotal) * 100 : 0;

  const fixedExpenseTotal = expenses
    .filter((r) => r.item.recurrence === 'recurring')
    .reduce((sum, r) => sum + r.effectiveAmount, 0);
  const oneTimeExpenseTotal = expenseTotal - fixedExpenseTotal;

  const fixedIncomeTotal = incomes
    .filter((r) => r.item.recurrence === 'recurring')
    .reduce((sum, r) => sum + r.effectiveAmount, 0);
  const oneTimeIncomeTotal = incomeTotal - fixedIncomeTotal;

  return {
    month,
    incomeTotal,
    expenseTotal,
    balance,
    savingsRate,
    fixedExpenseTotal,
    oneTimeExpenseTotal,
    fixedIncomeTotal,
    oneTimeIncomeTotal,
    expensesByCategory: buildCategoryTotals(expenses, categories, expenseTotal),
    incomeByCategory: buildCategoryTotals(incomes, categories, incomeTotal)
  };
}

export interface TrendPoint {
  month: string;
  income: number;
  expense: number;
  balance: number;
}

export function computeMonthlyTrend(
  items: BudgetItem[],
  endMonth: string,
  months = 6
): TrendPoint[] {
  return monthRange(endMonth, months).map((m) => {
    const resolved = resolveItemsForMonth(items, m, { includeSkipped: false });
    const income = resolved
      .filter((r) => r.item.kind === 'income')
      .reduce((sum, r) => sum + r.effectiveAmount, 0);
    const expense = resolved
      .filter((r) => r.item.kind === 'expense')
      .reduce((sum, r) => sum + r.effectiveAmount, 0);
    return { month: m, income, expense, balance: income - expense };
  });
}
