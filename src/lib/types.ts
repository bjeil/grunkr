export type ItemKind = 'income' | 'expense';
export type Recurrence = 'recurring' | 'one_time';
export type LoanType = 'annuity' | 'serial';
export type PaymentsPerYear = 12 | 4 | 2 | 1;
export type NetWorthKind = 'asset' | 'liability';
export type ColorSchemePreference = 'system' | 'light' | 'dark';
export type AppTab = 'budget' | 'shared' | 'loan' | 'savings' | 'networth' | 'settings';
export type SplitType = 'even' | 'ownership' | 'percentage' | 'absolute';

export interface SyncMeta {
  id: string;
  userId: string;
  updatedAt: string;
  deleted: boolean;
  dirty: 0 | 1;
}

export interface Person extends SyncMeta {
  name: string;
  /** Vekt/andel brukt for «eierandel»-fordeling (f.eks. 4, 2, 3 eller 44.44, 22.22, 33.33). */
  ownershipShare: number;
  color: string;
  /** Hvilke felleskontoer som inkluderes i personens personlige budsjett. */
  includedSharedAccountIds: string[];
  sortOrder: number;
}

export interface SharedAccount extends SyncMeta {
  name: string;
  description: string;
  sortOrder: number;
}

export interface SharedExpense extends SyncMeta {
  accountId: string;
  name: string;
  /** Gruppe/seksjon i tabellen, f.eks. «Deles på eierandel», «60/40-deling», «Likedeling», «Kun BE». */
  groupLabel: string;
  /** Totalbeløp (kan være negativt/0 for justeringer i `absolute`-modus). */
  amount: number;
  splitType: SplitType;
  /** Deltakende personer for `even` og `ownership`. Tom liste = alle aktive personer. */
  participantIds: string[];
  /** Per-person vekter/prosenter (`percentage`) eller eksakte kronebeløp (`absolute`, kan være negative). */
  splitShares: Record<string, number>;
  note: string;
  sortOrder: number;
}

export interface Category extends SyncMeta {
  name: string;
  kind: ItemKind;
  color: string;
  sortOrder: number;
}

export interface MonthOverride {
  amount?: number;
  skipped?: boolean;
}

export interface BudgetItem extends SyncMeta {
  kind: ItemKind;
  name: string;
  categoryId: string | null;
  /** Eierskap til personlig budsjett (null = legacy/tilhører primærperson). */
  personId: string | null;
  amount: number;
  recurrence: Recurrence;
  /** YYYY-MM */
  month: string;
  /** Valgfri siste aktive måned for gjentakende poster (YYYY-MM) */
  endMonth: string | null;
  /** Per-måned overstyring for gjentakende poster */
  monthOverrides: Record<string, MonthOverride>;
  note: string;
}

export interface Loan extends SyncMeta {
  name: string;
  loanType: LoanType;
  principal: number;
  annualRate: number;
  termYears: number;
  paymentsPerYear: PaymentsPerYear;
  termFee: number;
  startMonth: string;
  extraPayment: number;
  lumpSumAmount: number;
  lumpSumTerm: number;
  rateDelta: number;
}

export interface SavingsGoal extends SyncMeta {
  name: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number;
  /** YYYY-MM-DD eller null */
  targetDate: string | null;
  color: string;
  note: string;
}

export interface NetWorthItem extends SyncMeta {
  kind: NetWorthKind;
  category: string;
  name: string;
  amount: number;
  note: string;
}

export interface NetWorthSnapshot extends SyncMeta {
  /** YYYY-MM */
  month: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

export interface KvEntry {
  key: string;
  value: unknown;
}

/** Supabase row types (snake_case) */
export interface PersonRow {
  id: string;
  user_id: string;
  name: string;
  ownership_share: number | string;
  color: string;
  included_shared_account_ids: string[] | null;
  sort_order: number;
  updated_at: string;
  deleted: boolean;
}

export interface SharedAccountRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  sort_order: number;
  updated_at: string;
  deleted: boolean;
}

export interface SharedExpenseRow {
  id: string;
  user_id: string;
  account_id: string;
  name: string;
  group_label: string;
  amount: number | string;
  split_type: SplitType;
  participant_ids: string[] | null;
  split_shares: Record<string, number> | null;
  note: string;
  sort_order: number;
  updated_at: string;
  deleted: boolean;
}

export interface CategoryRow {
  id: string;
  user_id: string;
  name: string;
  kind: ItemKind;
  color: string;
  sort_order: number;
  updated_at: string;
  deleted: boolean;
}

export interface BudgetItemRow {
  id: string;
  user_id: string;
  kind: ItemKind;
  name: string;
  category_id: string | null;
  person_id: string | null;
  amount: number | string;
  recurrence: Recurrence;
  month: string;
  end_month: string | null;
  month_overrides: Record<string, MonthOverride> | null;
  note: string;
  updated_at: string;
  deleted: boolean;
}

export interface LoanRow {
  id: string;
  user_id: string;
  name: string;
  loan_type: LoanType;
  principal: number | string;
  annual_rate: number | string;
  term_years: number | string;
  payments_per_year: PaymentsPerYear;
  term_fee: number | string;
  start_month: string;
  extra_payment: number | string;
  lump_sum_amount: number | string;
  lump_sum_term: number;
  rate_delta: number | string;
  updated_at: string;
  deleted: boolean;
}

export interface SavingsGoalRow {
  id: string;
  user_id: string;
  name: string;
  target_amount: number | string;
  current_amount: number | string;
  monthly_contribution: number | string;
  target_date: string | null;
  color: string;
  note: string;
  updated_at: string;
  deleted: boolean;
}

export interface NetWorthItemRow {
  id: string;
  user_id: string;
  kind: NetWorthKind;
  category: string;
  name: string;
  amount: number | string;
  note: string;
  updated_at: string;
  deleted: boolean;
}

export interface NetWorthSnapshotRow {
  id: string;
  user_id: string;
  month: string;
  total_assets: number | string;
  total_liabilities: number | string;
  net_worth: number | string;
  updated_at: string;
  deleted: boolean;
}

export interface GrunkrBackup {
  version: 1 | 2;
  app: 'grunkr';
  exportedAt: string;
  people?: Person[];
  sharedAccounts?: SharedAccount[];
  sharedExpenses?: SharedExpense[];
  categories: Category[];
  budgetItems: BudgetItem[];
  loans: Loan[];
  savingsGoals: SavingsGoal[];
  netWorthItems: NetWorthItem[];
  netWorthSnapshots: NetWorthSnapshot[];
}

export interface SyncState {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt: string | null;
  lastError: string | null;
  pendingPush: number;
}
