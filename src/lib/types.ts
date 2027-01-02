export type ItemKind = 'income' | 'expense';
export type Recurrence = 'recurring' | 'one_time';
export type LoanType = 'annuity' | 'serial';
export type PaymentsPerYear = 12 | 4 | 2 | 1;
export type ColorSchemePreference = 'system' | 'light' | 'dark';
export type AppTab = 'budget' | 'shared' | 'loan' | 'savings' | 'settings';
export type SplitType = 'even' | 'ownership' | 'percentage' | 'absolute';
export type VersionStatus = 'production' | 'draft' | 'archived';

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

export interface PlanSnapshot {
  people: Person[];
  sharedAccounts: SharedAccount[];
  sharedExpenses: SharedExpense[];
  categories: Category[];
  budgetItems: BudgetItem[];
}

export interface PlanVersion extends SyncMeta {
  versionNumber: number;
  name: string;
  description: string;
  status: VersionStatus;
  snapshot: PlanSnapshot;
  parentVersionId: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface KvEntry {
  key: string;
  value: unknown;
}

export interface PlanVersionRow {
  id: string;
  user_id: string;
  version_number: number;
  name: string;
  description: string;
  status: VersionStatus;
  snapshot: PlanSnapshot | null;
  parent_version_id: string | null;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export interface GrunkrBackup {
  version: 1 | 2 | 3;
  app: 'grunkr';
  exportedAt: string;
  planVersions?: PlanVersion[];
  // Legacy v1/v2 fields supported on import
  people?: Person[];
  sharedAccounts?: SharedAccount[];
  sharedExpenses?: SharedExpense[];
  categories?: Category[];
  budgetItems?: BudgetItem[];
}

export interface SyncState {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt: string | null;
  lastError: string | null;
  pendingPush: number;
}
