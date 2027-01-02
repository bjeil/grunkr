import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { PlanVersion } from '../lib/types';
import type { PlanDiff } from '../lib/versionDiff';
import { formatNok } from '../lib/format';

interface VersionDiffDialogProps {
  open: boolean;
  onClose: () => void;
  baseVersion: PlanVersion | null;
  targetVersion: PlanVersion | null;
  diff: PlanDiff | null;
  canPublish?: boolean;
  onPublish?: () => void;
}

function formatDelta(val: number): string {
  if (Math.abs(val) < 0.5) return '0 kr';
  return formatNok(val, { showSign: true });
}

function kindBadge(kind: 'added' | 'removed' | 'modified') {
  if (kind === 'added') return <span className="diff-badge diff-added">+ Ny</span>;
  if (kind === 'removed') return <span className="diff-badge diff-removed">− Fjernet</span>;
  return <span className="diff-badge diff-modified">~ Endret</span>;
}

export function VersionDiffDialog({
  open,
  onClose,
  baseVersion,
  targetVersion,
  diff,
  canPublish,
  onPublish
}: VersionDiffDialogProps) {
  if (!open || !diff || !targetVersion) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      wide
      title={`Sammenligning: ${baseVersion ? `v${baseVersion.versionNumber} (${baseVersion.name})` : 'Tom'} → v${targetVersion.versionNumber} (${targetVersion.name})`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Lukk
          </button>
          {canPublish && onPublish && (
            <button type="button" className="btn btn-primary" onClick={onPublish}>
              <CheckCircle2 size={15} aria-hidden="true" />
              Publiser til produksjon
            </button>
          )}
        </>
      }
    >
      {!diff.hasChanges ? (
        <div className="callout-ok">
          Ingen endringer funnet mellom disse to versjonene.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Summary per person */}
          <section>
            <h2 className="diff-section-title">Påvirkning per person (månedlig)</h2>
            <div className="table-scroll" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th className="align-right">Felles kontoer</th>
                    <th className="align-right">Inntekter</th>
                    <th className="align-right">Egne utgifter</th>
                    <th className="align-right">Gjenstår</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.summaryByPerson.map((p) => (
                    <tr key={p.personId}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                          <span className="cat-dot" style={{ backgroundColor: p.color }} />
                          <strong>{p.name}</strong>
                        </span>
                      </td>
                      <td className="align-right text-mono">
                        <div>{formatNok(p.sharedBefore)} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" /> {formatNok(p.sharedAfter)}</div>
                        {Math.abs(p.sharedDelta) >= 0.5 && (
                          <div className={p.sharedDelta > 0 ? 'diff-text-neg' : 'diff-text-pos'} style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                            {formatDelta(p.sharedDelta)}
                          </div>
                        )}
                      </td>
                      <td className="align-right text-mono">
                        <div>{formatNok(p.incomeBefore)} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" /> {formatNok(p.incomeAfter)}</div>
                        {Math.abs(p.incomeDelta) >= 0.5 && (
                          <div className={p.incomeDelta > 0 ? 'diff-text-pos' : 'diff-text-neg'} style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                            {formatDelta(p.incomeDelta)}
                          </div>
                        )}
                      </td>
                      <td className="align-right text-mono">
                        <div>{formatNok(p.personalExpenseBefore)} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" /> {formatNok(p.personalExpenseAfter)}</div>
                        {Math.abs(p.personalExpenseDelta) >= 0.5 && (
                          <div className={p.personalExpenseDelta > 0 ? 'diff-text-neg' : 'diff-text-pos'} style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                            {formatDelta(p.personalExpenseDelta)}
                          </div>
                        )}
                      </td>
                      <td className="align-right text-mono">
                        <div><strong>{formatNok(p.balanceAfter)}</strong></div>
                        {Math.abs(p.balanceDelta) >= 0.5 && (
                          <div className={p.balanceDelta > 0 ? 'diff-text-pos' : 'diff-text-neg'} style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                            {formatDelta(p.balanceDelta)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="matrix-subtotal-row">
                    <td><strong>Sum felles kontoer</strong></td>
                    <td className="align-right text-mono" colSpan={4}>
                      {formatNok(diff.grandSharedBefore)} <ArrowRight size={11} style={{ verticalAlign: 'middle' }} aria-hidden="true" />{' '}
                      <strong>{formatNok(diff.grandSharedAfter)}</strong>
                      {Math.abs(diff.grandSharedDelta) >= 0.5 && (
                        <span className={diff.grandSharedDelta > 0 ? 'diff-text-neg' : 'diff-text-pos'} style={{ marginLeft: 8, fontWeight: 700 }}>
                          ({formatDelta(diff.grandSharedDelta)})
                        </span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* People & accounts changes */}
          {(diff.peopleChanges.length > 0 || diff.sharedAccountChanges.length > 0) && (
            <section>
              <h2 className="diff-section-title">Personer og felleskontoer</h2>
              <div className="diff-list">
                {diff.peopleChanges.map((c) => (
                  <div key={`p-${c.id}`} className={`diff-row diff-row-${c.kind}`}>
                    <div className="diff-row-head">
                      {kindBadge(c.kind)}
                      <strong>Person: {c.name}</strong>
                    </div>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>{c.details.join(' · ')}</span>
                  </div>
                ))}
                {diff.sharedAccountChanges.map((c) => (
                  <div key={`a-${c.id}`} className={`diff-row diff-row-${c.kind}`}>
                    <div className="diff-row-head">
                      {kindBadge(c.kind)}
                      <strong>
                        Konto:{' '}
                        {c.kind === 'modified' ? `${c.beforeName} → ${c.afterName}` : c.name}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Shared expense changes */}
          {diff.sharedExpenseChanges.length > 0 && (
            <section>
              <h2 className="diff-section-title">Endringer i Felles kontoer ({diff.sharedExpenseChanges.length})</h2>
              <div className="table-scroll" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Konto / Post</th>
                      <th className="align-right">Før → Etter</th>
                      {diff.displayPeople.map((p) => (
                        <th key={p.id} className="align-right">{p.name} Δ</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {diff.sharedExpenseChanges.map((item) => (
                      <tr key={item.id} className={`diff-tr-${item.kind}`}>
                        <td>{kindBadge(item.kind)}</td>
                        <td>
                          <div>
                            <strong style={{ fontSize: '0.84rem' }}>{item.name}</strong>{' '}
                            <span className="muted" style={{ fontSize: '0.76rem' }}>({item.accountName})</span>
                          </div>
                          {item.details.length > 0 && (
                            <div className="muted" style={{ fontSize: '0.75rem' }}>{item.details.join(' · ')}</div>
                          )}
                        </td>
                        <td className="align-right text-mono" style={{ whiteSpace: 'nowrap' }}>
                          {formatNok(item.beforeAmount)} → <strong>{formatNok(item.afterAmount)}</strong>
                          {Math.abs(item.amountDelta) >= 0.5 && (
                            <div className={item.amountDelta > 0 ? 'diff-text-neg' : 'diff-text-pos'} style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                              ({formatDelta(item.amountDelta)})
                            </div>
                          )}
                        </td>
                        {diff.displayPeople.map((p) => {
                          const delta = item.perPersonDeltas[p.id] ?? 0;
                          return (
                            <td
                              key={p.id}
                              className={`align-right text-mono ${
                                Math.abs(delta) < 0.5 ? 'muted' : delta > 0 ? 'diff-text-neg' : 'diff-text-pos'
                              }`}
                              style={{ fontWeight: Math.abs(delta) >= 0.5 ? 600 : 400, whiteSpace: 'nowrap' }}
                            >
                              {Math.abs(delta) < 0.5 ? '–' : formatDelta(delta)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Budget item changes */}
          {diff.budgetItemChanges.length > 0 && (
            <section>
              <h2 className="diff-section-title">Endringer i personlige budsjetter ({diff.budgetItemChanges.length})</h2>
              <div className="table-scroll" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Person</th>
                      <th>Post</th>
                      <th className="align-right">Før → Etter</th>
                      <th className="align-right">Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.budgetItemChanges.map((item) => (
                      <tr key={item.id} className={`diff-tr-${item.kind}`}>
                        <td>{kindBadge(item.kind)}</td>
                        <td><span className="badge badge-neutral">{item.personName}</span></td>
                        <td>
                          <div>
                            <strong style={{ fontSize: '0.84rem' }}>{item.name}</strong>{' '}
                            <span className="muted" style={{ fontSize: '0.75rem' }}>
                              ({item.itemKind === 'income' ? 'Inntekt' : 'Utgift'})
                            </span>
                          </div>
                          {item.details.length > 0 && (
                            <div className="muted" style={{ fontSize: '0.75rem' }}>{item.details.join(' · ')}</div>
                          )}
                        </td>
                        <td className="align-right text-mono" style={{ whiteSpace: 'nowrap' }}>
                          {formatNok(item.beforeAmount)} → <strong>{formatNok(item.afterAmount)}</strong>
                        </td>
                        <td
                          className={`align-right text-mono ${
                            Math.abs(item.amountDelta) < 0.5
                              ? 'muted'
                              : (item.itemKind === 'income' ? item.amountDelta > 0 : item.amountDelta < 0)
                                ? 'diff-text-pos'
                                : 'diff-text-neg'
                          }`}
                          style={{ fontWeight: 600, whiteSpace: 'nowrap' }}
                        >
                          {Math.abs(item.amountDelta) < 0.5 ? '–' : formatDelta(item.amountDelta)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </ModalDialog>
  );
}
