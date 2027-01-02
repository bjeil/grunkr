import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  GitBranch,
  GitCompare,
  History,
  Plus,
  Rocket,
  Trash2
} from 'lucide-react';
import type { PlanVersion } from '../lib/types';
import { computePlanDiff } from '../lib/versionDiff';
import { formatIsoDateTime } from '../lib/format';
import { ModalDialog } from './ModalDialog';
import { VersionDiffDialog } from './VersionDiffDialog';

interface VersionBarProps {
  versions: PlanVersion[];
  activeVersion: PlanVersion;
  productionVersion: PlanVersion | null;
  month: string;
  onSelectVersion: (id: string) => void;
  onCreateDraft: (source: PlanVersion, name: string, description: string) => Promise<void>;
  onPublishDraft: (draftId: string, name: string, description: string) => Promise<void>;
  onDeleteVersion: (version: PlanVersion) => Promise<void>;
}

export function VersionBar({
  versions,
  activeVersion,
  productionVersion,
  month,
  onSelectVersion,
  onCreateDraft,
  onPublishDraft,
  onDeleteVersion
}: VersionBarProps) {
  const [newDraftOpen, setNewDraftOpen] = useState(false);
  const [newDraftSource, setNewDraftSource] = useState<PlanVersion | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');

  const [historyOpen, setHistoryOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffTarget, setDiffTarget] = useState<PlanVersion | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishName, setPublishName] = useState('');
  const [publishDesc, setPublishDesc] = useState('');

  const drafts = versions.filter((v) => v.status === 'draft');
  const archived = versions.filter((v) => v.status === 'archived');

  const compareTarget = diffTarget ?? activeVersion;
  const diff = useMemo(() => {
    if (!diffOpen && !publishOpen) return null;
    if (!productionVersion) return null;
    return computePlanDiff(productionVersion.snapshot, compareTarget.snapshot, month);
  }, [diffOpen, publishOpen, productionVersion, compareTarget, month]);

  const openNewDraft = (source: PlanVersion) => {
    setNewDraftSource(source);
    setDraftName(`Utkast fra v${source.versionNumber}`);
    setDraftDesc('');
    setNewDraftOpen(true);
  };

  const openDiff = (target: PlanVersion) => {
    setDiffTarget(target);
    setDiffOpen(true);
  };

  const openPublish = (draft: PlanVersion) => {
    setDiffOpen(false);
    setHistoryOpen(false);
    setDiffTarget(draft);
    setPublishName(draft.name);
    setPublishDesc(draft.description);
    setPublishOpen(true);
  };

  const handleConfirmDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const source = newDraftSource ?? productionVersion ?? activeVersion;
    if (!source) return;
    await onCreateDraft(source, draftName.trim() || 'Nytt utkast', draftDesc.trim());
    setNewDraftOpen(false);
  };

  const handleConfirmPublish = async () => {
    if (activeVersion.status !== 'draft') return;
    await onPublishDraft(activeVersion.id, publishName.trim() || activeVersion.name, publishDesc.trim());
    setPublishOpen(false);
  };

  return (
    <div className="version-wrap">
      <div className="version-bar" role="region" aria-label="Versjonskontroll">
        <div className="version-pills">
          {productionVersion && (
            <button
              type="button"
              className="version-pill"
              data-status="production"
              aria-pressed={activeVersion.id === productionVersion.id}
              onClick={() => onSelectVersion(productionVersion.id)}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              Produksjon v{productionVersion.versionNumber}
            </button>
          )}
          {drafts.map((d) => (
            <button
              key={d.id}
              type="button"
              className="version-pill"
              data-status="draft"
              aria-pressed={activeVersion.id === d.id}
              onClick={() => onSelectVersion(d.id)}
            >
              <GitBranch size={13} aria-hidden="true" />
              {d.name} (v{d.versionNumber})
            </button>
          ))}
          {activeVersion.status === 'archived' && (
            <button
              type="button"
              className="version-pill"
              data-status="archived"
              aria-pressed={true}
              onClick={() => onSelectVersion(activeVersion.id)}
            >
              <Archive size={13} aria-hidden="true" />
              Arkivert v{activeVersion.versionNumber}
            </button>
          )}
        </div>

        <div className="version-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openNewDraft(productionVersion ?? activeVersion)}
          >
            <Plus size={14} aria-hidden="true" />
            Nytt utkast
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setHistoryOpen(true)}
          >
            <History size={14} aria-hidden="true" />
            Historikk ({versions.length})
          </button>
        </div>
      </div>

      {activeVersion.status === 'draft' && (
        <div className="version-banner version-banner-draft" role="status">
          <div>
            <strong>Utkast: {activeVersion.name} (v{activeVersion.versionNumber})</strong>
            <span className="muted"> — endringer påvirker ikke produksjon før du publiserer.</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => openDiff(activeVersion)}>
              <GitCompare size={14} aria-hidden="true" />
              Sammenlign med produksjon
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openPublish(activeVersion)}>
              <Rocket size={14} aria-hidden="true" />
              Publiser til produksjon
            </button>
          </div>
        </div>
      )}

      {activeVersion.status === 'archived' && (
        <div className="version-banner version-banner-archived" role="status">
          <div>
            <strong>Arkivert versjon v{activeVersion.versionNumber}: {activeVersion.name}</strong>
            <span className="muted"> — skrivebeskyttet historikk.</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {productionVersion && (
              <button type="button" className="btn btn-sm" onClick={() => openDiff(activeVersion)}>
                <GitCompare size={14} aria-hidden="true" />
                Sammenlign med produksjon
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => openNewDraft(activeVersion)}>
              <GitBranch size={14} aria-hidden="true" />
              Opprett utkast fra denne
            </button>
            {productionVersion && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onSelectVersion(productionVersion.id)}>
                Tilbake til produksjon
              </button>
            )}
          </div>
        </div>
      )}

      {/* New Draft Dialog */}
      <ModalDialog
        open={newDraftOpen}
        onClose={() => setNewDraftOpen(false)}
        title="Opprett nytt utkast"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setNewDraftOpen(false)} autoFocus>
              Avbryt
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!draftName.trim()}
              onClick={(e) => void handleConfirmDraft(e)}
            >
              Opprett utkast
            </button>
          </>
        }
      >
        <form onSubmit={(e) => void handleConfirmDraft(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="card-meta">
            Lager en redigerbar kopi av{' '}
            <strong>
              v{(newDraftSource ?? productionVersion ?? activeVersion).versionNumber}{' '}
              ({(newDraftSource ?? productionVersion ?? activeVersion).name})
            </strong>{' '}
            med både Felles kontoer og alle personlige budsjetter.
          </p>
          <label className="field">
            <span className="field-label">Navn på utkast</span>
            <input
              type="text"
              className="input"
              placeholder="F.eks. Budsjett 2027 eller Ny strømavtale"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Beskrivelse (valgfritt)</span>
            <input
              type="text"
              className="input"
              placeholder="Hva tester du i dette utkastet?"
              value={draftDesc}
              onChange={(e) => setDraftDesc(e.target.value)}
            />
          </label>
        </form>
      </ModalDialog>

      {/* Publish Confirmation Dialog */}
      <ModalDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title={`Publiser «${activeVersion.name}» til produksjon?`}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setPublishOpen(false)} autoFocus>
              Avbryt
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handleConfirmPublish()}>
              <Rocket size={15} aria-hidden="true" />
              Bekreft publisering
            </button>
          </>
        }
      >
        <p className="card-meta">
          {productionVersion
            ? `Nåværende produksjon (v${productionVersion.versionNumber} – ${productionVersion.name}) blir arkivert i historikken, og dette utkastet blir ny produksjon.`
            : 'Dette utkastet blir satt som aktiv produksjon.'}
        </p>
        {diff && (
          <div className={diff.hasChanges ? 'callout-ok' : 'banner'}>
            {diff.hasChanges
              ? `${diff.totalChangesCount} endring${diff.totalChangesCount === 1 ? '' : 'er'} sammenlignet med produksjon.`
              : 'Ingen endringer oppdaget sammenlignet med produksjon.'}
          </div>
        )}
        <label className="field">
          <span className="field-label">Navn på publisert versjon</span>
          <input
            type="text"
            className="input"
            value={publishName}
            onChange={(e) => setPublishName(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Versjonsnotat (valgfritt)</span>
          <input
            type="text"
            className="input"
            placeholder="Kort oppsummering av hva som ble endret"
            value={publishDesc}
            onChange={(e) => setPublishDesc(e.target.value)}
          />
        </label>
      </ModalDialog>

      {/* Version History Dialog */}
      <ModalDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        wide
        title="Versjonshistorikk (Budsjett & Felles kontoer)"
        footer={
          <button type="button" className="btn" onClick={() => setHistoryOpen(false)} autoFocus>
            Lukk
          </button>
        }
      >
        <p className="card-meta">
          {drafts.length} aktive utkast · {archived.length} arkiverte versjoner.
        </p>
        <div className="history-list">
          {versions.map((v) => (
            <div key={v.id} className="history-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span
                    className={`badge ${
                      v.status === 'production'
                        ? 'badge-income'
                        : v.status === 'draft'
                          ? 'badge-onetime'
                          : 'badge-neutral'
                    }`}
                  >
                    {v.status === 'production' ? 'Produksjon' : v.status === 'draft' ? 'Utkast' : 'Arkivert'}
                  </span>
                  <strong>
                    v{v.versionNumber} · {v.name}
                  </strong>
                </div>
                <p className="muted" style={{ fontSize: '0.78rem', marginTop: 3 }}>
                  {v.description ? `${v.description} · ` : ''}
                  {v.status === 'production' && v.publishedAt
                    ? `Publisert ${formatIsoDateTime(v.publishedAt)}`
                    : v.status === 'archived' && v.archivedAt
                      ? `Arkivert ${formatIsoDateTime(v.archivedAt)}`
                      : `Oppdatert ${formatIsoDateTime(v.updatedAt)}`}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onSelectVersion(v.id);
                    setHistoryOpen(false);
                  }}
                >
                  Åpne
                </button>
                {v.status !== 'production' && productionVersion && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setHistoryOpen(false);
                      openDiff(v);
                    }}
                  >
                    Diff
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setHistoryOpen(false);
                    openNewDraft(v);
                  }}
                >
                  Nytt utkast
                </button>
                {v.status !== 'production' && (
                  <button
                    type="button"
                    className="btn-icon danger"
                    aria-label={`Slett versjon ${v.name}`}
                    onClick={() => void onDeleteVersion(v)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </ModalDialog>

      {/* Diff Modal */}
      <VersionDiffDialog
        open={diffOpen}
        onClose={() => setDiffOpen(false)}
        baseVersion={productionVersion}
        targetVersion={compareTarget}
        diff={diff}
        canPublish={compareTarget.status === 'draft' && compareTarget.id === activeVersion.id}
        onPublish={() => {
          setDiffOpen(false);
          openPublish(compareTarget);
        }}
      />
    </div>
  );
}
