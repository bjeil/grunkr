import type { LoanType, PaymentsPerYear } from './types';
import { currentMonth, isValidMonth, shiftMonth } from './format';

export interface LoanParams {
  loanType: LoanType;
  principal: number;
  annualRate: number;
  termYears: number;
  paymentsPerYear: PaymentsPerYear;
  termFee: number;
  startMonth: string;
  extraPayment?: number;
  lumpSumAmount?: number;
  lumpSumTerm?: number;
  rateDelta?: number;
}

export interface ScheduleRow {
  term: number;
  yearIndex: number;
  monthLabel: string;
  openingBalance: number;
  payment: number;
  principalPaid: number;
  interestPaid: number;
  fee: number;
  extraPaid: number;
  closingBalance: number;
}

export interface YearlyScheduleRow {
  yearIndex: number;
  calendarYear: string;
  terms: number;
  openingBalance: number;
  payment: number;
  principalPaid: number;
  interestPaid: number;
  fee: number;
  extraPaid: number;
  closingBalance: number;
}

export interface LoanResult {
  loanType: LoanType;
  effectiveNominalRate: number;
  firstPayment: number;
  lastPayment: number;
  averagePayment: number;
  totalPrincipal: number;
  totalInterest: number;
  totalFees: number;
  totalCost: number;
  actualTerms: number;
  actualMonths: number;
  effectiveAnnualRate: number;
  schedule: ScheduleRow[];
  yearlySchedule: YearlyScheduleRow[];
}

export interface LoanComparison {
  baseline: LoanResult;
  scenario: LoanResult;
  interestSaved: number;
  feesSaved: number;
  totalSaved: number;
  termsSaved: number;
  monthsSaved: number;
}

/**
 * Beregner effektiv årsrente via biseksjon på internrente (IRR) for kontantstrømmen.
 */
