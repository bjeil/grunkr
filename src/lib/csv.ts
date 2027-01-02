import type { BudgetItem, Category, GrunkrBackup, ItemKind, Person } from './types';
import { formatMonthLabel, parseNorwegianNumber } from './format';
import type { ScheduleRow } from './loan';

export type CsvDelimiter = ';' | ',' | '\t';

export interface CsvColumnMapping {
  date: number;
  description: number;
  amount: number;
  inAmount: number;
  outAmount: number;
}

export interface ParsedCsvData {
  delimiter: CsvDelimiter;
  headers: string[];
  rows: string[][];
  hasHeader: boolean;
  mapping: CsvColumnMapping;
}

export interface ImportedTransactionCandidate {
  key: string;
  date: string;
  month: string;
  name: string;
  amount: number;
  kind: ItemKind;
  categoryId: string | null;
  isDuplicate: boolean;
  selected: boolean;
}

/**
 * Leser fil med UTF-8 først og faller tilbake til windows-1252 for norske bankeksporter (æøå).
 */
export async function decodeCsvFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if (utf8.includes('\uFFFD')) {
    try {
      return new TextDecoder('windows-1252').decode(buffer);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

export function detectDelimiter(text: string): CsvDelimiter {
  const firstLines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .slice(0, 5)
    .filter((l) => l.trim().length > 0);
  const sample = firstLines.join('\n');
  const count = (ch: string) => (sample.match(new RegExp(ch === '\t' ? '\\t' : `\\${ch}`, 'g')) ?? []).length;
  const semi = count(';');
  const comma = count(',');
  const tab = count('\t');
  if (semi >= comma && semi >= tab && semi > 0) return ';';
  if (tab > comma && tab > semi) return '\t';
  return comma > 0 ? ',' : ';';
}

export function parseCsvRows(rawText: string, delimiter: CsvDelimiter): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function guessColumnMapping(headers: string[]): CsvColumnMapping {
  const lower = headers.map((h) => h.toLowerCase());
  const find = (patterns: RegExp[]): number =>
    lower.findIndex((h) => patterns.some((p) => p.test(h)));

  const date = find([/bokfør/, /dato/, /date/, /rentedato/]);
  const description = find([/beskrivelse/, /tekst/, /forklaring/, /mottaker/, /description/, /melding/, /type/]);
  const inAmount = find([/^inn$/, /innbetalt/, /kredit/, /credit/, /inngående/]);
  const outAmount = find([/^ut$/, /utbetalt/, /debet/, /debit/, /utgående/]);
  const amount = find([/^beløp/, /beløp/, /amount/, /sum/, /transaksjonsbeløp/]);

  return {
    date: date >= 0 ? date : 0,
    description: description >= 0 ? description : Math.min(1, Math.max(0, headers.length - 1)),
    amount: amount >= 0 ? amount : inAmount >= 0 || outAmount >= 0 ? -1 : Math.min(2, Math.max(0, headers.length - 1)),
    inAmount,
    outAmount
  };
}

export function parseCsvText(rawText: string, overrideDelimiter?: CsvDelimiter): ParsedCsvData {
  const delimiter = overrideDelimiter ?? detectDelimiter(rawText);
  const allRows = parseCsvRows(rawText, delimiter);
  if (allRows.length === 0) {
    return {
      delimiter,
      headers: [],
      rows: [],
      hasHeader: true,
      mapping: { date: -1, description: -1, amount: -1, inAmount: -1, outAmount: -1 }
    };
  }
  const firstRow = allRows[0];
  const looksLikeHeader = firstRow.some((cell) =>
    /dato|date|beløp|amount|tekst|beskrivelse|inn|ut|forklaring|melding/i.test(cell)
  );
  const headers = looksLikeHeader ? firstRow : firstRow.map((_, idx) => `Kolonne ${idx + 1}`);
  const rows = looksLikeHeader ? allRows.slice(1) : allRows;
  return {
    delimiter,
    headers,
    rows,
    hasHeader: looksLikeHeader,
    mapping: guessColumnMapping(headers)
  };
}

export function parseNorwegianDate(input: string): { iso: string; month: string } | null {
  const cleaned = input.trim();
  // YYYY-MM-DD or YYYY.MM.DD or YYYY/MM/DD
  let m = cleaned.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) {
    const y = m[1];
    const mo = m[2].padStart(2, '0');
    const d = m[3].padStart(2, '0');
    if (Number(mo) >= 1 && Number(mo) <= 12) {
      return { iso: `${y}-${mo}-${d}`, month: `${y}-${mo}` };
    }
  }
  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  m = cleaned.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/);
  if (m) {
    const d = m[1].padStart(2, '0');
    const mo = m[2].padStart(2, '0');
    const y = m[3];
    if (Number(mo) >= 1 && Number(mo) <= 12) {
      return { iso: `${y}-${mo}-${d}`, month: `${y}-${mo}` };
    }
  }
  return null;
}

