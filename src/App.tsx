import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, PiggyBank, Settings, TrendingUp, Wallet } from 'lucide-react';
import type {
  AppTab,
  BudgetItem,
  Category,
  ColorSchemePreference,
  Loan,
  NetWorthItem,
  NetWorthSnapshot,
  SavingsGoal,
  SyncState
} from './lib/types';
import {
  clearUserData,
  countLocalRecords,
  db,
  exportUserBackup,
  importUserBackup,
  loadSampleDataIntoDb,
  loadUserDataset,
  migrateLocalDataToUser,
  restoreEntity,
  saveEntity,
  seedDefaultCategoriesIfNeeded,
  softDeleteEntity,
  type UserDataset
} from './lib/db';
import { LOCAL_USER_ID, getDisplayName, getSessionUserId, login, logout, onAuthChange } from './lib/auth';
import { isCloudEnabled } from './lib/supabase';
import { syncManager } from './lib/sync';
import { currentMonth } from './lib/format';
import {
  applyColorScheme,
  getStoredColorScheme,
  setColorSchemePreference,
  subscribeColorScheme
} from './lib/theme';
import { BudgetView } from './features/BudgetView';
import { LoanView } from './features/LoanView';
import { SavingsView } from './features/SavingsView';
import { NetWorthView } from './features/NetWorthView';
import { SettingsView } from './features/SettingsView';
import { Toast, type ToastMessage } from './components/Toast';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Wallet }> = [
  { id: 'budget', label: 'Budsjett', icon: Wallet },
  { id: 'loan', label: 'Lån', icon: Calculator },
  { id: 'savings', label: 'Sparing', icon: PiggyBank },
  { id: 'networth', label: 'Formue', icon: TrendingUp },
  { id: 'settings', label: 'Innstillinger', icon: Settings }
];

const EMPTY_DATASET: UserDataset = {
  categories: [],
  budgetItems: [],
  loans: [],
  savingsGoals: [],
  netWorthItems: [],
  netWorthSnapshots: []
};

