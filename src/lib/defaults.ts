import type {
  BudgetItem,
  Category,
  Loan,
  NetWorthItem,
  NetWorthSnapshot,
  Person,
  SavingsGoal,
  SharedAccount,
  SharedExpense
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

export function buildDefaultPerson(userId: string, now = new Date().toISOString()): Person {
  return {
    id: createId(),
    userId,
    name: 'Meg',
    ownershipShare: 100,
    color: '#0F6E56',
    includedSharedAccountIds: [],
    sortOrder: 0,
    updatedAt: now,
    deleted: false,
    dirty: 1
  };
}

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
  people: Person[];
  sharedAccounts: SharedAccount[];
  sharedExpenses: SharedExpense[];
  budgetItems: BudgetItem[];
  loans: Loan[];
  savingsGoals: SavingsGoal[];
  netWorthItems: NetWorthItem[];
  netWorthSnapshots: NetWorthSnapshot[];
}

export function buildSampleSharedSetup(userId: string, now = new Date().toISOString()): {
  people: Person[];
  sharedAccounts: SharedAccount[];
  sharedExpenses: SharedExpense[];
} {
  const fellesBoligId = createId();
  const fellesBkId = createId();

  const be: Person = {
    id: createId(),
    userId,
    name: 'BE',
    ownershipShare: 4,
    color: '#0F6E56',
    includedSharedAccountIds: [fellesBoligId, fellesBkId],
    sortOrder: 0,
    updatedAt: now,
    deleted: false,
    dirty: 1
  };
  const kl: Person = {
    id: createId(),
    userId,
    name: 'KL',
    ownershipShare: 2,
    color: '#2563EB',
    includedSharedAccountIds: [fellesBoligId, fellesBkId],
    sortOrder: 1,
    updatedAt: now,
    deleted: false,
    dirty: 1
  };
  const ame: Person = {
    id: createId(),
    userId,
    name: 'AME',
    ownershipShare: 3,
    color: '#B45309',
    includedSharedAccountIds: [fellesBoligId],
    sortOrder: 2,
    updatedAt: now,
    deleted: false,
    dirty: 1
  };

  const sharedAccounts: SharedAccount[] = [
    {
      id: fellesBoligId,
      userId,
      name: 'FELLES BOLIG',
      description: 'Felles boligutgifter for BE, KL og AME',
      sortOrder: 0,
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    {
      id: fellesBkId,
      userId,
      name: 'FELLES BK',
      description: 'Felles husholdning og lån for BE og KL',
      sortOrder: 1,
      updatedAt: now,
      deleted: false,
      dirty: 1
    }
  ];

  let order = 0;
  const exp = (
    accountId: string,
    groupLabel: string,
    name: string,
    amount: number,
    splitType: SharedExpense['splitType'],
    participantIds: string[] = [],
    splitShares: Record<string, number> = {},
    note = ''
  ): SharedExpense => ({
    id: createId(),
    userId,
    accountId,
    groupLabel,
    name,
    amount,
    splitType,
    participantIds,
    splitShares,
    note,
    sortOrder: order++,
    updatedAt: now,
    deleted: false,
    dirty: 1
  });

  const sharedExpenses: SharedExpense[] = [
    // FELLES BOLIG (total 7 180 -> BE 2 569, KL 1 782, AME 2 830)
    exp(fellesBoligId, 'Deles på eierandel', 'Felles buffer', 3000, 'ownership', [be.id, kl.id, ame.id]),
    exp(fellesBoligId, 'Deles på eierandel', 'Villaforsikring', 541, 'ownership', [be.id, kl.id, ame.id]),
    exp(fellesBoligId, 'Deles på eierandel', 'Strøm hagestue', 100, 'absolute', [], { [ame.id]: 100 }),
    exp(fellesBoligId, '60/40-deling', 'Kommunale avgifter', 2200, 'percentage', [], {
      [be.id]: 30,
      [kl.id]: 30,
      [ame.id]: 40
    }),
    exp(fellesBoligId, 'Likedeling', 'TV/Internett', 1339, 'percentage', [], {
      [be.id]: 25,
      [kl.id]: 25,
      [ame.id]: 50
    }),

    // FELLES BK (total 55 302 -> BE 31 063, KL 24 239, AME 0)
    exp(fellesBkId, 'Lån & skattefordel', 'Boliglån', 21779, 'absolute', [], {
      [be.id]: 14705.5,
      [kl.id]: 7073.5
    }, 'Fast trekk / eierfordelt'),
    exp(fellesBkId, 'Lån & skattefordel', 'Avregning skattefordel', 0, 'absolute', [], {
      [be.id]: -436,
      [kl.id]: 436
    }, 'Justering mellom BE og KL'),

    exp(fellesBkId, 'Kun BE', 'Bil, Twizy', 0, 'even', [be.id]),
    exp(fellesBkId, 'Kun BE', 'Bilforsikring, Twizy', 408, 'even', [be.id]),
    exp(fellesBkId, 'Kun BE', 'Mobil C', 149, 'even', [be.id]),

    exp(fellesBkId, 'Kun KL', 'Personforsikring', 320, 'even', [kl.id]),
    exp(fellesBkId, 'Kun KL', 'Barneforsikring Jonas', 173, 'even', [kl.id]),

    exp(fellesBkId, 'Likedeling', 'Strøm', 3000, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Bil, familie', 6600, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Bilforsikring, familie', 1010, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Bom', 1000, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Streaming + CL', 488, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Barnehage/SFO', 1100, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Mat', 13000, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Barneforsikring Casper', 162, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Innboforsikring', 113, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Ukelønn C', 500, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Ukelønn J', 1000, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Buffer', 3500, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Konfirmasjon J&C', 600, 'even', [be.id, kl.id]),
    exp(fellesBkId, 'Likedeling', 'Date (Omakase, etc)', 400, 'even', [be.id, kl.id])
  ];

  return { people: [be, kl, ame], sharedAccounts, sharedExpenses };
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

  const { people, sharedAccounts, sharedExpenses } = buildSampleSharedSetup(userId, now);
  const [be, kl, ame] = people;
  const baseStart = shiftMonth(month, -3);

  const budgetItems: BudgetItem[] = [
    // BE
    {
      id: createId(),
      userId,
      kind: 'income',
      name: 'Fastlønn BE (netto)',
      categoryId: findCat('income', 'Lønn'),
      personId: be.id,
      amount: 49500,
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
      kind: 'expense',
      name: 'Eget abonnement / trening',
      categoryId: findCat('expense', 'Abonnementer'),
      personId: be.id,
      amount: 549,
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
      name: 'Egen lunsj / kaffe',
      categoryId: findCat('expense', 'Fritid & reise'),
      personId: be.id,
      amount: 1400,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    // KL
    {
      id: createId(),
      userId,
      kind: 'income',
      name: 'Fastlønn KL (netto)',
      categoryId: findCat('income', 'Lønn'),
      personId: kl.id,
      amount: 41000,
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
      personId: kl.id,
      amount: 3532,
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
      name: 'Mobil & abonnement KL',
      categoryId: findCat('expense', 'Abonnementer'),
      personId: kl.id,
      amount: 399,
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
      name: 'Klær & fritid KL',
      categoryId: findCat('expense', 'Helse & klær'),
      personId: kl.id,
      amount: 1200,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: now,
      deleted: false,
      dirty: 1
    },
    // AME
    {
      id: createId(),
      userId,
      kind: 'income',
      name: 'Pensjon / inntekt AME',
      categoryId: findCat('income', 'Lønn'),
      personId: ame.id,
      amount: 24500,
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
      name: 'Egen strøm / mobil AME',
      categoryId: findCat('expense', 'Abonnementer'),
      personId: ame.id,
      amount: 649,
      recurrence: 'recurring',
      month: baseStart,
      endMonth: null,
      monthOverrides: {},
      note: '',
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
      principal: 3450000,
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
      name: 'Konfirmasjon J&C',
      targetAmount: 45000,
      currentAmount: 18000,
      monthlyContribution: 600,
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
      amount: 5400000,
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
      amount: 145000,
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
      amount: 3450000,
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

  const totalAssets = 5930000;
  const totalLiabilities = 3695000;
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

  return {
    people,
    sharedAccounts,
    sharedExpenses,
    budgetItems,
    loans,
    savingsGoals,
    netWorthItems,
    netWorthSnapshots
  };
}