const KEYWORD_RULES: Array<{ kind: ItemKind; categoryNames: string[]; keywords: string[] }> = [
  {
    kind: 'income',
    categoryNames: ['lønn'],
    keywords: ['lønn', 'lonn', 'arbeidsgiver', 'salary', 'utbetaling nav', 'sykepenger']
  },
  {
    kind: 'expense',
    categoryNames: ['mat & dagligvarer', 'mat'],
    keywords: ['rema', 'kiwi', 'meny', 'coop', 'bunnpris', 'joker', 'spar', 'oda', 'extra', 'obs', 'dagligvare']
  },
  {
    kind: 'expense',
    categoryNames: ['bolig'],
    keywords: ['husleie', 'boliglån', 'felleskost', 'borettslag', 'obos', 'husbank', 'kommunale']
  },
  {
    kind: 'expense',
    categoryNames: ['transport'],
    keywords: ['ruter', 'kolumbus', 'vy ', 'flytog', 'circle k', 'esso', 'shell', 'uno-x', 'bompeng', 'autopass', 'parkering', 'easypark', 'tesla', 'elbil', 'lad']
  },
  {
    kind: 'expense',
    categoryNames: ['abonnementer'],
    keywords: ['spotify', 'netflix', 'nrk', 'tv 2', 'tv2', 'viaplay', 'disney', 'hbo', 'max', 'apple', 'icloud', 'google', 'youtube', 'sats', 'evo', 'telenor', 'telia', 'ice', 'altibox', 'get ', 'mob', 'fiber']
  },
  {
    kind: 'expense',
    categoryNames: ['strøm & forsikring', 'strøm'],
    keywords: ['strøm', 'fjordkraft', 'tibber', 'lyse', 'elvia', 'tensio', 'forsikring', 'if ', 'gjensidige', 'tryg', 'fremtind', 'storebrand']
  },
  {
    kind: 'expense',
    categoryNames: ['fritid & reise', 'fritid'],
    keywords: ['sas', 'norwegian', 'widerøe', 'hotell', 'booking', 'airbnb', 'restaurant', 'cafe', 'kafé', 'kaffe', 'bakeri', 'kino', 'vinmonopolet']
  },
  {
    kind: 'expense',
    categoryNames: ['helse & klær', 'helse'],
    keywords: ['apotek', 'vitus', 'aptek', 'lege', 'tannlege', 'fysio', 'h&m', 'zalando', 'xxl', 'intersport', 'kubus', 'kappahl']
  }
];

export function autoCategorize(
  description: string,
  kind: ItemKind,
  categories: Category[]
): string | null {
  const lower = description.toLowerCase();
  const activeCats = categories.filter((c) => !c.deleted && c.kind === kind);

  for (const rule of KEYWORD_RULES) {
    if (rule.kind !== kind) continue;
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      const matched = activeCats.find((c) =>
        rule.categoryNames.some((n) => c.name.toLowerCase().includes(n))
      );
      if (matched) return matched.id;
    }
  }
  return activeCats.find((c) => c.name.toLowerCase() === 'annet')?.id ?? activeCats[0]?.id ?? null;
}