export function App() {
  const [tab, setTab] = useState<AppTab>('budget');
  const [month, setMonth] = useState<string>(() => currentMonth());
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('Lokal modus');
  const [dataset, setDataset] = useState<UserDataset>(EMPTY_DATASET);
  const [loading, setLoading] = useState(true);
  const [themePref, setThemePref] = useState<ColorSchemePreference>(() => getStoredColorScheme());
  const [syncState, setSyncState] = useState<SyncState>(() => syncManager.getState());
  const [localPendingMigrationCount, setLocalPendingMigrationCount] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);

  const activeUserId = authUserId ?? LOCAL_USER_ID;

  const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = ++toastIdRef.current;
    setToast({ id, text, actionLabel, onAction });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 5200);
  }, []);

  const refreshData = useCallback(async (uid: string) => {
    await seedDefaultCategoriesIfNeeded(uid);
    const data = await loadUserDataset(uid);
    setDataset(data);
    if (uid !== LOCAL_USER_ID) {
      const localCount = await countLocalRecords(LOCAL_USER_ID);
      setLocalPendingMigrationCount(localCount);
    } else {
      setLocalPendingMigrationCount(0);
    }
  }, []);

  // Theme initialization & cross-tab sync
  useEffect(() => {
    applyColorScheme(themePref);
    return subscribeColorScheme((next) => setThemePref(next));
  }, []);

  // Auth & SyncManager bootstrap
  useEffect(() => {
    let active = true;
    const unsubSync = syncManager.subscribe(setSyncState);

    const init = async () => {
      const uid = isCloudEnabled ? await getSessionUserId() : null;
      if (!active) return;
      setAuthUserId(uid);
      const name = await getDisplayName();
      if (active) setDisplayName(name);
      await refreshData(uid ?? LOCAL_USER_ID);
      if (active) setLoading(false);
      if (uid) {
        void syncManager.start(uid, () => void refreshData(uid));
      }
    };

    void init();

    const unsubAuth = onAuthChange((nextUid) => {
      setAuthUserId(nextUid);
      void getDisplayName().then(setDisplayName);
      void refreshData(nextUid ?? LOCAL_USER_ID);
      if (nextUid) {
        void syncManager.start(nextUid, () => void refreshData(nextUid));
      } else {
        syncManager.stop();
      }
    });

    return () => {
      active = false;
      unsubAuth();
      unsubSync();
      syncManager.stop();
    };
  }, [refreshData]);

  const handleChangeTheme = (pref: ColorSchemePreference) => {
    setThemePref(pref);
    setColorSchemePreference(pref);
  };

  // Budget handlers
  const handleSaveBudgetItem = async (item: BudgetItem) => {
    await saveEntity(db.budgetItems, item);
    await refreshData(activeUserId);
  };

  const handleBulkImportBudget = async (items: BudgetItem[]) => {
    const now = new Date().toISOString();
    await db.budgetItems.bulkPut(items.map((i) => ({ ...i, updatedAt: now, dirty: 1 as const })));
    await refreshData(activeUserId);
    showToast(`Importerte ${items.length} transaksjon${items.length === 1 ? '' : 'er'}.`);
  };

  const handleDeleteBudgetItem = async (item: BudgetItem) => {
    const prev = await softDeleteEntity(db.budgetItems, item.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast(`Slettet «${item.name}».`, 'Angre', () => {
        void restoreEntity(db.budgetItems, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  // Loan handlers
  const handleSaveLoan = async (loan: Loan) => {
    await saveEntity(db.loans, loan);
    await refreshData(activeUserId);
    showToast(`Lagret «${loan.name}».`);
  };

  const handleDeleteLoan = async (loan: Loan) => {
    const prev = await softDeleteEntity(db.loans, loan.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast(`Slettet lånet «${loan.name}».`, 'Angre', () => {
        void restoreEntity(db.loans, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  // Savings handlers
  const handleSaveGoal = async (goal: SavingsGoal) => {
    await saveEntity(db.savingsGoals, goal);
    await refreshData(activeUserId);
  };

  const handleDeleteGoal = async (goal: SavingsGoal) => {
    const prev = await softDeleteEntity(db.savingsGoals, goal.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast(`Slettet sparemål «${goal.name}».`, 'Angre', () => {
        void restoreEntity(db.savingsGoals, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  // Net worth handlers
  const handleSaveNetWorthItem = async (item: NetWorthItem) => {
    await saveEntity(db.netWorthItems, item);
    await refreshData(activeUserId);
  };

  const handleDeleteNetWorthItem = async (item: NetWorthItem) => {
    const prev = await softDeleteEntity(db.netWorthItems, item.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast(`Slettet «${item.name}».`, 'Angre', () => {
        void restoreEntity(db.netWorthItems, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  const handleSaveSnapshot = async (snapshot: NetWorthSnapshot) => {
    await saveEntity(db.netWorthSnapshots, snapshot);
    await refreshData(activeUserId);
    showToast(`Lagret månedspunkt for ${snapshot.month}.`);
  };

  const handleDeleteSnapshot = async (snapshot: NetWorthSnapshot) => {
    const prev = await softDeleteEntity(db.netWorthSnapshots, snapshot.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast('Månedspunkt slettet.', 'Angre', () => {
        void restoreEntity(db.netWorthSnapshots, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  // Category handlers
  const handleSaveCategory = async (cat: Category) => {
    await saveEntity(db.categories, cat);
    await refreshData(activeUserId);
  };

  const handleDeleteCategory = async (cat: Category) => {
    const prev = await softDeleteEntity(db.categories, cat.id);
    await refreshData(activeUserId);
    if (prev) {
      showToast(`Slettet kategori «${cat.name}».`, 'Angre', () => {
        void restoreEntity(db.categories, prev).then(() => refreshData(activeUserId));
      });
    }
  };

  const handleLoadSample = async () => {
    await loadSampleDataIntoDb(activeUserId, month);
    await refreshData(activeUserId);
    showToast('Eksempeldata lastet inn.');
  };

  const handleClearAll = async () => {
    await clearUserData(activeUserId);
    await refreshData(activeUserId);
  };

  const handleMigrateLocal = async () => {
    if (!authUserId) return;
    const count = await migrateLocalDataToUser(authUserId, LOCAL_USER_ID);
    await refreshData(authUserId);
    void syncManager.syncNow();
    showToast(`Flyttet ${count} lokale poster til skykontoen.`);
  };

  const statusDotClass = !isCloudEnabled || !authUserId
    ? ''
    : syncState.status === 'error'
      ? 'err'
      : syncState.status === 'offline' || syncState.status === 'syncing'
        ? 'warn'
        : 'ok';

  const statusLabel = !isCloudEnabled || !authUserId
    ? 'Lokal lagring'
    : syncState.status === 'syncing'
      ? 'Synkroniserer…'
      : syncState.status === 'offline'
        ? 'Frakoblet'
        : syncState.status === 'error'
          ? 'Synk-feil'
          : 'Synkronisert';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <button type="button" className="brand" onClick={() => setTab('budget')}>
            <img src="./icons/icon.svg" alt="" className="brand-mark" width="34" height="34" />
            <span className="brand-wordmark">
              <span className="brand-name">Grunkr</span>
              <span className="brand-sub">Budsjett &amp; penger</span>
            </span>
          </button>

          <nav className="desktop-nav" aria-label="Hovednavigasjon">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className="nav-btn"
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => setTab(id)}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>

          <div className="header-status">
            <button
              type="button"
              className="status-pill"
              onClick={() => setTab('settings')}
              title="Åpne lagrings- og synkroniseringsinnstillinger"
            >
              <span className={`status-dot ${statusDotClass}`} aria-hidden="true" />
              {statusLabel}
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        <PwaUpdateBanner />

        {loading ? (
          <div className="card empty-state" role="status">
            <p>Laster Grunkr…</p>
          </div>
        ) : tab === 'budget' ? (
          <BudgetView
            userId={activeUserId}
            month={month}
            onMonthChange={setMonth}
            categories={dataset.categories}
            items={dataset.budgetItems}
            onSaveItem={handleSaveBudgetItem}
            onBulkImport={handleBulkImportBudget}
            onDeleteItem={handleDeleteBudgetItem}
            onLoadSample={handleLoadSample}
          />
        ) : tab === 'loan' ? (
          <LoanView
            userId={activeUserId}
            loans={dataset.loans}
            categories={dataset.categories}
            onSaveLoan={handleSaveLoan}
            onDeleteLoan={handleDeleteLoan}
            onAddBudgetExpense={async (item) => {
              await handleSaveBudgetItem(item);
              showToast(`La til «${item.name}» i budsjettet.`);
            }}
          />
        ) : tab === 'savings' ? (
          <SavingsView
            userId={activeUserId}
            goals={dataset.savingsGoals}
            onSaveGoal={handleSaveGoal}
            onDeleteGoal={handleDeleteGoal}
          />
        ) : tab === 'networth' ? (
          <NetWorthView
            userId={activeUserId}
            items={dataset.netWorthItems}
            snapshots={dataset.netWorthSnapshots}
            loans={dataset.loans}
            onSaveItem={handleSaveNetWorthItem}
            onDeleteItem={handleDeleteNetWorthItem}
            onSaveSnapshot={handleSaveSnapshot}
            onDeleteSnapshot={handleDeleteSnapshot}
          />
        ) : (
          <SettingsView
            userId={activeUserId}
            isCloudEnabled={isCloudEnabled}
            isSignedIn={Boolean(authUserId)}
            displayName={displayName}
            syncState={syncState}
            localPendingMigrationCount={localPendingMigrationCount}
            themePref={themePref}
            categories={dataset.categories}
            budgetItems={dataset.budgetItems}
            onChangeTheme={handleChangeTheme}
            onSaveCategory={handleSaveCategory}
            onDeleteCategory={handleDeleteCategory}
            onSignIn={login}
            onSignOut={logout}
            onSyncNow={() => syncManager.syncNow()}
            onMigrateLocal={handleMigrateLocal}
            onExportBackup={async () => JSON.stringify(await exportUserBackup(activeUserId), null, 2)}
            onImportBackup={async (backup) => {
              await importUserBackup(activeUserId, backup);
              await refreshData(activeUserId);
            }}
            onLoadSample={handleLoadSample}
            onClearAll={handleClearAll}
          />
        )}
      </main>

      <nav className="mobile-nav" aria-label="Mobilnavigasjon">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="mobile-nav-btn"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label === 'Innstillinger' ? 'Mer' : label}</span>
          </button>
        ))}
      </nav>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
