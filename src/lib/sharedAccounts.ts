import type { Person, SharedAccount, SharedExpense } from './types';

export interface ResolvedExpenseSplit {
  expense: SharedExpense;
  total: number;
  perPerson: Record<string, number>;
  percentages: Record<string, number>;
  /** Sum of raw percentage inputs when splitType === 'percentage' (for warning if !== 100). */
  percentageSum: number | null;
}

export interface ExpenseGroupSummary {
  label: string;
  expenses: ResolvedExpenseSplit[];
  /** Present when expenses in this group share the same percentage/ownership/even split. */
  headerPercentages: Record<string, number> | null;
  total: number;
  perPerson: Record<string, number>;
}

export interface SharedAccountSummary {
  account: SharedAccount;
  groups: ExpenseGroupSummary[];
  total: number;
  perPerson: Record<string, number>;
}

export interface PersonAccountShare {
  account: SharedAccount;
  total: number;
  items: Array<{ expense: SharedExpense; share: number }>;
}

export interface AllSharedAccountsSummary {
  accounts: SharedAccountSummary[];
  grandTotal: number;
  grandPerPerson: Record<string, number>;
  personAccountBreakdown: (personId: string) => PersonAccountShare[];
}

function activePeople(people: Person[]): Person[] {
  return people.filter((p) => !p.deleted);
}

/**
 * Normaliserer eierandeler (vekter f.eks. 4 / 2 / 3) til prosenter som summerer til 100%.
 */
export function computeOwnershipPercentages(
  people: Person[],
  participantIds?: string[]
): Record<string, number> {
  const active = activePeople(people);
  const result: Record<string, number> = {};
  for (const p of active) result[p.id] = 0;

  const participating =
    participantIds && participantIds.length > 0
      ? active.filter((p) => participantIds.includes(p.id))
      : active;

  if (participating.length === 0) return result;

  const totalWeight = participating.reduce((sum, p) => sum + Math.max(0, p.ownershipShare), 0);
  if (totalWeight <= 0) {
    const even = 100 / participating.length;
    for (const p of participating) result[p.id] = even;
    return result;
  }

  for (const p of participating) {
    result[p.id] = (Math.max(0, p.ownershipShare) / totalWeight) * 100;
  }
  return result;
}

export function computeExpenseSplit(
  expense: SharedExpense,
  people: Person[]
): {
  total: number;
  perPerson: Record<string, number>;
  percentages: Record<string, number>;
  percentageSum: number | null;
} {
  const active = activePeople(people);
  const perPerson: Record<string, number> = {};
  const percentages: Record<string, number> = {};
  for (const p of active) {
    perPerson[p.id] = 0;
    percentages[p.id] = 0;
  }

  if (active.length === 0) {
    return { total: expense.amount, perPerson, percentages, percentageSum: null };
  }

  if (expense.splitType === 'absolute') {
    let sum = 0;
    for (const p of active) {
      const val = Number(expense.splitShares?.[p.id] ?? 0);
      const safe = Number.isFinite(val) ? val : 0;
      perPerson[p.id] = safe;
      sum += safe;
    }
    if (Math.abs(sum) > 0.0001) {
      for (const p of active) {
        percentages[p.id] = (perPerson[p.id] / sum) * 100;
      }
    }
    return { total: sum, perPerson, percentages, percentageSum: null };
  }

  if (expense.splitType === 'even') {
    const participating =
      expense.participantIds.length > 0
        ? active.filter((p) => expense.participantIds.includes(p.id))
        : active;
    if (participating.length === 0) {
      return { total: expense.amount, perPerson, percentages, percentageSum: null };
    }
    const share = expense.amount / participating.length;
    const pct = 100 / participating.length;
    for (const p of participating) {
      perPerson[p.id] = share;
      percentages[p.id] = pct;
    }
    return { total: expense.amount, perPerson, percentages, percentageSum: null };
  }

  if (expense.splitType === 'ownership') {
    const ownershipPct = computeOwnershipPercentages(active, expense.participantIds);
    for (const p of active) {
      const pct = ownershipPct[p.id] ?? 0;
      percentages[p.id] = pct;
      perPerson[p.id] = expense.amount * (pct / 100);
    }
    return { total: expense.amount, perPerson, percentages, percentageSum: null };
  }

  // 'percentage'
  const rawWeights: Array<{ id: string; weight: number }> = active.map((p) => {
    const w = Number(expense.splitShares?.[p.id] ?? 0);
    return { id: p.id, weight: Number.isFinite(w) && w > 0 ? w : 0 };
  });
  const weightSum = rawWeights.reduce((sum, r) => sum + r.weight, 0);
  if (weightSum > 0) {
    for (const r of rawWeights) {
      const pct = (r.weight / weightSum) * 100;
      percentages[r.id] = pct;
      perPerson[r.id] = expense.amount * (pct / 100);
    }
  }
  return { total: expense.amount, perPerson, percentages, percentageSum: weightSum };
}

