import { describe, expect, it } from 'vitest';
import { calculateSavings, compareSavingsScenario } from '../src/lib/savings';

describe('Savings & Investment calculator', () => {
  it('computes compound interest accurately with monthly contributions', () => {
    const res = calculateSavings({
      initialAmount: 100000,
      monthlyContribution: 5000,
      annualReturnRate: 7,
      years: 10,
      inflationRate: 2.5
    });

    expect(res.totalContributed).toBe(100000 + 5000 * 12 * 10);
    expect(res.finalBalance).toBeGreaterThan(res.totalContributed);
    expect(res.totalReturn).toBeCloseTo(res.finalBalance - res.totalContributed, 2);
    expect(res.realFinalBalance).toBeLessThan(res.finalBalance);
    expect(res.monthlyFourPercentWithdrawal).toBeCloseTo((res.finalBalance * 0.04) / 12, 2);
    expect(res.yearlyRows).toHaveLength(10);
    expect(res.yearlyRows[9].balance).toBeCloseTo(res.finalBalance, 2);
  });

  it('handles zero return and zero inflation cleanly', () => {
    const res = calculateSavings({
      initialAmount: 50000,
      monthlyContribution: 2000,
      annualReturnRate: 0,
      years: 5,
      inflationRate: 0
    });

    expect(res.totalContributed).toBe(50000 + 2000 * 12 * 5);
    expect(res.totalReturn).toBe(0);
    expect(res.finalBalance).toBe(res.totalContributed);
    expect(res.realFinalBalance).toBe(res.finalBalance);
    expect(res.returnSharePercent).toBe(0);
  });

  it('compares what-if extraMonthly and returnDelta scenarios against baseline', () => {
    const cmp = compareSavingsScenario({
      initialAmount: 100000,
      monthlyContribution: 4000,
      annualReturnRate: 7,
      years: 15,
      inflationRate: 2,
      extraMonthly: 1500,
      returnDelta: 1
    });

    expect(cmp.extraContributed).toBe(1500 * 12 * 15);
    expect(cmp.extraReturn).toBeGreaterThan(0);
    expect(cmp.extraFinalBalance).toBeCloseTo(cmp.scenario.finalBalance - cmp.baseline.finalBalance, 2);
    expect(cmp.scenario.finalBalance).toBeGreaterThan(cmp.baseline.finalBalance);
  });
});
