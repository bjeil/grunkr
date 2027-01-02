import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, PiggyBank, Settings, Users, Wallet } from 'lucide-react';
import type {
  AppTab,
  BudgetItem,
  Category,
  ColorSchemePreference,
  Person,
  PlanSnapshot,
  PlanVersion,
  SharedAccount,
  SharedExpense,
  SyncState
} from './lib/types';
import {
  applySampleSharedToSnapshot,
  applySampleToSnapshot,
  clearUserData,
  countLocalPlanVersions,
  createDraftFromVersion,
  ensureInitialProductionVersion,
  exportUserBackup,
  importUserBackup,
  loadPlanVersions,
  migrateLocalPlanVersionsToUser,
  publishDraftToProduction,
  restorePlanVersion,
  savePlanVersion,
  softDeletePlanVersion
} from './lib/db';
import { LOCAL_USER_ID, getDisplayName, getSessionUserId, login, logout, onAuthChange } from './lib/auth';
import { isCloudEnabled } from './lib/supabase';
import { syncManager } from './lib/sync';
import { resolveProductionVersion } from './lib/versionDiff';
import { currentMonth } from './lib/format';
import {
  applyColorScheme,
  getStoredColorScheme,
  setColorSchemePreference,
  subscribeColorScheme
} from './lib/theme';
import { LoginView } from './features/LoginView';
import { BudgetView } from './features/BudgetView';
import { SharedAccountsView } from './features/SharedAccountsView';
import { LoanView } from './features/LoanView';
import { SavingsView } from './features/SavingsView';
import { SettingsView } from './features/SettingsView';
import { VersionBar } from './components/VersionBar';
import { Toast, type ToastMessage } from './components/Toast';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';

const NAV_ITEMS: Array<{ id: AppTab; label: string; mobileLabel: string; icon: typeof Wallet }> = [
  { id: 'budget', label: 'Budsjett', mobileLabel: 'Budsjett', icon: Wallet },
  { id: 'shared', label: 'Felles kontoer', mobileLabel: 'Felles', icon: Users },
  { id: 'loan', label: 'Lån', mobileLabel: 'Lån', icon: Calculator },
  { id: 'savings', label: 'Sparing', mobileLabel: 'Sparing', icon: PiggyBank },
  { id: 'settings', label: 'Innstillinger', mobileLabel: 'Mer', icon: Settings }
];

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...list, item];
  const copy = list.slice();
  copy[idx] = item;
  return copy;
}

