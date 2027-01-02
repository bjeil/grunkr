import { useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  LogOut,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  BudgetItem,
  Category,
  ColorSchemePreference,
  ItemKind,
  Person,
  SyncState
} from '../lib/types';
import { CATEGORY_COLOR_PALETTE } from '../lib/defaults';
import { formatIsoDateTime } from '../lib/format';
import { createId } from '../lib/ids';
import { exportBudgetItemsToCsv, parseAndValidateBackup, triggerFileDownload } from '../lib/csv';
import { getSystemColorScheme } from '../lib/theme';
import { InlineTextCell } from '../components/InlineCells';
import { ModalDialog } from '../components/ModalDialog';

interface SettingsViewProps {
  userId: string;
  isCloudEnabled: boolean;
  isSignedIn: boolean;
  displayName: string;
  syncState: SyncState;
  localPendingMigrationCount: number;
  themePref: ColorSchemePreference;
  people: Person[];
  categories: Category[];
  budgetItems: BudgetItem[];
  readOnly?: boolean;
  onChangeTheme: (pref: ColorSchemePreference) => void;
  onSaveCategory: (cat: Category) => Promise<void>;
  onDeleteCategory: (cat: Category) => Promise<void>;
  onSignIn: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onMigrateLocal: () => Promise<void>;
  onExportBackup: () => Promise<string>;
  onImportBackup: (json: ReturnType<typeof parseAndValidateBackup>) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onClearAll: () => Promise<void>;
}