export function buildTransactionCandidates(
  parsed: ParsedCsvData,
  mapping: CsvColumnMapping,
  categories: Category[],
  existingItems: BudgetItem[],
  fallbackMonth: string
): ImportedTransactionCandidate[] {
  const existingKeys = new Set(
    existingItems
      .filter((i) => !i.deleted)
      .map((i) => `${i.month}|${i.kind}|${i.name.trim().toLowerCase()}|${Math.round(i.amount)}`)
  );

  const candidates: ImportedTransactionCandidate[] = [];

  parsed.rows.forEach((row, index) => {
    const rawDesc = mapping.description >= 0 ? (row[mapping.description] ?? '') : '';
    const name = rawDesc.trim() || 'Ukjent transaksjon';

    let signedAmount: number | null = null;
    if (mapping.inAmount >= 0 || mapping.outAmount >= 0) {
      const inVal = mapping.inAmount >= 0 ? parseNorwegianNumber(row[mapping.inAmount] ?? '') : null;
      const outVal = mapping.outAmount >= 0 ? parseNorwegianNumber(row[mapping.outAmount] ?? '') : null;
      if (inVal !== null && inVal !== 0) {
        signedAmount = Math.abs(inVal);
      } else if (outVal !== null && outVal !== 0) {
        signedAmount = -Math.abs(outVal);
      }
    } else if (mapping.amount >= 0) {
      signedAmount = parseNorwegianNumber(row[mapping.amount] ?? '');
    }

    if (signedAmount === null || signedAmount === 0) return;

    const kind: ItemKind = signedAmount > 0 ? 'income' : 'expense';
    const amount = Math.abs(signedAmount);

    const parsedDate = mapping.date >= 0 ? parseNorwegianDate(row[mapping.date] ?? '') : null;
    const month = parsedDate?.month ?? fallbackMonth;
    const date = parsedDate?.iso ?? `${fallbackMonth}-01`;

    const dupKey = `${month}|${kind}|${name.toLowerCase()}|${Math.round(amount)}`;
    const isDuplicate = existingKeys.has(dupKey);
    const categoryId = autoCategorize(name, kind, categories);

    candidates.push({
      key: `${index}-${dupKey}`,
      date,
      month,
      name,
      amount,
      kind,
      categoryId,
      isDuplicate,
      selected: !isDuplicate
    });
  });

  return candidates;
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatNorwegianCsvNumber(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function exportBudgetItemsToCsv(
  items: BudgetItem[],
  categories: Category[],
  people?: Person[]
): string {
  const catMap = new Map(categories.filter((c) => !c.deleted).map((c) => [c.id, c.name]));
  const personMap = people ? new Map(people.filter((p) => !p.deleted).map((p) => [p.id, p.name])) : null;
  const header = personMap
    ? ['Type', 'Person', 'Navn', 'Kategori', 'Beløp', 'Frekvens', 'Startmåned', 'Sluttmåned', 'Notat']
    : ['Type', 'Navn', 'Kategori', 'Beløp', 'Frekvens', 'Startmåned', 'Sluttmåned', 'Notat'];
  const lines = [header.join(';')];

  for (const item of items.filter((i) => !i.deleted)) {
    const base = [
      item.kind === 'income' ? 'Inntekt' : 'Utgift',
      ...(personMap ? [escapeCsvCell(item.personId ? (personMap.get(item.personId) ?? '') : '')] : []),
      escapeCsvCell(item.name),
      escapeCsvCell(item.categoryId ? (catMap.get(item.categoryId) ?? '') : ''),
      formatNorwegianCsvNumber(item.amount),
      item.recurrence === 'recurring' ? 'Fast' : 'Engangs',
      item.month,
      item.endMonth ?? '',
      escapeCsvCell(item.note)
    ];
    lines.push(base.join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function exportLoanScheduleToCsv(schedule: ScheduleRow[]): string {
  const header = ['Termin', 'Måned', 'Inngående saldo', 'Terminbeløp', 'Avdrag', 'Renter', 'Gebyr', 'Ekstra', 'Utgående saldo'];
  const lines = [header.join(';')];
  for (const r of schedule) {
    lines.push(
      [
        r.term,
        escapeCsvCell(formatMonthLabel(r.monthLabel)),
        formatNorwegianCsvNumber(r.openingBalance),
        formatNorwegianCsvNumber(r.payment),
        formatNorwegianCsvNumber(r.principalPaid),
        formatNorwegianCsvNumber(r.interestPaid),
        formatNorwegianCsvNumber(r.fee),
        formatNorwegianCsvNumber(r.extraPaid),
        formatNorwegianCsvNumber(r.closingBalance)
      ].join(';')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function parseAndValidateBackup(jsonText: string): GrunkrBackup {
  const parsed = JSON.parse(jsonText) as Partial<GrunkrBackup>;
  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'grunkr') {
    throw new Error('Filen ser ikke ut som en gyldig Grunkr-sikkerhetskopi.');
  }
  if (Array.isArray(parsed.planVersions)) {
    return {
      version: 3,
      app: 'grunkr',
      exportedAt: parsed.exportedAt ?? new Date().toISOString(),
      planVersions: parsed.planVersions
    };
  }
  if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.budgetItems)) {
    throw new Error('Sikkerhetskopien mangler påkrevde seksjoner.');
  }
  return {
    ...(parsed as GrunkrBackup),
    people: Array.isArray(parsed.people) ? parsed.people : [],
    sharedAccounts: Array.isArray(parsed.sharedAccounts) ? parsed.sharedAccounts : [],
    sharedExpenses: Array.isArray(parsed.sharedExpenses) ? parsed.sharedExpenses : []
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
