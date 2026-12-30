import type { NetWorthItem, NetWorthSnapshot } from './types';

export interface NetWorthBreakdown {
  category: string;
  amount: number;
  percentage: number;
}

export interface NetWorthSummary {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  debtRatio: number;
  assetsByCategory: NetWorthBreakdown[];
  liabilitiesByCategory: NetWorthBreakdown[];
}

function groupByCategory(items: NetWorthItem[], total: number): NetWorthBreakdown[] {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.category, (map.get(item.category) ?? 0) + Math.max(0, item.amount));
  }
  return Array.from(map.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: total > 0 ? (amount / total) * 100 : 0
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function computeNetWorthSummary(items: NetWorthItem[]): NetWorthSummary {
  const active = items.filter((i) => !i.deleted);
  const assets = active.filter((i) => i.kind === 'asset');
  const liabilities = active.filter((i) => i.kind === 'liability');

  const totalAssets = assets.reduce((s, i) => s + Math.max(0, i.amount), 0);
  const totalLiabilities = liabilities.reduce((s, i) => s + Math.max(0, i.amount), 0);
  const netWorth = totalAssets - totalLiabilities;
  const debtRatio = totalAssets > 0 ? (totalLiabilities / totalAssets) * 100 : totalLiabilities > 0 ? 100 : 0;

  return {
    totalAssets,
    totalLiabilities,
    netWorth,
    debtRatio,
    assetsByCategory: groupByCategory(assets, totalAssets),
    liabilitiesByCategory: groupByCategory(liabilities, totalLiabilities)
  };
}

export function sortSnapshots(snapshots: NetWorthSnapshot[]): NetWorthSnapshot[] {
  return snapshots
    .filter((s) => !s.deleted)
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month));
}
