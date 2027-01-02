import { describe, expect, it } from 'vitest';
import {
  buildTransactionCandidates,
  exportBudgetItemsToCsv,
  parseAndValidateBackup,
  parseCsvText,
  parseNorwegianDate
} from '../src/lib/csv';
import { parseNorwegianNumber } from '../src/lib/format';
import type { BudgetItem, Category } from '../src/lib/types';

const now = '2026-12-01T00:00:00.000Z';
const cats: Category[] = [
  { id: 'c-inc', userId: 'u', name: 'Lønn', kind: 'income', color: '#0f6e56', sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
  { id: 'c-food', userId: 'u', name: 'Mat & dagligvarer', kind: 'expense', color: '#c2410c', sortOrder: 0, updatedAt: now, deleted: false, dirty: 0 },
  { id: 'c-other', userId: 'u', name: 'Annet', kind: 'expense', color: '#64748b', sortOrder: 1, updatedAt: now, deleted: false, dirty: 0 }
];

describe('csv parser and format helpers', () => {
  it('parses Norwegian and international numbers', () => {
    expect(parseNorwegianNumber('1 234,50')).toBeCloseTo(1234.5, 2);
    expect(parseNorwegianNumber('−500,25 kr')).toBeCloseTo(-500.25, 2);
    expect(parseNorwegianNumber('1.234,56')).toBeCloseTo(1234.56, 2);
    expect(parseNorwegianNumber('1,234.56')).toBeCloseTo(1234.56, 2);
    expect(parseNorwegianNumber('42 500')).toBe(42500);
    expect(parseNorwegianNumber('')).toBeNull();
  });

  it('parses Norwegian bank CSV with semicolon delimiter, auto-categorizes, and detects duplicates', () => {
    const csv = [
      'Bokført dato;Beskrivelse;Beløp',
      '05.12.2026;"REMA 1000; Stavanger";-489,50',
      '12.12.2026;Lønn Arbeidsgiver AS;42 500,00',
      '14.12.2026;Kiwi Sentrum;-300,00'
    ].join('\n');

    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.rows).toHaveLength(3);

    const existing: BudgetItem[] = [
      {
        id: 'e1',
        userId: 'u',
        kind: 'expense',
        name: 'Kiwi Sentrum',
        categoryId: 'c-food',
        personId: null,
        amount: 300,
        recurrence: 'one_time',
        month: '2026-12',
        endMonth: null,
        monthOverrides: {},
        note: '',
        updatedAt: now,
        deleted: false,
        dirty: 0
      }
    ];

    const candidates = buildTransactionCandidates(parsed, parsed.mapping, cats, existing, '2026-12');
    expect(candidates).toHaveLength(3);
    expect(candidates[0].kind).toBe('expense');
    expect(candidates[0].amount).toBeCloseTo(489.5, 2);
    expect(candidates[0].categoryId).toBe('c-food');
    expect(candidates[0].name).toBe('REMA 1000; Stavanger');
    expect(candidates[1].kind).toBe('income');
    expect(candidates[1].categoryId).toBe('c-inc');
    expect(candidates[2].isDuplicate).toBe(true);
    expect(candidates[2].selected).toBe(false);
  });

  it('parses split inn/ut columns and Norwegian dates', () => {
    const csv = 'Dato,Tekst,Inn,Ut\n2026-11-20,Bonus,5000,\n21.11.2026,Kjøp,,250.50';
    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(',');
    const candidates = buildTransactionCandidates(parsed, parsed.mapping, cats, [], '2026-12');
    expect(candidates[0].kind).toBe('income');
    expect(candidates[0].month).toBe('2026-11');
    expect(candidates[1].kind).toBe('expense');
    expect(candidates[1].amount).toBeCloseTo(250.5, 2);
    expect(parseNorwegianDate('03.05.2026')).toEqual({ iso: '2026-05-03', month: '2026-05' });
  });

  it('exports budget CSV with BOM and validates JSON backup', () => {
    const item: BudgetItem = {
      id: 'b1',
      userId: 'u',
      kind: 'expense',
      name: 'Strøm',
      categoryId: 'c-other',
      personId: null,
      amount: 1250.5,
      recurrence: 'recurring',
      month: '2026-12',
      endMonth: null,
      monthOverrides: {},
      note: 'Vinter',
      updatedAt: now,
      deleted: false,
      dirty: 0
    };
    const csv = exportBudgetItemsToCsv([item], cats);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Strøm;Annet;1250,50;Fast;2026-12;;Vinter');

    const validJson = JSON.stringify({
      version: 1,
      app: 'grunkr',
      exportedAt: now,
      categories: cats,
      budgetItems: [item],
      loans: [],
      savingsGoals: [],
      netWorthItems: [],
      netWorthSnapshots: []
    });
    expect(parseAndValidateBackup(validJson).budgetItems).toHaveLength(1);
    expect(() => parseAndValidateBackup('{"app":"other"}')).toThrow();
  });
});
