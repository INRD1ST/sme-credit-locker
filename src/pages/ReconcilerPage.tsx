import { useState, type ComponentType } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
  Link2,
  PiggyBank,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AVAILABLE_AA_ACCOUNTS } from '../data/catalog';
import {
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getTrailingMonthLabels,
  relativeTime,
  round2,
} from '../lib/format';
import { AAConnectModal } from '../components/AAConnectModal';
import { CashflowChart } from '../components/CashflowChart';
import { FinancialEditorModal } from '../components/FinancialEditorModal';
import { IfscVerifier } from '../components/IfscVerifier';
import { ImportDataModal } from '../components/ImportDataModal';
import { Badge, Button, InfoHint, ProgressBar, cn, type BadgeTone } from '../components/ui';

interface MetricCard {
  id: string;
  label: string;
  value: string;
  status: string;
  tone: BadgeTone;
  barTone: 'emerald' | 'navy' | 'amber' | 'red';
  barValue: number;
  subtext: string;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  iconClass: string;
}

export function ReconcilerPage() {
  const { profile, analytics, now, syncAA } = useApp();
  const [aaOpen, setAaOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { metrics } = analytics;
  const fin = profile.financials;
  const allAccounts = AVAILABLE_AA_ACCOUNTS[profile.id] ?? [];
  const unlinkedCount = allAccounts.length - profile.bankAccounts.length;
  const monthLabels = getTrailingMonthLabels(now);

  const handleSync = async () => {
    setRefreshing(true);
    try {
      await syncAA();
    } finally {
      setRefreshing(false);
    }
  };

  const varianceStatus = (pct: number): { label: string; tone: BadgeTone } => {
    if (pct > 12) return { label: 'Above 12%', tone: 'red' };
    if (pct > 5) return { label: 'Watch', tone: 'amber' };
    return { label: 'Aligned', tone: 'emerald' };
  };

  const metricsCards: MetricCard[] = [
    {
      id: 'mab',
      label: 'Monthly Average Balance',
      value: formatLakhs(fin.mab),
      status:
        metrics.mabCoverage >= 2 ? 'Healthy buffer' : metrics.mabCoverage >= 1 ? 'Adequate buffer' : 'Thin buffer',
      tone: metrics.mabCoverage >= 2 ? 'emerald' : metrics.mabCoverage >= 1 ? 'amber' : 'red',
      barTone: metrics.mabCoverage >= 2 ? 'emerald' : metrics.mabCoverage >= 1 ? 'amber' : 'red',
      barValue: Math.min(100, (metrics.mabCoverage / 4) * 100),
      subtext:
        metrics.mabCoverage >= 90
          ? 'No existing or proposed monthly debt service.'
          : `Covers ${formatRatioPlain(metrics.mabCoverage)} of ${formatLakhs(metrics.monthlyDebtService)} monthly debt service.`,
      hint: 'Average daily balance across linked current / OD accounts. A 2× cover of monthly debt service is treated as healthy.',
      icon: PiggyBank,
      iconClass: 'bg-sky-50 text-sky-700',
    },
    {
      id: 'gst-variance',
      label: 'GST vs Bank Credit Variance',
      value: formatPct(metrics.gstBankVariancePct),
      status: metrics.gstBankVarianceFlag ? 'Above 12% threshold' : 'Within 12% threshold',
      tone: metrics.gstBankVarianceFlag ? 'red' : 'emerald',
      barTone: metrics.gstBankVarianceFlag ? 'red' : 'emerald',
      barValue: Math.min(100, (metrics.gstBankVariancePct / 25) * 100),
      subtext: `Bank ${formatLakhs(metrics.annualBankCredits)} vs GSTR-3B ${formatLakhs(metrics.gstTurnover)} · gap ${formatLakhs(Math.abs(metrics.gstBankGap))}.`,
      hint: '|Annual bank credits − GSTR-3B turnover| ÷ GSTR-3B turnover. Flagged red above the 12% lender threshold.',
      icon: Landmark,
      iconClass: metrics.gstBankVarianceFlag ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'dscr',
      label: 'Debt Service Coverage Ratio',
      value: metrics.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(metrics.dscr)}`,
      status: metrics.dscr >= 1.5 ? 'Comfortable' : metrics.dscr >= 1.1 ? 'Thin cover' : 'Weak cover',
      tone: metrics.dscr >= 1.5 ? 'emerald' : metrics.dscr >= 1.1 ? 'amber' : 'red',
      barTone: metrics.dscr >= 1.5 ? 'emerald' : metrics.dscr >= 1.1 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.dscr, 99) / 2.5) * 100),
      subtext: `EBITDA ${formatLakhs(metrics.ebitda)} ÷ annual debt service ${formatLakhs(metrics.annualDebtService)}.`,
      hint: 'DSCR = EBITDA ÷ [(existing monthly EMI + proposed monthly EMI) × 12]. Comfort level is 1.50×.',
      icon: Activity,
      iconClass: 'bg-violet-50 text-violet-700',
    },
    {
      id: 'current-ratio',
      label: 'Current Ratio',
      value: metrics.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(metrics.currentRatio)}`,
      status: metrics.currentRatio >= 1.5 ? 'Strong' : metrics.currentRatio >= 1.2 ? 'Adequate' : 'Thin',
      tone: metrics.currentRatio >= 1.5 ? 'emerald' : metrics.currentRatio >= 1.2 ? 'amber' : 'red',
      barTone: metrics.currentRatio >= 1.5 ? 'emerald' : metrics.currentRatio >= 1.2 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.currentRatio, 99) / 2.5) * 100),
      subtext: `Current assets ${formatLakhs(fin.currentAssets)} ÷ current liabilities ${formatLakhs(fin.currentLiabilities)}.`,
      hint: 'Current assets ÷ current liabilities. Most banks look for at least 1.33×; 1.50× is strong.',
      icon: Wallet,
      iconClass: 'bg-navy-50 text-navy-800',
    },
    {
      id: 'de',
      label: 'Debt-to-Equity Ratio',
      value: metrics.debtToEquity >= 90 ? 'Negative NW' : `${formatRatioPlain(metrics.debtToEquity)}`,
      status:
        metrics.debtToEquity <= 1
          ? 'Conservative'
          : metrics.debtToEquity <= 1.5
            ? 'Comfortable'
            : metrics.debtToEquity <= 2.5
              ? 'Elevated'
              : 'High leverage',
      tone:
        metrics.debtToEquity <= 1.5 ? 'emerald' : metrics.debtToEquity <= 2.5 ? 'amber' : 'red',
      barTone: metrics.debtToEquity <= 1.5 ? 'emerald' : metrics.debtToEquity <= 2.5 ? 'amber' : 'red',
      barValue: Math.min(100, (Math.min(metrics.debtToEquity, 99) / 3) * 100),
      subtext: `Total debt ${formatLakhs(fin.totalDebt)} ÷ tangible net worth ${formatLakhs(fin.netWorth)}.`,
      hint: 'Total interest-bearing debt ÷ tangible net worth. A ratio up to 1.5× is within the comfort zone.',
      icon: Scale,
      iconClass: 'bg-amber-50 text-amber-700',
    },
    {
      id: 'discipline',
      label: 'Cheque Bounce / EMI Discipline',
      value: `${metrics.disciplineScore}/100`,
      status:
        metrics.disciplineScore === 100
          ? 'Clean conduct'
          : metrics.disciplineScore >= 70
            ? 'Minor slips'
            : 'High risk',
      tone: metrics.disciplineScore === 100 ? 'emerald' : metrics.disciplineScore >= 70 ? 'amber' : 'red',
      barTone: metrics.disciplineScore === 100 ? 'emerald' : metrics.disciplineScore >= 70 ? 'amber' : 'red',
      barValue: metrics.disciplineScore,
      subtext: `${fin.chequeBounces} cheque bounce${fin.chequeBounces === 1 ? '' : 's'} · ${fin.emiDelays} EMI delay${fin.emiDelays === 1 ? '' : 's'} in the last 12 months.`,
      hint: 'Starts at 100 and deducts 15 points per cheque bounce and 8 points per late EMI payment over 12 months.',
      icon: ShieldCheck,
      iconClass:
        metrics.disciplineScore === 100 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
    },
  ];

  const gstr1Status = varianceStatus(metrics.gstr1Vs3bPct);
  const bankStatus = varianceStatus(metrics.gstBankVariancePct);
  const bookVariancePct =
    metrics.gstTurnover > 0
      ? round2((Math.abs(metrics.balanceSheetRevenue - metrics.gstTurnover) / metrics.gstTurnover) * 100)
      : 0;
  const bookStatus = varianceStatus(bookVariancePct);

  return (
    <div className="space-y-5">
      {/* Intro + data controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Bank cashflow, reconciled against GST and books.</h2>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Link business accounts through a simulated Account Aggregator, then compare 12 months of bank credits with GSTR-3B, GSTR-1 and book revenue. Every ratio below is computed live from the active profile.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Import CSV / JSON
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEditorOpen(true)}>
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Edit financials
          </Button>
        </div>
      </div>

      {/* AA connection card */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 text-white shadow-sm">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                  RBI Account Aggregator · Sahamati-style
                </p>
                <Badge tone="amber">Sandbox</Badge>
              </div>
              <h3 className="mt-1 text-[16px] font-extrabold tracking-tight text-navy-950">
                {profile.bankAccounts.length > 0 ? 'Finvu AA consent active' : 'No bank account linked yet'}
              </h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-slate-500">
                <span>
                  {profile.bankAccounts.length} of {allAccounts.length} available account{allAccounts.length === 1 ? '' : 's'} linked
                </span>
                {profile.aaLastSyncedAt && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Last synced {relativeTime(profile.aaLastSyncedAt, now)} ({formatDateTime(profile.aaLastSyncedAt)})
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void handleSync()} disabled={refreshing || profile.bankAccounts.length === 0}>
              <RefreshCw className={cn('h-4 w-4 text-slate-500', refreshing && 'animate-spin')} aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh AA data'}
            </Button>
            <Button variant="primary" onClick={() => setAaOpen(true)}>
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {unlinkedCount > 0 ? 'Link bank accounts' : 'View AA connection'}
            </Button>
          </div>
        </div>

        {profile.bankAccounts.length > 0 ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {profile.bankAccounts.map((account) => (
              <div key={account.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy-800 shadow-sm ring-1 ring-slate-200">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-extrabold text-navy-950">
                    {account.bankName} · {account.accountType}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10.5px] text-slate-500">
                    {account.maskedNumber} · IFSC {account.ifsc}
                  </p>
                </div>
                <Badge tone="emerald" dot className="shrink-0">
                  Linked
                </Badge>
              </div>
            ))}
            {unlinkedCount > 0 && (
              <button
                type="button"
                onClick={() => setAaOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-3 text-[12px] font-bold text-navy-700 transition hover:border-navy-400 hover:bg-navy-50/40"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Link {unlinkedCount} more account{unlinkedCount === 1 ? '' : 's'} via OTP
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-5 text-center">
            <p className="text-[12.5px] font-bold text-navy-950">Link a current / OD account to start reconciliation</p>
            <p className="mt-1 text-[11.5px] text-slate-500">Use the simulated AA OTP consent flow — no real bank connection is made.</p>
          </div>
        )}
      </section>

      {/* Live IFSC bank details verification */}
      <IfscVerifier
        defaultIfsc={profile.bankAccounts[0]?.ifsc ?? 'HDFC0000240'}
        heading="Bank details — live IFSC verifier"
      />

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metricsCards.map((card) => {
          const Icon = card.icon;
          return (
            <section key={card.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
                  {card.label}
                  <InfoHint text={card.hint} />
                </p>
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', card.iconClass)}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <p className="text-[27px] font-extrabold leading-none tracking-tight text-navy-950">{card.value}</p>
                <Badge tone={card.tone} dot>
                  {card.status}
                </Badge>
              </div>
              <p className="mt-2.5 flex-1 text-[11.5px] font-medium leading-relaxed text-slate-500">{card.subtext}</p>
              <div className="mt-3.5">
                <ProgressBar value={card.barValue} tone={card.barTone} height="h-1.5" label={card.label} />
              </div>
            </section>
          );
        })}
      </div>

      {/* Chart + reconciliation summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card flex min-w-0 flex-col p-5 xl:col-span-8 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                Bank cashflow vs GSTR-3B vs balance sheet revenue
              </h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Trailing 12 months ending {monthLabels[monthLabels.length - 1]?.long} · ₹ Lakhs
              </p>
            </div>
            <Badge tone="amber">AA data · Sandbox</Badge>
          </div>
          <div className="mt-4 flex-1">
            <CashflowChart financials={fin} now={now} height={310} />
          </div>
        </section>

        <section className="card flex flex-col p-5 xl:col-span-4 sm:p-6">
          <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Turnover reconciliation</h3>
          <p className="mt-0.5 text-[12px] font-medium text-slate-500">Annual totals compared with GSTR-3B</p>
          <div className="mt-4 space-y-2.5">
            {[
              { label: 'Bank credits', value: metrics.annualBankCredits, status: bankStatus, note: 'AA linked accounts' },
              { label: 'GSTR-3B turnover', value: metrics.gstTurnover, status: { label: 'Reference', tone: 'navy' as BadgeTone }, note: 'Declared taxable turnover' },
              { label: 'GSTR-1 turnover', value: metrics.gstr1Turnover, status: gstr1Status, note: 'Outward supplies' },
              { label: 'Book revenue', value: metrics.balanceSheetRevenue, status: bookStatus, note: 'Audited P&L basis' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12px] font-extrabold text-navy-950">{row.label}</p>
                  <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{row.note}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-[13px] font-extrabold text-navy-950">{formatLakhs(row.value)}</p>
                  <Badge tone={row.status.tone} className="mt-1">
                    {row.status.label}
                  </Badge>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex-1">
            {metrics.gstBankVarianceFlag ? (
              <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-red-800">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Variance above 12% — lender red flag
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-red-900/80">
                  Bank credits differ from GSTR-3B turnover by {formatLakhs(Math.abs(metrics.gstBankGap))}. Reconcile non-GST receipts (loans, inter-account transfers, capital) and any unreported sales before applying.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Within the 12% reconciliation threshold
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-emerald-900/80">
                  Bank credits are {formatLakhs(Math.abs(metrics.gstBankGap))} {metrics.gstBankGap >= 0 ? 'above' : 'below'} GSTR-3B turnover ({formatPct(metrics.gstBankVariancePct)}). GSTR-1 vs GSTR-3B gap is {formatPct(metrics.gstr1Vs3bPct)}. Keep the reconciliation working paper with the lender pack.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-500">
            <strong className="font-bold text-navy-950">Cashflow buffer:</strong> EBITDA less annual debt service leaves{' '}
            {formatLakhs(metrics.ebitda - metrics.annualDebtService)} ({formatPct(metrics.cashflowBufferPct)} of book revenue).
          </div>
        </section>
      </div>

      {/* Monthly reconciliation table */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Monthly reconciliation</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Month-wise bank credits, GST returns and book revenue · variance = |Bank − GSTR-3B| ÷ GSTR-3B
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10.5px] font-bold text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> ≤5%</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> 5–12%</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> &gt;12%</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3">Month</th>
                <th className="px-4 py-3 text-right">Bank Credits</th>
                <th className="px-4 py-3 text-right">GSTR-3B</th>
                <th className="px-4 py-3 text-right">GSTR-1</th>
                <th className="px-4 py-3 text-right">Book Revenue</th>
                <th className="px-4 py-3 text-right">Bank vs 3B</th>
                <th className="px-5 py-3 text-right">Gap (₹ L)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthLabels.map((label, index) => {
                const bank = fin.monthlyBankCredits[index] ?? 0;
                const gst3b = fin.monthlyGstr3b[index] ?? 0;
                const gstr1 = fin.monthlyGstr1[index] ?? 0;
                const book = fin.monthlyBsRevenue[index] ?? 0;
                const variance = gst3b > 0 ? (Math.abs(bank - gst3b) / gst3b) * 100 : bank > 0 ? 100 : 0;
                const gap = bank - gst3b;
                return (
                  <tr key={`${label.long}-${index}`} className="transition hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-2.5 text-[12px] font-bold text-navy-950">{label.long}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(bank, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(gst3b, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] text-slate-600">{formatNumberIN(gstr1, 2)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] text-slate-600">{formatNumberIN(book, 2)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Badge tone={variance > 12 ? 'red' : variance > 5 ? 'amber' : 'emerald'} dot>
                        {formatPct(variance, 1)}
                      </Badge>
                    </td>
                    <td className={`px-5 py-2.5 text-right font-mono text-[12px] font-semibold ${gap > 0 ? 'text-navy-700' : gap < 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                      {gap > 0 ? '+' : ''}
                      {formatNumberIN(gap, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-extrabold text-navy-950">
                <td className="px-5 py-3 text-[11px] uppercase tracking-wider text-slate-500">12-month total</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.annualBankCredits, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.gstTurnover, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.gstr1Turnover, 2)}</td>
                <td className="px-4 py-3 text-right font-mono text-[12px]">{formatNumberIN(metrics.balanceSheetRevenue, 2)}</td>
                <td className="px-4 py-3 text-right">
                  <Badge tone={metrics.gstBankVarianceFlag ? 'red' : 'emerald'}>{formatPct(metrics.gstBankVariancePct, 1)}</Badge>
                </td>
                <td className="px-5 py-3 text-right font-mono text-[12px]">
                  {metrics.gstBankGap > 0 ? '+' : ''}
                  {formatNumberIN(metrics.gstBankGap, 2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: bank account linkage, OTP verification and AA data refreshes are simulated. Ratios, flags and the monthly reconciliation table are computed live from the active profile and update instantly when you edit financials or import CSV / JSON.
      </p>

      <AAConnectModal open={aaOpen} onClose={() => setAaOpen(false)} />
      <FinancialEditorModal open={editorOpen} onClose={() => setEditorOpen(false)} />
      <ImportDataModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
