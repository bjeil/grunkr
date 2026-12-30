const NB_MONTHS_LONG = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember'
];

const NB_MONTHS_SHORT = [
  'jan',
  'feb',
  'mar',
  'apr',
  'mai',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'des'
];

const nokWholeFormatter = new Intl.NumberFormat('nb-NO', {
  style: 'decimal',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0
});

const nokDecimalFormatter = new Intl.NumberFormat('nb-NO', {
  style: 'decimal',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2
});

export function formatNok(value: number, options?: { decimals?: boolean; showSign?: boolean }): string {
  const safe = Number.isFinite(value) ? value : 0;
  const normalized = Object.is(safe, -0) || Math.abs(safe) < 0.005 ? 0 : safe;
  const abs = Math.abs(normalized);
  const formatted = options?.decimals ? nokDecimalFormatter.format(abs) : nokWholeFormatter.format(Math.round(abs));
  const sign = normalized < 0 ? '−' : options?.showSign && normalized > 0 ? '+' : '';
  return `${sign}${formatted}\u00A0kr`;
}

export function formatNumber(value: number, maxDecimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('nb-NO', {
    maximumFractionDigits: maxDecimals,
    minimumFractionDigits: 0
  }).format(safe);
}

export function formatNokCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '−' : '';
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${new Intl.NumberFormat('nb-NO', { maximumFractionDigits: m >= 10 ? 1 : 2 }).format(m)} mill`;
  }
  if (abs >= 10_000) {
    return `${sign}${Math.round(abs / 1000)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatPercent(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat('nb-NO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(safe)}\u00A0%`;
}

/**
 * Parser norske og internasjonale tallformater, f.eks.:
 * "1 234,50", "1.234,50", "1,234.50", "-500", "−500,00 kr", "kr 12 000"
 */
export function parseNorwegianNumber(input: string): number | null {
  if (typeof input !== 'string') return null;
  let cleaned = input
    .trim()
    .replace(/kr/gi, '')
    .replace(/nok/gi, '')
    .replace(/\u2212/g, '-') // unicode minus
    .replace(/[\s\u00A0\u202F']/g, '');

  if (!cleaned) return null;

  // Handle trailing minus e.g. "500-"
  let negative = false;
  if (cleaned.endsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(0, -1);
  } else if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Norwegian: 1.234,56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US/UK: 1,234.56
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    // Only comma: treat as decimal unless exact thousands grouping like 1,000,000
    const parts = cleaned.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && !cleaned.includes('.'))) {
      // Could be 1,250 vs 1,25 — in Norwegian banking CSVs comma is almost always decimal.
      // Only strip as thousands if multiple commas exist.
      cleaned = parts.length > 2 ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  } else if (lastDot !== -1) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  const signed = negative ? -num : num;
  return Object.is(signed, -0) ? 0 : signed;
}

export function currentMonth(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = new Date(Date.UTC(y, m + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(month: string): string {
  if (!isValidMonth(month)) return month;
  const [yStr, mStr] = month.split('-');
  const name = NB_MONTHS_LONG[Number(mStr) - 1] ?? mStr;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${yStr}`;
}

export function formatMonthShort(month: string): string {
  if (!isValidMonth(month)) return month;
  const [yStr, mStr] = month.split('-');
  const name = NB_MONTHS_SHORT[Number(mStr) - 1] ?? mStr;
  return `${name} ${yStr.slice(2)}`;
}

export function monthRange(endMonth: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    result.push(shiftMonth(endMonth, -i));
  }
  return result;
}

export function formatDurationMonths(totalMonths: number): string {
  const rounded = Math.max(0, Math.round(totalMonths));
  const years = Math.floor(rounded / 12);
  const months = rounded % 12;
  if (years === 0 && months === 0) return '0 mnd';
  if (years === 0) return `${months} mnd`;
  if (months === 0) return `${years} år`;
  return `${years} år og ${months} mnd`;
}

export function formatIsoDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('nb-NO', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(d);
}
