export interface SavingsCalcParams {
  initialAmount: number;
  monthlyContribution: number;
  annualReturnRate: number;
  years: number;
  inflationRate: number;
  extraMonthly?: number;
  returnDelta?: number;
}

export interface SavingsYearlyRow {
  year: number;
  yearContributed: number;
  yearReturn: number;
  totalContributed: number;
  totalReturn: number;
  balance: number;
  realBalance: number;
}

export interface SavingsCalcResult {
  finalBalance: number;
  totalContributed: number;
  totalReturn: number;
  returnSharePercent: number;
  realFinalBalance: number;
  monthlyFourPercentWithdrawal: number;
  yearlyRows: SavingsYearlyRow[];
}

export interface SavingsScenarioComparison {
  baseline: SavingsCalcResult;
  scenario: SavingsCalcResult;
  extraFinalBalance: number;
  extraReturn: number;
  extraContributed: number;
}

export function calculateSavings(params: SavingsCalcParams): SavingsCalcResult {
  const initialAmount = Math.max(0, Number.isFinite(params.initialAmount) ? params.initialAmount : 0);
  const monthly = Math.max(0, Number.isFinite(params.monthlyContribution) ? params.monthlyContribution : 0) +
    Math.max(0, Number.isFinite(params.extraMonthly ?? 0) ? (params.extraMonthly ?? 0) : 0);
  const effectiveAnnualRate = Math.max(
    -50,
    (Number.isFinite(params.annualReturnRate) ? params.annualReturnRate : 0) +
      (Number.isFinite(params.returnDelta ?? 0) ? (params.returnDelta ?? 0) : 0)
  );
  const years = Math.max(1, Math.min(60, Math.round(Number.isFinite(params.years) ? params.years : 1)));
  const inflationRate = Math.max(0, Number.isFinite(params.inflationRate) ? params.inflationRate : 0);

  const monthlyRate = effectiveAnnualRate / 100 / 12;
  let balance = initialAmount;
  let totalContributed = initialAmount;
  let totalReturn = 0;

  const yearlyRows: SavingsYearlyRow[] = [];

  for (let y = 1; y <= years; y++) {
    let yearContributed = 0;
    let yearReturn = 0;

    for (let m = 0; m < 12; m++) {
      const interest = balance * monthlyRate;
      balance += interest + monthly;
      yearReturn += interest;
      yearContributed += monthly;
    }

    totalContributed += yearContributed;
    totalReturn += yearReturn;
    const realBalance = balance / Math.pow(1 + inflationRate / 100, y);

    yearlyRows.push({
      year: y,
      yearContributed,
      yearReturn,
      totalContributed,
      totalReturn,
      balance,
      realBalance
    });
  }

  const finalBalance = balance;
  const realFinalBalance = yearlyRows[yearlyRows.length - 1]?.realBalance ?? finalBalance;
  const returnSharePercent = finalBalance > 0 ? Math.max(0, (totalReturn / finalBalance) * 100) : 0;
  const monthlyFourPercentWithdrawal = (finalBalance * 0.04) / 12;

  return {
    finalBalance,
    totalContributed,
    totalReturn,
    returnSharePercent,
    realFinalBalance,
    monthlyFourPercentWithdrawal,
    yearlyRows
  };
}

export function compareSavingsScenario(params: SavingsCalcParams): SavingsScenarioComparison {
  const baseline = calculateSavings({
    ...params,
    extraMonthly: 0,
    returnDelta: 0
  });
  const scenario = calculateSavings(params);
  return {
    baseline,
    scenario,
    extraFinalBalance: scenario.finalBalance - baseline.finalBalance,
    extraReturn: scenario.totalReturn - baseline.totalReturn,
    extraContributed: scenario.totalContributed - baseline.totalContributed
  };
}