export function App() {
  const [tab, setTab] = useState<AppTab>('budget');
  const [month, setMonth] = useState<string>(() => currentMonth());
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [localBypass, setLocalBypass] = useState(false);
  const [displayName, setDisplayName] = useState('Lokal modus');
  const [versions, setVersions] = useState<PlanVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [themePref, setThemePref] = useState<ColorSchemePreference>(() => getStoredColorScheme());
  const [syncState, setSyncState] = useState<SyncState>(() => syncManager.getState());
  const [localPendingMigrationCount, setLocalPendingMigrationCount] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const initializedPersonRef = useRef(false);

  const activeUserId = authUserId ?? LOCAL_USER_ID;

  const productionVersion = useMemo(() => resolveProductionVersion(versions), [versions]);
  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) ?? productionVersion ?? versions[0] ?? null,
    [versions, activeVersionId, productionVersion]
  );

  const snapshot: PlanSnapshot = activeVersion?.snapshot ?? {
    people: [],
    sharedAccounts: [],
    sharedExpenses: [],
    categories: [],
    budgetItems: []
  };
  const isReadOnly = activeVersion?.status === 'archived';

  const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = ++toastIdRef.current;
    setToast({ id, text, actionLabel, onAction });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 5200);
  }, []);

  const applyVersionsToState = useCallback((list: PlanVersion[], preferredId?: string | null) => {
    setVersions(list);
    setActiveVersionId((prev) => {
      const target = preferredId !== undefined ? preferredId : prev;
      if (target && list.some((v) => v.id === target)) return target;
      return resolveProductionVersion(list)?.id ?? list[0]?.id ?? null;
    });

    const resolved =
      (preferredId ? list.find((v) => v.id === preferredId) : null) ??
      resolveProductionVersion(list) ??
      list[0] ??
      null;
    const activePeople = resolved?.snapshot.people.filter((p) => !p.deleted) ?? [];
    setSelectedPersonId((prev) => {
      if (prev && activePeople.some((p) => p.id === prev)) return prev;
      if (prev === null && initializedPersonRef.current) return null;
      initializedPersonRef.current = true;
      return activePeople[0]?.id ?? null;
    });
  }, []);

  const refreshFromDb = useCallback(
    async (uid: string, ensureInitial = true, preferredVersionId?: string | null) => {
      const list = ensureInitial ? await ensureInitialProductionVersion(uid) : await loadPlanVersions(uid);
      applyVersionsToState(list, preferredVersionId);

      if (uid !== LOCAL_USER_ID) {
        const localCount = await countLocalPlanVersions(LOCAL_USER_ID);
        setLocalPendingMigrationCount(localCount);
      } else {
        setLocalPendingMigrationCount(0);
      }
    },
    [applyVersionsToState]
  );

  const bootstrapUser = useCallback(
    async (uid: string | null) => {
      if (uid) {
        // Pull cloud versions BEFORE creating an initial local v1 so a second device won't shadow cloud prod.
        await syncManager.start(uid, () => void refreshFromDb(uid, false));
        await refreshFromDb(uid, true);
        void syncManager.syncNow();
      } else {
        syncManager.stop();
        await refreshFromDb(LOCAL_USER_ID, true);
      }
    },
    [refreshFromDb]
  );

  useEffect(() => {
    applyColorScheme(themePref);
    return subscribeColorScheme((next) => setThemePref(next));
  }, []);

  useEffect(() => {
    let active = true;
    const unsubSync = syncManager.subscribe(setSyncState);

    const init = async () => {
      const uid = isCloudEnabled ? await getSessionUserId() : null;
      if (!active) return;
      setAuthUserId(uid);
      const name = await getDisplayName();
      if (active) setDisplayName(name);
      setAuthChecked(true);

      if (uid || !isCloudEnabled) {
        await bootstrapUser(uid);
      } else {
        await refreshFromDb(LOCAL_USER_ID, true);
      }
      if (active) setLoading(false);
    };

    void init();

    const unsubAuth = onAuthChange((nextUid) => {
      setAuthUserId(nextUid);
      if (nextUid) setLocalBypass(false);
      void getDisplayName().then(setDisplayName);
      void bootstrapUser(nextUid);
    });

    return () => {
      active = false;
      unsubAuth();
      unsubSync();
      syncManager.stop();
    };
  }, [bootstrapUser, refreshFromDb]);

  const handleChangeTheme = (pref: ColorSchemePreference) => {
    setThemePref(pref);
    setColorSchemePreference(pref);
  };

  const updateActiveSnapshot = useCallback(
    async (updater: (current: PlanSnapshot) => PlanSnapshot): Promise<PlanVersion | null> => {
      if (!activeVersion) return null;
      if (activeVersion.status === 'archived') {
        showToast('Arkiverte versjoner er skrivebeskyttet. Opprett et utkast for å gjøre endringer.');
        return null;
      }
      const nextSnapshot = updater(activeVersion.snapshot);
      const saved = await savePlanVersion({ ...activeVersion, snapshot: nextSnapshot });
      setVersions((prev) => upsertById(prev, saved));
      return saved;
    },
    [activeVersion, showToast]
  );

  // Version control handlers
  const handleCreateDraft = async (source: PlanVersion, name: string, description: string) => {
    const draft = await createDraftFromVersion(activeUserId, source, name, description);
    await refreshFromDb(activeUserId, false, draft.id);
    showToast(`Opprettet utkast «${draft.name}» (v${draft.versionNumber}).`);
  };

  const handlePublishDraft = async (draftId: string, name: string, description: string) => {
    const published = await publishDraftToProduction(activeUserId, draftId, { name, description });
    if (published) {
      await refreshFromDb(activeUserId, false, published.id);
      showToast(`Publiserte «${published.name}» (v${published.versionNumber}) til produksjon.`);
    }
  };

  const handleDeleteVersion = async (version: PlanVersion) => {
    const prev = await softDeletePlanVersion(version.id);
    if (!prev) return;
    await refreshFromDb(activeUserId, false, activeVersionId === version.id ? null : activeVersionId);
    showToast(`Slettet versjon «${version.name}».`, 'Angre', () => {
      void restorePlanVersion(prev).then(() => refreshFromDb(activeUserId, false, prev.id));
    });
  };

  // People handlers (stored inside active version snapshot)
  const handleSavePerson = async (person: Person) => {
    await updateActiveSnapshot((snap) => ({
      ...snap,
      people: upsertById(snap.people, person)
    }));
  };

  const handleDeletePerson = async (person: Person) => {
    const prevPeople = snapshot.people;
    const ok = await updateActiveSnapshot((snap) => ({
      ...snap,
      people: snap.people.filter((p) => p.id !== person.id)
    }));
    if (ok) {
      setSelectedPersonId((prev) => (prev === person.id ? null : prev));
      showToast(`Slettet person «${person.name}».`, 'Angre', () => {
        void updateActiveSnapshot((snap) => ({ ...snap, people: prevPeople }));
      });
    }
  };

  // Shared accounts & expenses handlers
  const handleSaveSharedAccount = async (account: SharedAccount) => {
    await updateActiveSnapshot((snap) => ({
      ...snap,
      sharedAccounts: upsertById(snap.sharedAccounts, account)
    }));
  };

  const handleDeleteSharedAccount = async (account: SharedAccount) => {
    const prevAccounts = snapshot.sharedAccounts;
    const prevExpenses = snapshot.sharedExpenses;
    const ok = await updateActiveSnapshot((snap) => ({
      ...snap,
      sharedAccounts: snap.sharedAccounts.filter((a) => a.id !== account.id),
      sharedExpenses: snap.sharedExpenses.filter((e) => e.accountId !== account.id)
    }));
    if (ok) {
      showToast(`Slettet felleskonto «${account.name}».`, 'Angre', () => {
        void updateActiveSnapshot((snap) => ({
          ...snap,
          sharedAccounts: prevAccounts,
          sharedExpenses: prevExpenses
        }));
      });
    }
  };

  const handleSaveSharedExpense = async (expense: SharedExpense) => {
    await updateActiveSnapshot((snap) => ({
      ...snap,
      sharedExpenses: upsertById(snap.sharedExpenses, expense)
    }));
  };

  const handleDeleteSharedExpense = async (expense: SharedExpense) => {
    const prevExpenses = snapshot.sharedExpenses;
    const ok = await updateActiveSnapshot((snap) => ({
      ...snap,
      sharedExpenses: snap.sharedExpenses.filter((e) => e.id !== expense.id)
    }));
    if (ok) {
      showToast(`Slettet fellesutgift «${expense.name}».`, 'Angre', () => {
        void updateActiveSnapshot((snap) => ({ ...snap, sharedExpenses: prevExpenses }));
      });
    }
  };

  // Budget item handlers
  const handleSaveBudgetItem = async (item: BudgetItem) => {
    await updateActiveSnapshot((snap) => ({
      ...snap,
      budgetItems: upsertById(snap.budgetItems, item)
    }));
  };

  const handleBulkImportBudget = async (items: BudgetItem[]) => {
    const ok = await updateActiveSnapshot((snap) => {
      let next = snap.budgetItems;
      for (const item of items) {
        next = upsertById(next, item);
      }
      return { ...snap, budgetItems: next };
    });
    if (ok) {
      showToast(`Importerte ${items.length} transaksjon${items.length === 1 ? '' : 'er'}.`);
    }
  };

  const handleDeleteBudgetItem = async (item: BudgetItem) => {
    const prevItems = snapshot.budgetItems;
    const ok = await updateActiveSnapshot((snap) => ({
      ...snap,
      budgetItems: snap.budgetItems.filter((i) => i.id !== item.id)
    }));
    if (ok) {
      showToast(`Slettet «${item.name}».`, 'Angre', () => {
        void updateActiveSnapshot((snap) => ({ ...snap, budgetItems: prevItems }));
      });
    }
  };

  // Category handlers
  const handleSaveCategory = async (cat: Category) => {
    await updateActiveSnapshot((snap) => ({
      ...snap,
      categories: upsertById(snap.categories, cat)
    }));
  };

  const handleDeleteCategory = async (cat: Category) => {
    const prevCats = snapshot.categories;
    const ok = await updateActiveSnapshot((snap) => ({
      ...snap,
      categories: snap.categories.filter((c) => c.id !== cat.id)
    }));
    if (ok) {
      showToast(`Slettet kategori «${cat.name}».`, 'Angre', () => {
        void updateActiveSnapshot((snap) => ({ ...snap, categories: prevCats }));
      });
    }
  };

  const handleLoadSample = async () => {
    const saved = await updateActiveSnapshot((snap) => applySampleToSnapshot(snap, activeUserId, month));
    if (saved) {
      const firstPerson = saved.snapshot.people[0]?.id ?? null;
      if (firstPerson) setSelectedPersonId(firstPerson);
      showToast('Eksempeldata lastet inn (BE, KL, AME, FELLES BOLIG & FELLES BK).');
    }
  };

  const handleLoadSampleShared = async () => {
    const saved = await updateActiveSnapshot((snap) => applySampleSharedToSnapshot(snap, activeUserId));
    if (saved) {
      const firstPerson = saved.snapshot.people[0]?.id ?? null;
      if (firstPerson) setSelectedPersonId(firstPerson);
      showToast('Eksempeloppsett for Felles kontoer lastet inn.');
    }
  };

  const handleClearAll = async () => {
    await clearUserData(activeUserId);
    initializedPersonRef.current = false;
    await refreshFromDb(activeUserId, true, null);
  };

  const handleMigrateLocal = async () => {
    if (!authUserId) return;
    const count = await migrateLocalPlanVersionsToUser(authUserId, LOCAL_USER_ID);
    await refreshFromDb(authUserId, false);
    void syncManager.syncNow();
    showToast(`Flyttet ${count} lokale versjon${count === 1 ? '' : 'er'} til skykontoen.`);
  };

  const handleLogout = async () => {
    await logout();
    syncManager.stop();
    setAuthUserId(null);
    setLocalBypass(false);
    setDisplayName('Lokal modus');
    initializedPersonRef.current = false;
  };

  const versionBar = activeVersion ? (
    <VersionBar
      versions={versions}
      activeVersion={activeVersion}
      productionVersion={productionVersion}
      month={month}
      onSelectVersion={(id) => {
        setActiveVersionId(id);
        const picked = versions.find((v) => v.id === id);
        if (picked && selectedPersonId && !picked.snapshot.people.some((p) => p.id === selectedPersonId)) {
          setSelectedPersonId(picked.snapshot.people[0]?.id ?? null);
        }
      }}
      onCreateDraft={handleCreateDraft}
      onPublishDraft={handlePublishDraft}
      onDeleteVersion={handleDeleteVersion}
    />
  ) : null;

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

  // Gate behind LoginView when cloud auth is enabled and user has not signed in or bypassed to local mode
  if (isCloudEnabled && authChecked && !authUserId && !localBypass) {
    return (
      <LoginView
        onSuccess={() => {
          setLocalBypass(false);
        }}
        onContinueLocal={() => {
          setLocalBypass(true);
          void refreshFromDb(LOCAL_USER_ID, true);
        }}
      />
    );
  }

  const activePeople = snapshot.people.filter((p) => !p.deleted);
  const activeAccounts = snapshot.sharedAccounts.filter((a) => !a.deleted);
  const activeExpenses = snapshot.sharedExpenses.filter((e) => !e.deleted);
  const activeCategories = snapshot.categories.filter((c) => !c.deleted);
  const activeItems = snapshot.budgetItems.filter((i) => !i.deleted);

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
            people={activePeople}
            selectedPersonId={selectedPersonId}
            onSelectPerson={setSelectedPersonId}
            onSavePerson={handleSavePerson}
            sharedAccounts={activeAccounts}
            sharedExpenses={activeExpenses}
            onOpenSharedAccounts={() => setTab('shared')}
            categories={activeCategories}
            items={activeItems}
            onSaveItem={handleSaveBudgetItem}
            onBulkImport={handleBulkImportBudget}
            onDeleteItem={handleDeleteBudgetItem}
            onLoadSample={handleLoadSample}
            versionBar={versionBar}
            readOnly={isReadOnly}
          />
        ) : tab === 'shared' ? (
          <SharedAccountsView
            userId={activeUserId}
            people={activePeople}
            sharedAccounts={activeAccounts}
            sharedExpenses={activeExpenses}
            versionBar={versionBar}
            readOnly={isReadOnly}
            onSavePerson={handleSavePerson}
            onDeletePerson={handleDeletePerson}
            onSaveAccount={handleSaveSharedAccount}
            onDeleteAccount={handleDeleteSharedAccount}
            onSaveExpense={handleSaveSharedExpense}
            onDeleteExpense={handleDeleteSharedExpense}
            onLoadSampleShared={handleLoadSampleShared}
            onOpenPersonBudget={(personId) => {
              setSelectedPersonId(personId);
              setTab('budget');
            }}
          />
        ) : tab === 'loan' ? (
          <LoanView />
        ) : tab === 'savings' ? (
          <SavingsView />
        ) : (
          <SettingsView
            userId={activeUserId}
            isCloudEnabled={isCloudEnabled}
            isSignedIn={Boolean(authUserId)}
            displayName={displayName}
            syncState={syncState}
            localPendingMigrationCount={localPendingMigrationCount}
            themePref={themePref}
            people={activePeople}
            categories={activeCategories}
            budgetItems={activeItems}
            readOnly={isReadOnly}
            onChangeTheme={handleChangeTheme}
            onSaveCategory={handleSaveCategory}
            onDeleteCategory={handleDeleteCategory}
            onSignIn={login}
            onSignOut={handleLogout}
            onSyncNow={() => syncManager.syncNow()}
            onMigrateLocal={handleMigrateLocal}
            onExportBackup={async () => JSON.stringify(await exportUserBackup(activeUserId), null, 2)}
            onImportBackup={async (backup) => {
              await importUserBackup(activeUserId, backup);
              await refreshFromDb(activeUserId, false);
            }}
            onLoadSample={handleLoadSample}
            onClearAll={handleClearAll}
          />
        )}
      </main>

      <nav className="mobile-nav" aria-label="Mobilnavigasjon">
        {NAV_ITEMS.map(({ id, mobileLabel, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="mobile-nav-btn"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{mobileLabel}</span>
          </button>
        ))}
      </nav>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
