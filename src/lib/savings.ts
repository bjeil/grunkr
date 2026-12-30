import type { SavingsGoal } from './types';
import { currentMonth, shiftMonth } from './format';

export interface SavingsGoalProgress {
  remaining: number;
  percentage: number;
  isComplete: boolean;
  monthsToTarget: number | null;
  projectedMonth: string | null;
}

export function computeGoalProgress(
  goal: SavingsGoal,
  nowMonth: string = currentMonth()
): SavingsGoalProgress {
  const target = Math.max(0, goal.targetAmount);
  const current = Math.max(0, goal.currentAmount);
  const remaining = Math.max(0, target - current);
  const percentage = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  const isComplete = remaining <= 0 && target > 0;

  let monthsToTarget: number | null = null;
  let projectedMonth: string | null = null;

  if (isComplete) {
    monthsToTarget = 0;
    projectedMonth = nowMonth;
  } else if (goal.monthlyContribution > 0) {
    monthsToTarget = Math.ceil(remaining / goal.monthlyContribution);
    projectedMonth = shiftMonth(nowMonth, monthsToTarget);
  }

  return {
    remaining,
    percentage,
    isComplete,
    monthsToTarget,
    projectedMonth
  };
}

export interface SavingsSummary {
  totalSaved: number;
  totalTarget: number;
  totalMonthly: number;
  overallPercentage: number;
  completedCount: number;
}

export function computeSavingsSummary(goals: SavingsGoal[]): SavingsSummary {
  const active = goals.filter((g) => !g.deleted);
  const totalSaved = active.reduce((s, g) => s + Math.max(0, g.currentAmount), 0);
  const totalTarget = active.reduce((s, g) => s + Math.max(0, g.targetAmount), 0);
  const totalMonthly = active.reduce((s, g) => s + Math.max(0, g.monthlyContribution), 0);
  const completedCount = active.filter((g) => g.currentAmount >= g.targetAmount && g.targetAmount > 0).length;
  return {
    totalSaved,
    totalTarget,
    totalMonthly,
    overallPercentage: totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0,
    completedCount
  };
}
