import type { BudgetItem, Category, Person, PlanSnapshot, PlanVersion, SharedExpense } from './types';
import { computeAllSharedAccountsSummary, computeExpenseSplit, formatSplitShortLabel } from './sharedAccounts';
import { computeMonthlySummary, filterBudgetItemsForPerson } from './budget';

export type DiffKind = 'added' | 'removed' | 'modified';

export interface PersonSummaryDiff {
  personId: string;
  name: string;
  color: string;
  changeKind: DiffKind | 'unchanged';
  sharedBefore: number;
  sharedAfter: number;
  sharedDelta: number;
  incomeBefore: number;
  incomeAfter: number;
  incomeDelta: number;
  personalExpenseBefore: number;
  personalExpenseAfter: number;
  personalExpenseDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  balanceDelta: number;
}

export interface PersonChange {
  id: string;
  name: string;
  kind: DiffKind;
  details: string[];
}

export interface SharedAccountChange {
  id: string;
  name: string;
  kind: DiffKind;
  beforeName?: string;
  afterName?: string;
}

export interface SharedExpenseDiffItem {
  id: string;
  accountId: string;
  accountName: string;
  name: string;
  kind: DiffKind;
  beforeAmount: number;
  afterAmount: number;
  amountDelta: number;
  beforeSplitLabel: string;
  afterSplitLabel: string;
  beforeGroup: string;
  afterGroup: string;
  perPersonDeltas: Record<string, number>;
  details: string[];
}

export interface BudgetItemDiffItem {
  id: string;
  personId: string | null;
  personName: string;
  itemKind: BudgetItem['kind'];
  name: string;
  kind: DiffKind;
  beforeAmount: number;
  afterAmount: number;
  amountDelta: number;
  beforeCategory: string;
  afterCategory: string;
  beforeRecurrence: string;
  afterRecurrence: string;
  details: string[];
}

export interface PlanDiff {
  hasChanges: boolean;
  totalChangesCount: number;
  summaryByPerson: PersonSummaryDiff[];
  grandSharedBefore: number;
  grandSharedAfter: number;
  grandSharedDelta: number;
  peopleChanges: PersonChange[];
  sharedAccountChanges: SharedAccountChange[];
  sharedExpenseChanges: SharedExpenseDiffItem[];
  budgetItemChanges: BudgetItemDiffItem[];
  displayPeople: Array<{ id: string; name: string; color: string }>;
}

export function cloneSnapshot(snapshot: PlanSnapshot): PlanSnapshot {
  if (typeof structuredClone === 'function') {
    return structuredClone(snapshot);
  }
  return JSON.parse(JSON.stringify(snapshot)) as PlanSnapshot;
}

export function resolveProductionVersion(versions: PlanVersion[]): PlanVersion | null {
  const prods = versions.filter((v) => !v.deleted && v.status === 'production');
  if (prods.length === 0) return null;
  return prods.sort((a, b) => {
    const tA = Date.parse(a.publishedAt ?? a.updatedAt);
    const tB = Date.parse(b.publishedAt ?? b.updatedAt);
    return tB - tA;
  })[0];
}

export function nextVersionNumber(versions: PlanVersion[]): number {
  const max = versions.reduce((m, v) => Math.max(m, v.versionNumber || 0), 0);
  return max + 1;
}

function catName(categories: Category[], id: string | null): string {
  if (!id) return 'Ukategorisert';
  return categories.find((c) => !c.deleted && c.id === id)?.name ?? 'Ukategorisert';
}

function recurrenceLabel(rec: BudgetItem['recurrence']): string {
  return rec === 'recurring' ? 'Fast' : 'Engangs';
}