export function SettingsView({
  userId,
  isCloudEnabled,
  isSignedIn,
  displayName,
  syncState,
  localPendingMigrationCount,
  themePref,
  people,
  categories,
  budgetItems,
  readOnly = false,
  onChangeTheme,
  onSaveCategory,
  onDeleteCategory,
  onSignIn,
  onSignOut,
  onSyncNow,
  onMigrateLocal,
  onExportBackup,
  onImportBackup,
  onLoadSample,
  onClearAll
}: SettingsViewProps) {
  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState<ItemKind>('expense');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_PALETTE[0]);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [dataMessage, setDataMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const sysScheme = getSystemColorScheme();

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    await onSaveCategory({
      id: createId(),
      userId,
      name: trimmed,
      kind: newCatKind,
      color: newCatColor,
      sortOrder: categories.filter((c) => c.kind === newCatKind).length,
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });
    setNewCatName('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    const res = await onSignIn(identifier, password);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthError(res.error ?? 'Innlogging feilet.');
    } else {
      setPassword('');
    }
  };

  const handleJsonExport = async () => {
    const json = await onExportBackup();
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`grunkr-backup-${stamp}.json`, json, 'application/json');
    setDataMessage({ kind: 'ok', text: 'JSON-sikkerhetskopi lastet ned.' });
  };

  const handleJsonImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const backup = parseAndValidateBackup(text);
      await onImportBackup(backup);
      setDataMessage({ kind: 'ok', text: 'Sikkerhetskopi importert.' });
    } catch (err) {
      setDataMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Ugyldig backup-fil.' });
    }
    if (importRef.current) importRef.current.value = '';
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Innstillinger</h1>
          <p className="page-subtitle">Tilpass utseende, kategorier, sikkerhetskopi og Supabase-synkronisering.</p>
        </div>
      </div>

      <div className="settings-stack">
        {/* Theme */}
        <section className="card">
          <h2 className="card-title" style={{ marginBottom: 6 }}>Fargetema</h2>
          <p className="card-meta" style={{ marginBottom: 14 }}>
            Følger systeminnstillingen som standard. Nåværende systemtema: <strong>{sysScheme === 'dark' ? 'mørk' : 'lys'}</strong>.
          </p>
          <div className="segmented" role="group" aria-label="Velg fargetema">
            <button type="button" aria-pressed={themePref === 'system'} onClick={() => onChangeTheme('system')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Monitor size={14} aria-hidden="true" />
                System ({sysScheme === 'dark' ? 'mørk' : 'lys'})
              </span>
            </button>
            <button type="button" aria-pressed={themePref === 'light'} onClick={() => onChangeTheme('light')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sun size={14} aria-hidden="true" />
                Lys
              </span>
            </button>
            <button type="button" aria-pressed={themePref === 'dark'} onClick={() => onChangeTheme('dark')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Moon size={14} aria-hidden="true" />
                Mørk
              </span>
            </button>
          </div>
        </section>

        {/* Cloud Sync */}
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">
              {isCloudEnabled ? <Cloud size={18} aria-hidden="true" /> : <CloudOff size={18} aria-hidden="true" />}
              Skysynkronisering (Supabase)
            </h2>
            <span className="badge badge-neutral">
              {isSignedIn ? `Innlogget: ${displayName}` : 'Lokal modus'}
            </span>
          </div>

          {!isCloudEnabled ? (
            <p className="card-meta">
              Dette bygget kjører i ren <strong>lokal modus</strong> (IndexedDB i nettleseren, uten konto eller sky).
              For å aktivere synkronisering mot Supabase-skjemaet <code>grunkr</code>, sett{' '}
              <code>VITE_SUPABASE_URL</code> og <code>VITE_SUPABASE_ANON_KEY</code> ved byggetid.
            </p>
          ) : isSignedIn ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="card-meta">
                Status:{' '}
                <strong>
                  {syncState.status === 'syncing'
                    ? 'Synkroniserer…'
                    : syncState.status === 'offline'
                      ? 'Frakoblet'
                      : syncState.status === 'error'
                        ? 'Feil ved synk'
                        : 'Oppdatert'}
                </strong>
                {syncState.lastSyncAt ? ` · Sist synkronisert ${formatIsoDateTime(syncState.lastSyncAt)}` : ''}
                {syncState.pendingPush > 0 ? ` · ${syncState.pendingPush} lokale endringer i kø` : ''}
              </p>
              {syncState.lastError && <div className="callout-error">{syncState.lastError}</div>}

              {localPendingMigrationCount > 0 && (
                <div className="banner warn">
                  <span>
                    Du har <strong>{localPendingMigrationCount}</strong> lokale poster som ikke er overført til skykontoen ennå.
                  </span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void onMigrateLocal()}>
                    Flytt lokale data til skyen
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void onSyncNow()} disabled={syncState.status === 'syncing'}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Synk nå
                </button>
                <button type="button" className="btn btn-sm" onClick={() => void onSignOut()}>
                  <LogOut size={14} aria-hidden="true" />
                  Logg ut
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="card-meta">
                Logg inn for å synkronisere budsjetter, Felles kontoer og versjonshistorikk mot Supabase-skjemaet{' '}
                <code>grunkr</code> (sandbox). Du kan bruke full e-post eller kort brukernavn (<code>@grunkr.app</code>).
              </p>
              {authError && <div className="callout-error">{authError}</div>}
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">E-post eller brukernavn</span>
                  <input
                    type="text"
                    className="input"
                    autoComplete="username"
                    placeholder="bjorn_og_kristin"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Passord</span>
                  <input
                    type="password"
                    className="input"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </label>
              </div>
              <div>
                <button type="submit" className="btn btn-primary" disabled={authBusy}>
                  {authBusy ? 'Logger inn…' : 'Logg inn og synkroniser'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Category Manager */}
        <section className="card">
          <h2 className="card-title" style={{ marginBottom: 4 }}>Budsjettkategorier</h2>
          <p className="card-meta" style={{ marginBottom: 14 }}>
            {readOnly
              ? 'Arkivert versjon — kategoriene er skrivebeskyttet.'
              : 'Klikk på et navn for å endre det, eller velg ny farge.'}
          </p>

          <div className={readOnly ? 'readonly-zone' : undefined}>
            {!readOnly && (
              <form
                onSubmit={(e) => void handleAddCategory(e)}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}
              >
                <input
                  type="text"
                  className="input input-sm"
                  style={{ flex: '1 1 180px' }}
                  placeholder="Ny kategori"
                  aria-label="Navn på ny kategori"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <select
                  className="select select-sm"
                  style={{ width: 120 }}
                  aria-label="Type for ny kategori"
                  value={newCatKind}
                  onChange={(e) => setNewCatKind(e.target.value as ItemKind)}
                >
                  <option value="expense">Utgift</option>
                  <option value="income">Inntekt</option>
                </select>
                <input
                  type="color"
                  className="color-input-dot"
                  style={{ alignSelf: 'center', width: 32, height: 32 }}
                  aria-label="Farge for ny kategori"
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!newCatName.trim()}>
                  <Plus size={14} aria-hidden="true" />
                  Legg til
                </button>
              </form>
            )}

            <div>
              {categories.map((cat) => (
                <div key={cat.id} className="cat-manager-row">
                  <input
                    type="color"
                    className="color-input-dot"
                    disabled={readOnly}
                    aria-label={`Farge for ${cat.name}`}
                    value={cat.color}
                    onChange={(e) => {
                      if (!readOnly) void onSaveCategory({ ...cat, color: e.target.value });
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <InlineTextCell
                      value={cat.name}
                      ariaLabel={`Kategorinavn ${cat.name}`}
                      onCommit={(next) => {
                        if (!readOnly) void onSaveCategory({ ...cat, name: next });
                      }}
                    />
                    <span className={`badge ${cat.kind === 'income' ? 'badge-income' : 'badge-neutral'}`}>
                      {cat.kind === 'income' ? 'Inntekt' : 'Utgift'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-icon danger"
                    disabled={readOnly}
                    aria-label={`Slett kategori ${cat.name}`}
                    onClick={() => {
                      if (!readOnly) void onDeleteCategory(cat);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Data & Backup */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 className="card-title">Data &amp; sikkerhetskopi</h2>
            <p className="card-meta">Alle data ligger lokalt i nettleseren (IndexedDB). Ta gjerne en sikkerhetskopi nå og da.</p>
          </div>

          {dataMessage && (
            <div className={dataMessage.kind === 'ok' ? 'callout-ok' : 'callout-error'}>
              {dataMessage.text}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const csv = exportBudgetItemsToCsv(budgetItems, categories, people);
                triggerFileDownload(`grunkr-budsjett-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
                setDataMessage({ kind: 'ok', text: 'Budsjett eksportert som CSV.' });
              }}
            >
              <Download size={15} aria-hidden="true" />
              Eksporter budsjett (CSV)
            </button>
            <button type="button" className="btn" onClick={() => void handleJsonExport()}>
              <Download size={15} aria-hidden="true" />
              Eksporter sikkerhetskopi (JSON)
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void handleJsonImport(e.target.files?.[0])}
            />
            <button type="button" className="btn" onClick={() => importRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              Importer sikkerhetskopi
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await onLoadSample();
                setDataMessage({ kind: 'ok', text: 'Eksempeldata lagt inn.' });
              }}
            >
              <Sparkles size={14} aria-hidden="true" />
              Last inn eksempeldata
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmClearOpen(true)}>
              <Trash2 size={14} aria-hidden="true" />
              Nullstill alle data
            </button>
          </div>
        </section>

        {/* Version */}
        <section className="card" style={{ padding: '14px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.8rem' }} className="muted">
            <span>Grunkr v1.0.0 · Local-first PWA</span>
            <span className="text-mono">
              Bygget {formatIsoDateTime(__BUILD_TIME__)} · {__GIT_SHA__}
            </span>
          </div>
        </section>
      </div>

      <ModalDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Nullstille alle data?"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setConfirmClearOpen(false)} autoFocus>
              Avbryt
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await onClearAll();
                setConfirmClearOpen(false);
                setDataMessage({ kind: 'ok', text: 'Alle lokale data ble nullstilt.' });
              }}
            >
              Ja, slett alt
            </button>
          </>
        }
      >
        <p>
          Dette sletter alle lokale versjoner, budsjettposter og Felles kontoer for{' '}
          <strong>{displayName}</strong>. Ta gjerne en JSON-sikkerhetskopi først.
        </p>
      </ModalDialog>
    </>
  );
}
