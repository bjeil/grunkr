import { describe, expect, it } from 'vitest';
import { calculateLoan, compareAnnuityVsSerial, compareLoanScenario } from '../src/lib/loan';

describe('loan calculations', () => {
  it('calculates standard monthly annuity payment accurately', () => {
    const res = calculateLoan({
      loanType: 'annuity',
      principal: 3_000_000,
      annualRate: 5,
      termYears: 25,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01'
    });

    // Standard formula: 3,000,000 * r * (1+r)^300 / ((1+r)^300 - 1) ≈ 17,537.70
    expect(res.firstPayment).toBeCloseTo(17537.7, 1);
    expect(res.lastPayment).toBeCloseTo(17537.7, 0);
    expect(res.actualTerms).toBe(300);
    expect(res.totalPrincipal).toBeCloseTo(3_000_000, 1);
    expect(res.schedule[res.schedule.length - 1].closingBalance).toBeCloseTo(0, 2);
    expect(res.effectiveAnnualRate).toBeCloseTo((Math.pow(1 + 0.05 / 12, 12) - 1) * 100, 2);
  });

  it('calculates serial loan with constant principal and decreasing payments', () => {
    const res = calculateLoan({
      loanType: 'serial',
      principal: 1_200_000,
      annualRate: 6,
      termYears: 10,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01'
    });

    expect(res.actualTerms).toBe(120);
    // Principal per term = 10,000; first interest = 1,200,000 * 0.005 = 6,000
    expect(res.firstPayment).toBeCloseTo(16000, 1);
    // Last interest = 10,000 * 0.005 = 50
    expect(res.lastPayment).toBeCloseTo(10050, 1);
    expect(res.firstPayment).toBeGreaterThan(res.lastPayment);
    expect(res.totalPrincipal).toBeCloseTo(1_200_000, 1);
  });

  it('handles zero-interest loans cleanly', () => {
    const res = calculateLoan({
      loanType: 'annuity',
      principal: 120_000,
      annualRate: 0,
      termYears: 1,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01'
    });

    expect(res.firstPayment).toBeCloseTo(10000, 2);
    expect(res.totalInterest).toBeCloseTo(0, 2);
    expect(res.effectiveAnnualRate).toBeCloseTo(0, 2);
  });

  it('includes term fees in effective annual rate and total cost', () => {
    const noFee = calculateLoan({
      loanType: 'annuity',
      principal: 1_000_000,
      annualRate: 5,
      termYears: 10,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01'
    });
    const withFee = calculateLoan({
      loanType: 'annuity',
      principal: 1_000_000,
      annualRate: 5,
      termYears: 10,
      paymentsPerYear: 12,
      termFee: 60,
      startMonth: '2026-01'
    });

    expect(withFee.totalFees).toBe(7200);
    expect(withFee.totalCost).toBeCloseTo(noFee.totalCost + 7200, 2);
    expect(withFee.effectiveAnnualRate).toBeGreaterThan(noFee.effectiveAnnualRate);
  });

  it('computes interest and time saved with extra monthly payments and lump sums', () => {
    const cmp = compareLoanScenario({
      loanType: 'annuity',
      principal: 2_500_000,
      annualRate: 5.5,
      termYears: 25,
      paymentsPerYear: 12,
      termFee: 50,
      startMonth: '2026-01',
      extraPayment: 2500
    });

    expect(cmp.interestSaved).toBeGreaterThan(100_000);
    expect(cmp.termsSaved).toBeGreaterThan(36);
    expect(cmp.totalSaved).toBeGreaterThan(cmp.interestSaved);

    const lump = compareLoanScenario({
      loanType: 'annuity',
      principal: 2_500_000,
      annualRate: 5.5,
      termYears: 25,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01',
      lumpSumAmount: 300_000,
      lumpSumTerm: 12
    });
    expect(lump.interestSaved).toBeGreaterThan(100_000);
    expect(lump.monthsSaved).toBeGreaterThan(24);
  });

  it('supports rate delta stress test showing increased total cost', () => {
    const cmp = compareLoanScenario({
      loanType: 'annuity',
      principal: 2_000_000,
      annualRate: 5,
      termYears: 20,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01',
      rateDelta: 1.5
    });

    expect(cmp.scenario.effectiveNominalRate).toBeCloseTo(6.5, 2);
    expect(cmp.totalSaved).toBeLessThan(0);
  });

  it('shows serial loan saves interest compared to annuity loan and aggregates yearly schedule', () => {
    const res = compareAnnuityVsSerial({
      loanType: 'annuity',
      principal: 3_000_000,
      annualRate: 5.2,
      termYears: 20,
      paymentsPerYear: 12,
      termFee: 0,
      startMonth: '2026-01'
    });

    expect(res.interestDiff).toBeGreaterThan(0);
    expect(res.annuity.yearlySchedule).toHaveLength(20);
    expect(res.annuity.yearlySchedule[19].closingBalance).toBeCloseTo(0, 2);
  });
});