function solveEffectiveAnnualRate(
  principal: number,
  cashFlows: number[],
  paymentsPerYear: number
): number {
  if (principal <= 0 || cashFlows.length === 0) return 0;
  const totalOut = cashFlows.reduce((s, c) => s + c, 0);
  if (totalOut <= principal) return 0;

  const npv = (periodicRate: number): number => {
    let pv = 0;
    const base = 1 + periodicRate;
    let factor = base;
    for (let i = 0; i < cashFlows.length; i++) {
      pv += cashFlows[i] / factor;
      factor *= base;
    }
    return pv - principal;
  };

  let low = 0;
  let high = 1; // 100% per term
  while (npv(high) > 0 && high < 10) {
    high *= 2;
  }
  if (npv(high) > 0) return 0;

  for (let iter = 0; iter < 60; iter++) {
    const mid = (low + high) / 2;
    if (npv(mid) > 0) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const r = (low + high) / 2;
  return (Math.pow(1 + r, paymentsPerYear) - 1) * 100;
}

export function calculateLoan(params: LoanParams): LoanResult {
  const principal = Math.max(0, Number.isFinite(params.principal) ? params.principal : 0);
  const baseRate = Math.max(0, Number.isFinite(params.annualRate) ? params.annualRate : 0);
  const rateDelta = Number.isFinite(params.rateDelta ?? 0) ? (params.rateDelta ?? 0) : 0;
  const effectiveNominalRate = Math.max(0, baseRate + rateDelta);
  const paymentsPerYear = params.paymentsPerYear;
  const totalScheduledTerms = Math.max(1, Math.round(Math.max(0.25, params.termYears) * paymentsPerYear));
  const termFee = Math.max(0, Number.isFinite(params.termFee) ? params.termFee : 0);
  const extraPayment = Math.max(0, Number.isFinite(params.extraPayment ?? 0) ? (params.extraPayment ?? 0) : 0);
  const lumpSumAmount = Math.max(0, Number.isFinite(params.lumpSumAmount ?? 0) ? (params.lumpSumAmount ?? 0) : 0);
  const lumpSumTerm = Math.max(1, Math.round(params.lumpSumTerm ?? 1));
  const startMonth = isValidMonth(params.startMonth) ? params.startMonth : currentMonth();
  const monthsPerTerm = 12 / paymentsPerYear;

  if (principal <= 0) {
    return {
      loanType: params.loanType,
      effectiveNominalRate,
      firstPayment: 0,
      lastPayment: 0,
      averagePayment: 0,
      totalPrincipal: 0,
      totalInterest: 0,
      totalFees: 0,
      totalCost: 0,
      actualTerms: 0,
      actualMonths: 0,
      effectiveAnnualRate: 0,
      schedule: [],
      yearlySchedule: []
    };
  }

  const r = effectiveNominalRate / 100 / paymentsPerYear;

  let baseAnnuity = 0;
  if (params.loanType === 'annuity') {
    if (r === 0) {
      baseAnnuity = principal / totalScheduledTerms;
    } else {
      const pow = Math.pow(1 + r, totalScheduledTerms);
      baseAnnuity = (principal * r * pow) / (pow - 1);
    }
  }
  const fixedSerialPrincipal = principal / totalScheduledTerms;

  let balance = principal;
  let totalInterest = 0;
  let totalFees = 0;
  let totalPrincipalPaid = 0;
  const schedule: ScheduleRow[] = [];
  const cashFlows: number[] = [];

  for (let term = 1; term <= totalScheduledTerms && balance > 0.005; term++) {
    const openingBalance = balance;
    const interest = openingBalance * r;

    let scheduledPrincipal: number;
    if (params.loanType === 'annuity') {
      scheduledPrincipal = Math.max(0, baseAnnuity - interest);
    } else {
      scheduledPrincipal = fixedSerialPrincipal;
    }

    const extraThisTerm = extraPayment + (lumpSumAmount > 0 && term === lumpSumTerm ? lumpSumAmount : 0);
    let principalPaid = scheduledPrincipal + extraThisTerm;
    let actualExtra = extraThisTerm;

    if (principalPaid >= openingBalance || term === totalScheduledTerms) {
      principalPaid = openingBalance;
      actualExtra = Math.max(0, principalPaid - Math.min(scheduledPrincipal, openingBalance));
    }

    const fee = termFee;
    const payment = principalPaid + interest + fee;
    balance = Math.max(0, openingBalance - principalPaid);

    totalInterest += interest;
    totalFees += fee;
    totalPrincipalPaid += principalPaid;
    cashFlows.push(payment);

    schedule.push({
      term,
      yearIndex: Math.floor((term - 1) / paymentsPerYear) + 1,
      monthLabel: shiftMonth(startMonth, Math.round((term - 1) * monthsPerTerm)),
      openingBalance,
      payment,
      principalPaid,
      interestPaid: interest,
      fee,
      extraPaid: actualExtra,
      closingBalance: balance
    });
  }

  // Group into yearly rows
  const yearlyMap = new Map<number, YearlyScheduleRow>();
  for (const row of schedule) {
    const existing = yearlyMap.get(row.yearIndex);
    if (existing) {
      existing.terms += 1;
      existing.payment += row.payment;
      existing.principalPaid += row.principalPaid;
      existing.interestPaid += row.interestPaid;
      existing.fee += row.fee;
      existing.extraPaid += row.extraPaid;
      existing.closingBalance = row.closingBalance;
    } else {
      yearlyMap.set(row.yearIndex, {
        yearIndex: row.yearIndex,
        calendarYear: row.monthLabel.slice(0, 4),
        terms: 1,
        openingBalance: row.openingBalance,
        payment: row.payment,
        principalPaid: row.principalPaid,
        interestPaid: row.interestPaid,
        fee: row.fee,
        extraPaid: row.extraPaid,
        closingBalance: row.closingBalance
      });
    }
  }

  const totalCost = totalPrincipalPaid + totalInterest + totalFees;
  const firstPayment = schedule[0]?.payment ?? 0;
  const lastPayment = schedule[schedule.length - 1]?.payment ?? 0;
  const averagePayment = schedule.length > 0 ? totalCost / schedule.length : 0;
  const effectiveAnnualRate = solveEffectiveAnnualRate(principal, cashFlows, paymentsPerYear);

  return {
    loanType: params.loanType,
    effectiveNominalRate,
    firstPayment,
    lastPayment,
    averagePayment,
    totalPrincipal: totalPrincipalPaid,
    totalInterest,
    totalFees,
    totalCost,
    actualTerms: schedule.length,
    actualMonths: schedule.length * monthsPerTerm,
    effectiveAnnualRate,
    schedule,
    yearlySchedule: Array.from(yearlyMap.values())
  };
}

export function compareLoanScenario(params: LoanParams): LoanComparison {
  const baseline = calculateLoan({
    ...params,
    extraPayment: 0,
    lumpSumAmount: 0,
    rateDelta: 0
  });
  const scenario = calculateLoan(params);
  return {
    baseline,
    scenario,
    interestSaved: baseline.totalInterest - scenario.totalInterest,
    feesSaved: baseline.totalFees - scenario.totalFees,
    totalSaved: baseline.totalCost - scenario.totalCost,
    termsSaved: baseline.actualTerms - scenario.actualTerms,
    monthsSaved: baseline.actualMonths - scenario.actualMonths
  };
}

export function compareAnnuityVsSerial(params: LoanParams): {
  annuity: LoanResult;
  serial: LoanResult;
  interestDiff: number;
} {
  const annuity = calculateLoan({ ...params, loanType: 'annuity' });
  const serial = calculateLoan({ ...params, loanType: 'serial' });
  return {
    annuity,
    serial,
    interestDiff: annuity.totalInterest - serial.totalInterest
  };
}
