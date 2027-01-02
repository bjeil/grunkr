import type { CategoryTotal, TrendPoint } from '../lib/budget';
import type { YearlyScheduleRow } from '../lib/loan';
import type { SavingsYearlyRow } from '../lib/savings';
import { formatMonthShort, formatNok, formatNokCompact } from '../lib/format';

export function CategoryBarChart({
  data,
  emptyText = 'Ingen utgifter å vise denne måneden.'
}: {
  data: CategoryTotal[];
  emptyText?: string;
}) {
  if (data.length === 0) {
    return <p className="card-meta">{emptyText}</p>;
  }
  const max = Math.max(...data.map((d) => d.amount), 1);
  return (
    <div className="bar-list" role="list" aria-label="Utgifter per kategori">
      {data.map((row) => (
        <div key={row.categoryId ?? row.name} className="bar-row" role="listitem">
          <div className="bar-row-top">
            <span className="bar-row-name">
              <span className="cat-dot" style={{ backgroundColor: row.color }} />
              {row.name}
            </span>
            <span className="bar-row-val">
              {formatNok(row.amount)}
              <span className="bar-row-pct">{Math.round(row.percentage)} %</span>
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${Math.max(2, (row.amount / max) * 100)}%`,
                backgroundColor: row.color
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MonthlyTrendChart({ data }: { data: TrendPoint[] }) {
  if (data.length === 0 || data.every((d) => d.income === 0 && d.expense === 0)) {
    return <p className="card-meta">Legg til inntekter eller utgifter for å se månedlig utvikling.</p>;
  }

  const width = 460;
  const height = 210;
  const pad = { top: 18, right: 12, bottom: 28, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...data.flatMap((d) => [d.income, d.expense]), 1000) * 1.1;
  const y = (v: number) => pad.top + plotH - (v / maxVal) * plotH;
  const step = plotW / data.length;
  const barW = Math.min(20, step * 0.3);
  const ticks = [0, 0.5, 1];

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Inntekter og utgifter de siste 6 månedene"
        style={{ display: 'block', overflow: 'visible' }}
      >
        {ticks.map((t) => {
          const val = maxVal * t;
          const py = y(val);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={py}
                y2={py}
                stroke="var(--border)"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={pad.left - 8}
                y={py + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--ink-soft)"
                fontFamily="var(--font-mono)"
              >
                {formatNokCompact(val)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = pad.left + step * i + step / 2;
          const incH = Math.max(0, pad.top + plotH - y(d.income));
          const expH = Math.max(0, pad.top + plotH - y(d.expense));
          return (
            <g key={d.month}>
              <rect x={cx - barW - 2} y={y(d.income)} width={barW} height={incH} rx="4" fill="var(--income)">
                <title>{`${formatMonthShort(d.month)} – Inntekt: ${formatNok(d.income)}`}</title>
              </rect>
              <rect x={cx + 2} y={y(d.expense)} width={barW} height={expH} rx="4" fill="var(--expense)">
                <title>{`${formatMonthShort(d.month)} – Utgift: ${formatNok(d.expense)}`}</title>
              </rect>
              <text x={cx} y={height - 8} textAnchor="middle" fontSize="10.5" fill="var(--ink-muted)" fontWeight="600">
                {formatMonthShort(d.month).split(' ')[0]}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--income)' }} />
          Inntekt
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--expense)' }} />
          Utgift
        </span>
      </div>
    </div>
  );
}

export function LoanBreakdownChart({
  scenarioRows,
  baselineRows,
  showComparison
}: {
  scenarioRows: YearlyScheduleRow[];
  baselineRows: YearlyScheduleRow[];
  showComparison: boolean;
}) {
  if (scenarioRows.length === 0) {
    return <p className="card-meta">Fyll inn lånebeløp for å se grafisk nedbetalingsplan.</p>;
  }

  const width = 640;
  const height = 250;
  const pad = { top: 20, right: 56, bottom: 32, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const years = Math.max(scenarioRows.length, baselineRows.length, 1);
  const maxAnnualPay = Math.max(...scenarioRows.map((r) => r.principalPaid + r.interestPaid + r.fee), 1) * 1.12;
  const maxBalance = Math.max(scenarioRows[0]?.openingBalance ?? 0, baselineRows[0]?.openingBalance ?? 0, 1);

  const step = plotW / years;
  const barW = Math.min(28, Math.max(4, step * 0.62));
  const yBal = (v: number) => pad.top + plotH - (v / maxBalance) * plotH;

  const balancePath = (rows: YearlyScheduleRow[]) => {
    const pts = [`M ${pad.left} ${yBal(rows[0].openingBalance)}`];
    rows.forEach((r, i) => {
      pts.push(`L ${pad.left + step * i + step / 2} ${yBal(r.closingBalance)}`);
    });
    return pts.join(' ');
  };

  const labelEvery = Math.max(1, Math.ceil(years / 8));

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Årlig fordeling av avdrag og renter samt restgjeld"
        style={{ display: 'block', overflow: 'visible' }}
      >
        {[0, 0.5, 1].map((t) => {
          const py = pad.top + plotH - t * plotH;
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={py} y2={py} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={pad.left - 8} y={py + 4} textAnchor="end" fontSize="10" fill="var(--ink-soft)" fontFamily="var(--font-mono)">
                {formatNokCompact(maxAnnualPay * t)}
              </text>
              <text x={width - pad.right + 8} y={py + 4} textAnchor="start" fontSize="10" fill="var(--ink-soft)" fontFamily="var(--font-mono)">
                {formatNokCompact(maxBalance * t)}
              </text>
            </g>
          );
        })}

        {scenarioRows.map((r, i) => {
          const cx = pad.left + step * i + step / 2;
          const x = cx - barW / 2;
          const principalH = Math.max(0, (r.principalPaid / maxAnnualPay) * plotH);
          const interestH = Math.max(0, ((r.interestPaid + r.fee) / maxAnnualPay) * plotH);
          const principalY = pad.top + plotH - principalH;
          const interestY = principalY - interestH;
          return (
            <g key={r.yearIndex}>
              <rect x={x} y={principalY} width={barW} height={principalH} fill="var(--income)" rx="2">
                <title>{`År ${r.yearIndex} (${r.calendarYear}) – Avdrag: ${formatNok(r.principalPaid)}`}</title>
              </rect>
              <rect x={x} y={interestY} width={barW} height={interestH} fill="var(--expense)" rx="2">
                <title>{`År ${r.yearIndex} (${r.calendarYear}) – Renter & gebyr: ${formatNok(r.interestPaid + r.fee)}`}</title>
              </rect>
              {(i === 0 || i === years - 1 || i % labelEvery === 0) && (
                <text x={cx} y={height - 10} textAnchor="middle" fontSize="10" fill="var(--ink-muted)">
                  {r.calendarYear}
                </text>
              )}
            </g>
          );
        })}

        {showComparison && baselineRows.length > 0 && (
          <path d={balancePath(baselineRows)} fill="none" stroke="var(--savings)" strokeWidth="2" strokeDasharray="5 4" opacity="0.9" />
        )}

        <path d={balancePath(scenarioRows)} fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--income)' }} />
          Avdrag per år
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--expense)' }} />
          Renter &amp; gebyr
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--ink)', height: '3px', borderRadius: 0 }} />
          Restgjeld
        </span>
        {showComparison && (
          <span className="legend-item">
            <span className="legend-line" />
            Restgjeld uten scenario
          </span>
        )}
      </div>
    </div>
  );
}

export function SavingsGrowthChart({
  scenarioRows,
  baselineRows,
  showComparison
}: {
  scenarioRows: SavingsYearlyRow[];
  baselineRows: SavingsYearlyRow[];
  showComparison: boolean;
}) {
  if (scenarioRows.length === 0) {
    return <p className="card-meta">Fyll inn sparebeløp og horisont for å se utviklingen.</p>;
  }

  const width = 640;
  const height = 250;
  const pad = { top: 20, right: 16, bottom: 32, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    ...scenarioRows.map((r) => r.balance),
    ...(showComparison ? baselineRows.map((r) => r.balance) : []),
    1000
  ) * 1.08;

  const years = scenarioRows.length;
  const step = plotW / years;
  const barW = Math.min(28, Math.max(4, step * 0.65));
  const y = (v: number) => pad.top + plotH - (Math.max(0, v) / maxVal) * plotH;
  const labelEvery = Math.max(1, Math.ceil(years / 8));

  const baselineLine = baselineRows
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${pad.left + step * i + step / 2} ${y(r.balance)}`)
    .join(' ');

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Årlig utvikling i innskudd og avkastning"
        style={{ display: 'block', overflow: 'visible' }}
      >
        {[0, 0.5, 1].map((t) => {
          const val = maxVal * t;
          const py = y(val);
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={py} y2={py} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={pad.left - 8} y={py + 4} textAnchor="end" fontSize="10" fill="var(--ink-soft)" fontFamily="var(--font-mono)">
                {formatNokCompact(val)}
              </text>
            </g>
          );
        })}

        {scenarioRows.map((r, i) => {
          const cx = pad.left + step * i + step / 2;
          const x = cx - barW / 2;
          const contribH = Math.max(0, (r.totalContributed / maxVal) * plotH);
          const returnH = Math.max(0, (Math.max(0, r.totalReturn) / maxVal) * plotH);
          const contribY = pad.top + plotH - contribH;
          const returnY = contribY - returnH;
          return (
            <g key={r.year}>
              <rect x={x} y={contribY} width={barW} height={contribH} fill="var(--info)" rx="2">
                <title>{`År ${r.year} – Innskutt: ${formatNok(r.totalContributed)}`}</title>
              </rect>
              <rect x={x} y={returnY} width={barW} height={returnH} fill="var(--income)" rx="2">
                <title>{`År ${r.year} – Avkastning: ${formatNok(r.totalReturn)} · Totalt: ${formatNok(r.balance)}`}</title>
              </rect>
              {(i === 0 || i === years - 1 || (i + 1) % labelEvery === 0) && (
                <text x={cx} y={height - 10} textAnchor="middle" fontSize="10" fill="var(--ink-muted)">
                  {r.year} år
                </text>
              )}
            </g>
          );
        })}

        {showComparison && baselineRows.length > 1 && (
          <path d={baselineLine} fill="none" stroke="var(--savings)" strokeWidth="2.2" strokeDasharray="5 4" />
        )}
      </svg>

      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--info)' }} />
          Eget innskudd
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--income)' }} />
          Avkastning (rentes rente)
        </span>
        {showComparison && (
          <span className="legend-item">
            <span className="legend-line" />
            Uten «hva hvis»-scenario
          </span>
        )}
      </div>
    </div>
  );
}