function samePercentages(
  a: Record<string, number>,
  b: Record<string, number>,
  people: Person[]
): boolean {
  return people.every((p) => Math.abs((a[p.id] ?? 0) - (b[p.id] ?? 0)) < 0.05);
}

export function computeSharedAccountSummary(
  account: SharedAccount,
  allExpenses: SharedExpense[],
  people: Person[]
): SharedAccountSummary {
  const active = activePeople(people);
  const expenses = allExpenses
    .filter((e) => !e.deleted && e.accountId === account.id)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb'));

  const groupMap = new Map<string, ResolvedExpenseSplit[]>();
  for (const exp of expenses) {
    const key = exp.groupLabel.trim();
    const split = computeExpenseSplit(exp, active);
    const resolved: ResolvedExpenseSplit = {
      expense: exp,
      ...split
    };
    const arr = groupMap.get(key);
    if (arr) arr.push(resolved);
    else groupMap.set(key, [resolved]);
  }

  const accountPerPerson: Record<string, number> = {};
  for (const p of active) accountPerPerson[p.id] = 0;
  let accountTotal = 0;

  const groups: ExpenseGroupSummary[] = [];
  for (const [label, rows] of groupMap.entries()) {
    const groupPerPerson: Record<string, number> = {};
    for (const p of active) groupPerPerson[p.id] = 0;
    let groupTotal = 0;

    for (const r of rows) {
      groupTotal += r.total;
      accountTotal += r.total;
      for (const p of active) {
        const val = r.perPerson[p.id] ?? 0;
        groupPerPerson[p.id] += val;
        accountPerPerson[p.id] += val;
      }
    }

    const nonAbsolute = rows.filter((r) => r.expense.splitType !== 'absolute');
    let headerPercentages: Record<string, number> | null = null;
    if (
      nonAbsolute.length > 0 &&
      nonAbsolute.length === rows.length &&
      nonAbsolute.every((r) => samePercentages(r.percentages, nonAbsolute[0].percentages, active))
    ) {
      headerPercentages = { ...nonAbsolute[0].percentages };
    }

    groups.push({
      label,
      expenses: rows,
      headerPercentages,
      total: groupTotal,
      perPerson: groupPerPerson
    });
  }

  return {
    account,
    groups,
    total: accountTotal,
    perPerson: accountPerPerson
  };
}

export function computeAllSharedAccountsSummary(
  accounts: SharedAccount[],
  expenses: SharedExpense[],
  people: Person[]
): AllSharedAccountsSummary {
  const active = activePeople(people);
  const activeAccounts = accounts
    .filter((a) => !a.deleted)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'nb'));

  const summaries = activeAccounts.map((acc) => computeSharedAccountSummary(acc, expenses, active));
  const grandPerPerson: Record<string, number> = {};
  for (const p of active) grandPerPerson[p.id] = 0;
  let grandTotal = 0;

  for (const s of summaries) {
    grandTotal += s.total;
    for (const p of active) {
      grandPerPerson[p.id] += s.perPerson[p.id] ?? 0;
    }
  }

  const personAccountBreakdown = (personId: string): PersonAccountShare[] =>
    summaries.map((s) => {
      const items: Array<{ expense: SharedExpense; share: number }> = [];
      for (const g of s.groups) {
        for (const row of g.expenses) {
          const share = row.perPerson[personId] ?? 0;
          if (Math.abs(share) > 0.004) {
            items.push({ expense: row.expense, share });
          }
        }
      }
      return {
        account: s.account,
        total: s.perPerson[personId] ?? 0,
        items
      };
    });

  return {
    accounts: summaries,
    grandTotal,
    grandPerPerson,
    personAccountBreakdown
  };
}

export function formatSplitShortLabel(expense: SharedExpense, people: Person[]): string {
  const active = activePeople(people);
  const nameById = new Map(active.map((p) => [p.id, p.name]));

  if (expense.splitType === 'absolute') return 'Faste beløp';
  if (expense.splitType === 'ownership') {
    if (expense.participantIds.length === 0 || expense.participantIds.length === active.length) {
      return 'Eierandel';
    }
    return `Eierandel (${expense.participantIds.map((id) => nameById.get(id) ?? '?').join('/')})`;
  }
  if (expense.splitType === 'even') {
    const ids = expense.participantIds.length > 0 ? expense.participantIds : active.map((p) => p.id);
    if (ids.length === 1) {
      return `Kun ${nameById.get(ids[0]) ?? '?'}`;
    }
    if (ids.length === active.length) {
      return `Likedeling (${ids.length})`;
    }
    return ids.map((id) => nameById.get(id) ?? '?').join(' / ');
  }
  // percentage
  const parts = active
    .map((p) => {
      const v = Number(expense.splitShares?.[p.id] ?? 0);
      return v > 0 ? Math.round(v) : 0;
    })
    .filter((v) => v > 0);
  return parts.length > 0 ? parts.join('/') + ' %' : 'Prosent';
}
