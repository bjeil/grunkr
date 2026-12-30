import type {
  BudgetItem,
  Category,
  Loan,
  NetWorthItem,
  NetWorthSnapshot,
  SavingsGoal
} from './types';
import { createId } from './ids';
import { currentMonth, shiftMonth } from './format';

export const CATEGORY_COLOR_PALETTE = [
  '#0F6E56',
  '#2563EB',
  '#C2410C',
  '#B45309',
  '#BE123C',
  '#0E7490',
  '#4F46E5',
  '#4D7C0F',
  '#64748B',
  '#A16207'
];

export const ASSET_CATEGORIES = ['Bolig', 'Bank & sparing', 'Fond & aksjer', 'Pensjon', 'Kjøretøy', 'Annet'];
export const LIABILITY_CATEGORIES = ['Boliglån', 'Studielån', 'Billån', 'Forbrukslån', 'Kredittkort', 'Annet'];

export function buildDefaultCategories(userId: string, now = new Date().toISOString()): Category[] {
  const expenseDefs: Array<{ name: string; color: string }> = [
    { name: 'Bolig', color: '#0F6E56' },
    { name: 'Mat & dagligvarer', color: '#C2410C' },
    { name: 'Transport', color: '#2563EB' },
    { name: 'Abonnementer', color: '#4F46E5' },
    { name: 'Strøm & forsikring', color: '#B45309' },
    { name: 'Fritid & reise', color: '#0E7490' },
    { name: 'Helse & klær', color: '#BE123C' },
    { name: 'Annet', color: '#64748B' }
  ];

  const incomeDefs: Array<{ name: string; color: string }> = [
    { name: 'Lønn', color: '#0F6E56' },
    { name: 'Annen inntekt', color: '#0E7490' }
  ];

  const cats: Category[] = [];
  incomeDefs.forEach((def, idx) => {
    cats.push({
      id: createId(),
      userId,
      name: def.name,
      kind: 'income',
      color: def.color,
      sortOrder: idx,
      updatedAt: now,
      deleted: false,
      dirty: 1
    });
  });

  expenseDefs.forEach((def, idx) => {
    cats.push({
      id: createId(),
      userId,
      name: def.name,
      kind: 'expense',
      color: def.color,
      sortOrder: idx,
      updatedAt: now,
      deleted: false,
      dirty: 1
    });
  });

  return cats;
}

export interface SampleDataset {
  budgetItems: BudgetItem[];
  loans: Loan[];
  savingsGoals: SavingsGoal[];
  netWorthItems: NetWorthItem[];
  netWorthSnapshots: NetWorthSnapshot[];
}

