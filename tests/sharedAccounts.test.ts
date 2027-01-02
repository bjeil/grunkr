import { describe, expect, it } from 'vitest';
import {
  computeAllSharedAccountsSummary,
  computeExpenseSplit,
  computeOwnershipPercentages
} from '../src/lib/sharedAccounts';
import { buildSampleSharedSetup } from '../src/lib/defaults';
import type { Person, SharedExpense } from '../src/lib/types';

const now = '2027-01-01T00:00:00.000Z';

describe('sharedAccounts split math', () => {
  it('computes normalized ownership percentages from arbitrary weights', () => {
    const people: Person[] = [
      { id: 'be', userId: 'u', name: 'BE', ownershipShare: 4, color: '#0f6e56', includedSharedAccountIds: [], sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
      { id: 'kl', userId: 'u', name: 'KL', ownershipShare: 2, color: '#2563eb', includedSharedAccountIds: [], sortOrder: 1, updatedAt: now, deleted: false, dirty: 0 },
      { id: 'ame', userId: 'u', name: 'AME', ownershipShare: 3, color: '#b45309', includedSharedAccountIds: [], sortOrder: 2, updatedAt: now, deleted: false, dirty: 0 }
    ];
    const pct = computeOwnershipPercentages(people);
    expect(pct.be).toBeCloseTo(44.444, 2);
    expect(pct.kl).toBeCloseTo(22.222, 2);
    expect(pct.ame).toBeCloseTo(33.333, 2);
  });

  it('supports even, ownership, percentage, and signed absolute splits', () => {
    const people: Person[] = [
      { id: 'be', userId: 'u', name: 'BE', ownershipShare: 4, color: '#0f6e56', includedSharedAccountIds: [], sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
      { id: 'kl', userId: 'u', name: 'KL', ownershipShare: 2, color: '#2563eb', includedSharedAccountIds: [], sortOrder: 1, updatedAt: now, deleted: false, dirty: 0 },
      { id: 'ame', userId: 'u', name: 'AME', ownershipShare: 3, color: '#b45309', includedSharedAccountIds: [], sortOrder: 2, updatedAt: now, deleted: false, dirty: 0 }
    ];

    const even2: SharedExpense = {
      id: 'e1', userId: 'u', accountId: 'a1', name: 'Strøm', groupLabel: 'Likedeling',
      amount: 3000, splitType: 'even', participantIds: ['be', 'kl'], splitShares: {},
      note: '', sortOrder: 0, updatedAt: now, deleted: false, dirty: 0
    };
    const rEven = computeExpenseSplit(even2, people);
    expect(rEven.perPerson.be).toBe(1500);
    expect(rEven.perPerson.kl).toBe(1500);
    expect(rEven.perPerson.ame).toBe(0);

    const pctExp: SharedExpense = {
      id: 'e2', userId: 'u', accountId: 'a1', name: 'Kommunale', groupLabel: '60/40',
      amount: 2200, splitType: 'percentage', participantIds: [], splitShares: { be: 30, kl: 30, ame: 40 },
      note: '', sortOrder: 1, updatedAt: now, deleted: false, dirty: 0
    };
    const rPct = computeExpenseSplit(pctExp, people);
    expect(rPct.perPerson.be).toBeCloseTo(660, 2);
    expect(rPct.perPerson.kl).toBeCloseTo(660, 2);
    expect(rPct.perPerson.ame).toBeCloseTo(880, 2);

    const absTax: SharedExpense = {
      id: 'e3', userId: 'u', accountId: 'a1', name: 'Avregning skattefordel', groupLabel: 'Lån',
      amount: 0, splitType: 'absolute', participantIds: [], splitShares: { be: -436, kl: 436 },
      note: '', sortOrder: 2, updatedAt: now, deleted: false, dirty: 0
    };
    const rAbs = computeExpenseSplit(absTax, people);
    expect(rAbs.total).toBe(0);
    expect(rAbs.perPerson.be).toBe(-436);
    expect(rAbs.perPerson.kl).toBe(436);
    expect(rAbs.perPerson.ame).toBe(0);
  });

  it('reproduces the exact FELLES BOLIG, FELLES BK, and Sum felles totals from the user spreadsheet', () => {
    const { people, sharedAccounts, sharedExpenses } = buildSampleSharedSetup('local', now);
    const [be, kl, ame] = people;
    const summary = computeAllSharedAccountsSummary(sharedAccounts, sharedExpenses, people);

    const bolig = summary.accounts.find((a) => a.account.name === 'FELLES BOLIG')!;
    const bk = summary.accounts.find((a) => a.account.name === 'FELLES BK')!;

    expect(Math.round(bolig.total)).toBe(7180);
    expect(Math.round(bolig.perPerson[be.id])).toBe(2569);
    expect(Math.round(bolig.perPerson[kl.id])).toBe(1782);
    expect(Math.round(bolig.perPerson[ame.id])).toBe(2830);

    expect(Math.round(bk.total)).toBe(55302);
    expect(Math.round(bk.perPerson[be.id])).toBe(31063);
    expect(Math.round(bk.perPerson[kl.id])).toBe(24239);
    expect(Math.round(bk.perPerson[ame.id])).toBe(0);

    expect(Math.round(summary.grandTotal)).toBe(62482);
    expect(Math.round(summary.grandPerPerson[be.id])).toBe(33632);
    expect(Math.round(summary.grandPerPerson[kl.id])).toBe(26021);
    expect(Math.round(summary.grandPerPerson[ame.id])).toBe(2830);
  });
});