export function computePlanDiff(
  base: PlanSnapshot,
  target: PlanSnapshot,
  month: string
): PlanDiff {
  const basePeople = base.people.filter((p) => !p.deleted);
  const targetPeople = target.people.filter((p) => !p.deleted);
  const baseAccounts = base.sharedAccounts.filter((a) => !a.deleted);
  const targetAccounts = target.sharedAccounts.filter((a) => !a.deleted);
  const baseExpenses = base.sharedExpenses.filter((e) => !e.deleted);
  const targetExpenses = target.sharedExpenses.filter((e) => !e.deleted);
  const baseCategories = base.categories.filter((c) => !c.deleted);
  const targetCategories = target.categories.filter((c) => !c.deleted);
  const baseItems = base.budgetItems.filter((i) => !i.deleted);
  const targetItems = target.budgetItems.filter((i) => !i.deleted);

  const baseSharedSummary = computeAllSharedAccountsSummary(baseAccounts, baseExpenses, basePeople);
  const targetSharedSummary = computeAllSharedAccountsSummary(targetAccounts, targetExpenses, targetPeople);

  const basePeopleMap = new Map(basePeople.map((p) => [p.id, p]));
  const targetPeopleMap = new Map(targetPeople.map((p) => [p.id, p]));
  const allPersonIds = Array.from(new Set([...basePeople.map((p) => p.id), ...targetPeople.map((p) => p.id)]));

  const displayPeople = allPersonIds.map((id) => {
    const p = targetPeopleMap.get(id) ?? basePeopleMap.get(id)!;
    return { id: p.id, name: p.name, color: p.color };
  });

  // 1. People changes
  const peopleChanges: PersonChange[] = [];
  for (const id of allPersonIds) {
    const bp = basePeopleMap.get(id);
    const tp = targetPeopleMap.get(id);
    if (!bp && tp) {
      peopleChanges.push({ id, name: tp.name, kind: 'added', details: [`Lagt til (eierandel ${tp.ownershipShare})`] });
    } else if (bp && !tp) {
      peopleChanges.push({ id, name: bp.name, kind: 'removed', details: ['Fjernet'] });
    } else if (bp && tp) {
      const details: string[] = [];
      if (bp.name !== tp.name) details.push(`Navn: ${bp.name} → ${tp.name}`);
      if (bp.ownershipShare !== tp.ownershipShare) details.push(`Eierandel: ${bp.ownershipShare} → ${tp.ownershipShare}`);
      const bInc = [...bp.includedSharedAccountIds].sort().join(',');
      const tInc = [...tp.includedSharedAccountIds].sort().join(',');
      if (bInc !== tInc) details.push('Endret inkluderte felleskontoer');
      if (details.length > 0) {
        peopleChanges.push({ id, name: tp.name, kind: 'modified', details });
      }
    }
  }

  // 2. Shared account changes
  const baseAccMap = new Map(baseAccounts.map((a) => [a.id, a]));
  const targetAccMap = new Map(targetAccounts.map((a) => [a.id, a]));
  const allAccIds = Array.from(new Set([...baseAccounts.map((a) => a.id), ...targetAccounts.map((a) => a.id)]));
  const sharedAccountChanges: SharedAccountChange[] = [];

  for (const id of allAccIds) {
    const ba = baseAccMap.get(id);
    const ta = targetAccMap.get(id);
    if (!ba && ta) {
      sharedAccountChanges.push({ id, name: ta.name, kind: 'added', afterName: ta.name });
    } else if (ba && !ta) {
      sharedAccountChanges.push({ id, name: ba.name, kind: 'removed', beforeName: ba.name });
    } else if (ba && ta && ba.name !== ta.name) {
      sharedAccountChanges.push({ id, name: ta.name, kind: 'modified', beforeName: ba.name, afterName: ta.name });
    }
  }

  // 3. Shared expense changes
  const baseExpMap = new Map(baseExpenses.map((e) => [e.id, e]));
  const targetExpMap = new Map(targetExpenses.map((e) => [e.id, e]));
  const allExpIds = Array.from(new Set([...baseExpenses.map((e) => e.id), ...targetExpenses.map((e) => e.id)]));
  const sharedExpenseChanges: SharedExpenseDiffItem[] = [];

  const computeSplitSafe = (exp: SharedExpense | undefined, peeps: Person[]) =>
    exp ? computeExpenseSplit(exp, peeps) : null;

  for (const id of allExpIds) {
    const be = baseExpMap.get(id);
    const te = targetExpMap.get(id);
    const bSplit = computeSplitSafe(be, basePeople);
    const tSplit = computeSplitSafe(te, targetPeople);
    const accName = (te ? targetAccMap.get(te.accountId)?.name : undefined) ?? (be ? baseAccMap.get(be.accountId)?.name : undefined) ?? 'Felleskonto';
    const perPersonDeltas: Record<string, number> = {};
    for (const p of displayPeople) {
      const bv = bSplit?.perPerson[p.id] ?? 0;
      const tv = tSplit?.perPerson[p.id] ?? 0;
      perPersonDeltas[p.id] = tv - bv;
    }

    if (!be && te && tSplit) {
      sharedExpenseChanges.push({
        id,
        accountId: te.accountId,
        accountName: accName,
        name: te.name,
        kind: 'added',
        beforeAmount: 0,
        afterAmount: tSplit.total,
        amountDelta: tSplit.total,
        beforeSplitLabel: '–',
        afterSplitLabel: formatSplitShortLabel(te, targetPeople),
        beforeGroup: '',
        afterGroup: te.groupLabel,
        perPersonDeltas,
        details: [`Ny utgift (${formatSplitShortLabel(te, targetPeople)})`]
      });
    } else if (be && !te && bSplit) {
      sharedExpenseChanges.push({
        id,
        accountId: be.accountId,
        accountName: accName,
        name: be.name,
        kind: 'removed',
        beforeAmount: bSplit.total,
        afterAmount: 0,
        amountDelta: -bSplit.total,
        beforeSplitLabel: formatSplitShortLabel(be, basePeople),
        afterSplitLabel: '–',
        beforeGroup: be.groupLabel,
        afterGroup: '',
        perPersonDeltas,
        details: ['Utgift fjernet']
      });
    } else if (be && te && bSplit && tSplit) {
      const details: string[] = [];
      if (be.name !== te.name) details.push(`Navn: «${be.name}» → «${te.name}»`);
      if (be.groupLabel !== te.groupLabel) details.push(`Gruppe: «${be.groupLabel || 'Ingen'}» → «${te.groupLabel || 'Ingen'}»`);
      const bLabel = formatSplitShortLabel(be, basePeople);
      const tLabel = formatSplitShortLabel(te, targetPeople);
      if (be.splitType !== te.splitType || bLabel !== tLabel) {
        details.push(`Deling: ${bLabel} → ${tLabel}`);
      }
      const perPersonChanged = displayPeople.some((p) => Math.abs(perPersonDeltas[p.id] ?? 0) > 0.01);
      const amountChanged = Math.abs(tSplit.total - bSplit.total) > 0.01;
      if (amountChanged || perPersonChanged || details.length > 0) {
        sharedExpenseChanges.push({
          id,
          accountId: te.accountId,
          accountName: accName,
          name: te.name,
          kind: 'modified',
          beforeAmount: bSplit.total,
          afterAmount: tSplit.total,
          amountDelta: tSplit.total - bSplit.total,
          beforeSplitLabel: bLabel,
          afterSplitLabel: tLabel,
          beforeGroup: be.groupLabel,
          afterGroup: te.groupLabel,
          perPersonDeltas,
          details
        });
      }
    }
  }

  // 4. Budget item changes
  const baseItemMap = new Map(baseItems.map((i) => [i.id, i]));
  const targetItemMap = new Map(targetItems.map((i) => [i.id, i]));
  const allItemIds = Array.from(new Set([...baseItems.map((i) => i.id), ...targetItems.map((i) => i.id)]));
  const budgetItemChanges: BudgetItemDiffItem[] = [];

  for (const id of allItemIds) {
    const bi = baseItemMap.get(id);
    const ti = targetItemMap.get(id);
    const ownerId = ti?.personId ?? bi?.personId ?? null;
    const ownerName = ownerId
      ? (targetPeopleMap.get(ownerId)?.name ?? basePeopleMap.get(ownerId)?.name ?? 'Ukjent')
      : (targetPeople[0]?.name ?? basePeople[0]?.name ?? 'Primær');

    if (!bi && ti) {
      budgetItemChanges.push({
        id,
        personId: ownerId,
        personName: ownerName,
        itemKind: ti.kind,
        name: ti.name,
        kind: 'added',
        beforeAmount: 0,
        afterAmount: ti.amount,
        amountDelta: ti.amount,
        beforeCategory: '–',
        afterCategory: catName(targetCategories, ti.categoryId),
        beforeRecurrence: '–',
        afterRecurrence: recurrenceLabel(ti.recurrence),
        details: [`Ny ${ti.kind === 'income' ? 'inntekt' : 'utgift'}`]
      });
    } else if (bi && !ti) {
      budgetItemChanges.push({
        id,
        personId: ownerId,
        personName: ownerName,
        itemKind: bi.kind,
        name: bi.name,
        kind: 'removed',
        beforeAmount: bi.amount,
        afterAmount: 0,
        amountDelta: -bi.amount,
        beforeCategory: catName(baseCategories, bi.categoryId),
        afterCategory: '–',
        beforeRecurrence: recurrenceLabel(bi.recurrence),
        afterRecurrence: '–',
        details: [`${bi.kind === 'income' ? 'Inntekt' : 'Utgift'} fjernet`]
      });
    } else if (bi && ti) {
      const details: string[] = [];
      if (bi.name !== ti.name) details.push(`Navn: «${bi.name}» → «${ti.name}»`);
      const bCat = catName(baseCategories, bi.categoryId);
      const tCat = catName(targetCategories, ti.categoryId);
      if (bCat !== tCat) details.push(`Kategori: ${bCat} → ${tCat}`);
      if (bi.recurrence !== ti.recurrence) details.push(`Type: ${recurrenceLabel(bi.recurrence)} → ${recurrenceLabel(ti.recurrence)}`);
      if (bi.personId !== ti.personId) details.push('Byttet person');
      const overridesChanged = JSON.stringify(bi.monthOverrides ?? {}) !== JSON.stringify(ti.monthOverrides ?? {});
      if (overridesChanged) details.push('Endret månedsoverstyringer');
      if (Math.abs(ti.amount - bi.amount) > 0.01 || details.length > 0) {
        budgetItemChanges.push({
          id,
          personId: ownerId,
          personName: ownerName,
          itemKind: ti.kind,
          name: ti.name,
          kind: 'modified',
          beforeAmount: bi.amount,
          afterAmount: ti.amount,
          amountDelta: ti.amount - bi.amount,
          beforeCategory: bCat,
          afterCategory: tCat,
          beforeRecurrence: recurrenceLabel(bi.recurrence),
          afterRecurrence: recurrenceLabel(ti.recurrence),
          details
        });
      }
    }
  }

  // 5. Per-person bottom-line impact
  const baseFallbackId = basePeople[0]?.id ?? null;
  const targetFallbackId = targetPeople[0]?.id ?? null;

  const summaryByPerson: PersonSummaryDiff[] = allPersonIds.map((id) => {
    const bp = basePeopleMap.get(id);
    const tp = targetPeopleMap.get(id);
    const p = tp ?? bp!;

    const baseSharedContribs = bp
      ? baseSharedSummary.accounts
          .filter((a) => bp.includedSharedAccountIds.includes(a.account.id))
          .map((a) => ({ accountId: a.account.id, accountName: a.account.name, amount: a.perPerson[id] ?? 0, color: p.color }))
      : [];
    const targetSharedContribs = tp
      ? targetSharedSummary.accounts
          .filter((a) => tp.includedSharedAccountIds.includes(a.account.id))
          .map((a) => ({ accountId: a.account.id, accountName: a.account.name, amount: a.perPerson[id] ?? 0, color: p.color }))
      : [];

    const bSum = bp
      ? computeMonthlySummary(filterBudgetItemsForPerson(baseItems, id, baseFallbackId), baseCategories, month, baseSharedContribs)
      : { incomeTotal: 0, personalExpenseTotal: 0, sharedExpenseTotal: 0, balance: 0 };
    const tSum = tp
      ? computeMonthlySummary(filterBudgetItemsForPerson(targetItems, id, targetFallbackId), targetCategories, month, targetSharedContribs)
      : { incomeTotal: 0, personalExpenseTotal: 0, sharedExpenseTotal: 0, balance: 0 };

    return {
      personId: id,
      name: p.name,
      color: p.color,
      changeKind: !bp ? 'added' : !tp ? 'removed' : 'unchanged',
      sharedBefore: bSum.sharedExpenseTotal,
      sharedAfter: tSum.sharedExpenseTotal,
      sharedDelta: tSum.sharedExpenseTotal - bSum.sharedExpenseTotal,
      incomeBefore: bSum.incomeTotal,
      incomeAfter: tSum.incomeTotal,
      incomeDelta: tSum.incomeTotal - bSum.incomeTotal,
      personalExpenseBefore: bSum.personalExpenseTotal,
      personalExpenseAfter: tSum.personalExpenseTotal,
      personalExpenseDelta: tSum.personalExpenseTotal - bSum.personalExpenseTotal,
      balanceBefore: bSum.balance,
      balanceAfter: tSum.balance,
      balanceDelta: tSum.balance - bSum.balance
    };
  });

  const totalChangesCount =
    peopleChanges.length +
    sharedAccountChanges.length +
    sharedExpenseChanges.length +
    budgetItemChanges.length;

  return {
    hasChanges: totalChangesCount > 0,
    totalChangesCount,
    summaryByPerson,
    grandSharedBefore: baseSharedSummary.grandTotal,
    grandSharedAfter: targetSharedSummary.grandTotal,
    grandSharedDelta: targetSharedSummary.grandTotal - baseSharedSummary.grandTotal,
    peopleChanges,
    sharedAccountChanges,
    sharedExpenseChanges,
    budgetItemChanges,
    displayPeople
  };
}