export function buildSampleData(
  userId: string,
  categories: Category[],
  month: string = currentMonth(),
  now = new Date().toISOString()
): SampleDataset {
  const findCat = (kind: 'income' | 'expense', name: string): string | null =>
    categories.find((c) => !c.deleted && c.kind === kind && c.name.toLowerCase() === name.toLowerCase())?.id ??
    categories.find((c) => !c.deleted && c.kind === kind)?.id ??
    null;

  const baseStart = shiftMonth(month, -3);

  const budgetItems: BudgetItem[] = [
    {
      id: createId(),
      userId,
      kind: 'income',
      name: 'Fastlønn (netto)',
      categoryId: findCat('income', 'Lønn'),
      amount: 42500,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: 'Etter skatt',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'income',
      name: 'Barnetrygd',
      categoryId: findCat('income', 'Annen inntekt'),
      amount: 1968,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Boliglån',
      categoryId: findCat('expense', 'Bolig'),
      amount: 16850,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: 'Annuitetslån',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Felleskostnader / kommunale avg.',
      categoryId: findCat('expense', 'Bolig'),
      amount: 3450,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Dagligvarer',
      categoryId: findCat('expense', 'Mat & dagligvarer'),
      amount: 6500,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {
        [shiftMonth(month, -1)]: { amount: 6950 }
      },
      note: 'Rema / Kiwi / Meny',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Kollektiv & lading',
      categoryId: findCat('expense', 'Transport'),
      amount: 1650,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Strøm & nettleie',
      categoryId: findCat('expense', 'Strøm & forsikring'),
      amount: 1850,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {
        [shiftMonth(month, -2)]: { amount: 1420 },
        [shiftMonth(month, -1)]: { amount: 2140 }
      },
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Forsikringer',
      categoryId: findCat('expense', 'Strøm & forsikring'),
      amount: 1490,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: 'Innbo, bil, reise',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Internett & mobil',
      categoryId: findCat('expense', 'Abonnementer'),
      amount: 1148,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Strømming & trening',
      categoryId: findCat('expense', 'Abonnementer'),
      amount: 849,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'expense',
      name: 'Service på bil',
      categoryId: findCat('expense', 'Transport'),
      amount: 3200,
      recurrence: 'one_time',
      month,
      endMonth: null,
      monthOverrides: {},
      note: 'Engangsutgift',
      updatedAt: now,
      deleted: false,
      dirty: 1
    }
  ];

  const loans: Loan[] = [
    {
      id: createId(),
      userId,
      name: 'Boliglån',
      loanType: 'annuity',
      principal: 2850000,
      annualRate: 5.35,
      termYears: 25,
      paymentsPerYear: 12,
      termFee: 50,
      startMonth: month,
      extraPayment: 0,
      lumpSumAmount: 0,
      lumpSumTerm: 12,
      rateDelta: 0,
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      name: 'Studielån',
      loanType: 'serial',
      principal: 245000,
      annualRate: 4.85,
      termYears: 12,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: month,
      extraPayment: 0,
      lumpSumAmount: 0,
      lumpSumTerm: 6,
      rateDelta: 0,
      updatedAt: now,
      deleted: false,
      dirty: 1
    }
  ];

  const nextYear = Number(month.slice(0, 4)) + 1;
  const savingsGoals: SavingsGoal[] = [
    {
      id: createId(),
      userId,
      name: 'Bufferkonto',
      targetAmount: 100000,
      currentAmount: 68500,
      monthlyContribution: 3500,
      targetDate: `${nextYear}-10-01`,
      color: '#0F6E56',
      note: '3 måneder med faste utgifter',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      name: 'Sommerferie',
      targetAmount: 35000,
      currentAmount: 18500,
      monthlyContribution: 2500,
      targetDate: `${nextYear}-06-15`,
      color: '#B45309',
      note: 'Fly og overnatting',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      name: 'Nye sykler / utstyr',
      targetAmount: 18000,
      currentAmount: 4200,
      monthlyContribution: 1200,
      targetDate: null,
      color: '#2563EB',
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    }
  ];

  const netWorthItems: NetWorthItem[] = [
    {
      id: createId(),
      userId,
      kind: 'asset',
      category: 'Bolig',
      name: 'Primærbolig (estimat)',
      amount: 4650000,
      note: 'Estimert markedsverdi',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'asset',
      category: 'Bank & sparing',
      name: 'Buffer- og brukskonto',
      amount: 112000,
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'asset',
      category: 'Fond & aksjer',
      name: 'Globalt indeksfond (ASK)',
      amount: 385000,
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'liability',
      category: 'Boliglån',
      name: 'Boliglån',
      amount: 2850000,
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: createId(),
      userId,
      kind: 'liability',
      category: 'Studielån',
      name: 'Lånekassen',
      amount: 245000,
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    }
  ];

  const totalAssets = 5147000;
  const totalLiabilities = 3095000;
  const netWorthSnapshots: NetWorthSnapshot[] = [5, 4, 3, 2, 1, 0].map((offset, idx) => {
    const snapMonth = shiftMonth(month, -offset);
    const assets = totalAssets - (5 - idx) * 24000;
    const liabilities = totalLiabilities + (5 - idx) * 11000;
    return {
      id: createId(),
      userId,
      month: snapMonth,
      totalAssets: assets,
      totalLiabilities: liabilities,
      netWorth: assets - liabilities,
      updatedAt: now,
      deleted: false,
      dirty: 1
    };
  });

  return { budgetItems, loans, savingsGoals, netWorthItems, netWorthSnapshots };
}
