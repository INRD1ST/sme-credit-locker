import { useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Calculator,
  CheckCircle2,
  FileText,
  Loader2,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CA_MEMBERSHIP_NO } from '../data/catalog';
import { computeAnalytics } from '../lib/finance';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  shortHash,
} from '../lib/format';
import type { Profile, ProfileAnalytics } from '../types';
import { Badge, Button, CopyButton, ProgressBar, cn, type BadgeTone } from '../components/ui';

function varianceBadge(pct: number | null): { tone: BadgeTone; label: string } {
  if (pct === null) return { tone: 'amber', label: 'ITR JSON missing' };
  if (pct > 5) return { tone: 'red', label: `${formatPct(pct)} · flag` };
  if (pct > 3) return { tone: 'amber', label: `${formatPct(pct)} · watch` };
  return { tone: 'emerald', label: `${formatPct(pct)} · aligned` };
}

function ClientCard({
  client,
  analytics,
  active,
  onSelect,
}: {
  client: Profile;
  analytics: ProfileAnalytics;
  active: boolean;
  onSelect: () => void;
}) {
  const cert = client.caCertification;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'relative flex items-start gap-3.5 rounded-2xl border bg-white p-4 text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift',
        active ? 'border-navy-900 ring-2 ring-navy-900/90' : 'border-slate-200/80 hover:border-navy-300',
      )}
    >
      <span
        className={cn(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[12px] font-extrabold',
          active ? 'bg-gradient-to-br from-navy-800 to-navy-950 text-white' : 'bg-navy-50 text-navy-800',
        )}
      >
        {client.id === 'apex' ? 'AP' : 'ML'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[13.5px] font-extrabold tracking-tight text-navy-950">{client.name}</span>
          {active && (
            <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white">
              Open file
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[11.5px] font-medium text-slate-500">
          {client.entityType} · {client.city} · GSTIN <span className="font-mono">{client.gstin}</span>
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={cert ? 'emerald' : 'amber'} dot>
            {cert ? `CA-Certified · UDIN ${shortHash(cert.udin, 4, 4)}` : 'Certification pending'}
          </Badge>
          <Badge tone="navy">Score {analytics.score.total}/100</Badge>
          <Badge tone="slate">{client.missingInvoices.length} ITC invoice(s) missing</Badge>
        </span>
      </span>
    </button>
  );
}

export function CaWorkbenchPage() {
  const { state, profile, analytics, now, switchProfile, certifyFinancials, toast } = useApp();
  const [certifying, setCertifying] = useState(false);
  const clients = Object.values(state.profiles);
  const cert = profile.caCertification;

  const gst3b = analytics.metrics.gstTurnover;
  const gstr1 = analytics.metrics.gstr1Turnover;
  const bsRevenue = analytics.metrics.balanceSheetRevenue;
  const itrGross = profile.itrJson?.grossTurnover;
  const itrVsGst = itrGross !== undefined && gst3b > 0 ? (Math.abs(itrGross - gst3b) / gst3b) * 100 : null;
  const itrVsBs = itrGross !== undefined && bsRevenue > 0 ? (Math.abs(itrGross - bsRevenue) / bsRevenue) * 100 : null;
  const gstVsBs = bsRevenue > 0 ? (Math.abs(gst3b - bsRevenue) / bsRevenue) * 100 : 0;
  const missingItcTotal = profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0);

  const turnoverRows: Array<{ label: string; value: number | undefined; sub: string; badge: { tone: BadgeTone; label: string } }> = [
    { label: 'GST — GSTR-3B turnover', value: gst3b, sub: 'Declared taxable turnover (12M)', badge: { tone: 'navy', label: 'GST reference' } },
    { label: 'GST — GSTR-1 outward supplies', value: gstr1, sub: `GSTR-1 vs 3B gap ${formatPct(analytics.metrics.gstr1Vs3bPct)}`, badge: varianceBadge(analytics.metrics.gstr1Vs3bPct) },
    { label: 'ITR JSON — gross turnover', value: itrGross, sub: profile.itrJson ? `${profile.itrJson.form} · AY ${profile.itrJson.assessmentYear} · PAN ${profile.itrJson.pan}` : 'No parsed ITR .json on file', badge: varianceBadge(itrVsGst) },
    { label: 'Balance Sheet — book revenue', value: bsRevenue, sub: 'Audited P&L revenue (12M)', badge: varianceBadge(gstVsBs) },
  ];

  const discrepancyRows: Array<{ label: string; left: string; right: string; pct: number | null; note: string }> = [
    { label: 'ITR gross turnover vs GSTR-3B', left: formatLakhs(itrGross ?? 0), right: formatLakhs(gst3b), pct: itrVsGst, note: 'Threshold: watch > 3%, flag > 5%' },
    { label: 'ITR gross turnover vs Balance Sheet revenue', left: formatLakhs(itrGross ?? 0), right: formatLakhs(bsRevenue), pct: itrVsBs, note: 'Book revenue should reconcile to ITR turnover' },
    { label: 'GSTR-3B turnover vs Balance Sheet revenue', left: formatLakhs(gst3b), right: formatLakhs(bsRevenue), pct: gstVsBs, note: 'GST vs books timing / unbilled differences' },
  ];

  const handleCertify = async () => {
    setCertifying(true);
    try {
      await certifyFinancials(profile.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not certify financials.', 'error');
    } finally {
      setCertifying(false);
    }
  };

  const certifiedCount = clients.filter((client) => Boolean(client.caCertification)).length;

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">CA Workbench — reconcile, review and certify.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Assigned SME clients, GST vs ITR vs Balance Sheet discrepancies, missing ITC register and a 1-click <strong className="font-bold text-navy-950">Certify Financials &amp; Attach UDIN</strong> action that stamps a SHA-256 certificate onto the SME&apos;s locker.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="navy">
            <Calculator className="h-3 w-3" aria-hidden="true" />
            {profile.ca.name} · M.No. {CA_MEMBERSHIP_NO}
          </Badge>
          <Badge tone="amber">Simulated UDIN</Badge>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Assigned SME clients', value: String(clients.length), hint: `${profile.ca.firm} review desk`, icon: Users, tone: 'bg-navy-50 text-navy-800' },
          { label: 'CA-Certified files', value: String(certifiedCount), hint: 'UDIN + SHA-256 stamp attached', icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Pending certification', value: String(clients.length - certifiedCount), hint: 'Awaiting CA sign-off', icon: AlertTriangle, tone: clients.length - certifiedCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500' },
          { label: 'Missing ITC — open file', value: formatLakhs(missingItcTotal), hint: `${profile.missingInvoices.length} invoice(s) to follow up`, icon: FileText, tone: 'bg-violet-50 text-violet-700' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 text-[20px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Clients */}
      <section>
        <div className="mb-2.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Assigned SME clients</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Select a client file to review discrepancies, missing ITC invoices and certify financials.
            </p>
          </div>
          <span className="text-[10.5px] font-semibold text-slate-400">Click a client card to switch the active file</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {clients.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              analytics={client.id === profile.id ? analytics : computeAnalytics(client, now)}
              active={client.id === profile.id}
              onSelect={() => {
                if (client.id !== profile.id) switchProfile(client.id);
              }}
            />
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: discrepancies + ITC */}
        <div className="space-y-4 xl:col-span-8">
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">GST vs ITR vs Balance Sheet reconciliation</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  {profile.legalName} · {profile.itrJson ? `${profile.itrJson.form} AY ${profile.itrJson.assessmentYear} parsed from .json` : 'ITR JSON not parsed yet'}
                </p>
              </div>
              <Badge tone={itrVsGst === null || itrVsGst > 5 || (itrVsBs ?? 0) > 5 ? 'red' : itrVsGst > 3 || (itrVsBs ?? 0) > 3 ? 'amber' : 'emerald'} dot>
                {itrVsGst === null || itrVsGst > 5 || (itrVsBs ?? 0) > 5
                  ? 'Discrepancy needs attention'
                  : itrVsGst > 3 || (itrVsBs ?? 0) > 3
                    ? 'Minor discrepancies — review'
                    : 'Books, GST & ITR aligned'}
              </Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3">Turnover source</th>
                    <th className="px-4 py-3 text-right">₹ Lakhs</th>
                    <th className="px-5 py-3 text-right">Reconciliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {turnoverRows.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="text-[12.5px] font-extrabold text-navy-950">{row.label}</p>
                        <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{row.sub}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[13px] font-extrabold text-navy-950">
                        {row.value !== undefined ? formatNumberIN(row.value, 2) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <Badge tone={row.badge.tone} dot>
                          {row.badge.label}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-100 px-5 py-4">
              <p className="mb-2.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Pairwise discrepancies</p>
              <div className="space-y-2.5">
                {discrepancyRows.map((row) => {
                  const badge = varianceBadge(row.pct);
                  const pctValue = row.pct === null ? 0 : Math.min(100, row.pct * 8);
                  return (
                    <div key={row.label} className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] font-extrabold text-navy-950">{row.label}</p>
                        <Badge tone={badge.tone} dot>
                          {badge.label}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">{row.pct === null ? '—' : row.left}</span>
                        <div className="flex-1">
                          <ProgressBar value={pctValue} tone={badge.tone === 'red' ? 'red' : badge.tone === 'amber' ? 'amber' : 'emerald'} height="h-1.5" label={row.label} />
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">{row.pct === null ? '—' : row.right}</span>
                      </div>
                      <p className="mt-1.5 text-[10.5px] font-medium text-slate-400">{row.note}</p>
                    </div>
                  );
                })}
              </div>
              {!profile.itrJson && (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
                  <strong className="font-bold">ITR JSON not parsed.</strong> Ask the SME to upload the ITR .json in Document Locker → Real ITR .json Auto-Parser so the CA can complete the three-way reconciliation.
                </p>
              )}
            </div>
          </section>

          {/* Missing ITC register */}
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Missing ITC register</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Purchase invoices in the books not reflected in GSTR-2B — follow up with vendors before the next GSTR-3B.
                </p>
              </div>
              <Badge tone={profile.missingInvoices.length > 0 ? 'amber' : 'emerald'}>
                {formatLakhs(missingItcTotal)} GST at risk
              </Badge>
            </div>
            {profile.missingInvoices.length === 0 ? (
              <div className="flex items-start gap-2.5 px-5 py-5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[12.5px] leading-relaxed text-slate-600">
                  No missing ITC invoices identified for {profile.shortName}. All eligible vendor invoices are reflected in GSTR-2B.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left">
                  <thead className="table-head">
                    <tr>
                      <th className="px-5 py-3">Vendor / invoice</th>
                      <th className="px-4 py-3">Invoice date</th>
                      <th className="px-4 py-3 text-right">Taxable (₹ L)</th>
                      <th className="px-4 py-3 text-right">GST at risk (₹ L)</th>
                      <th className="px-5 py-3">Issue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profile.missingInvoices.map((invoice) => (
                      <tr key={invoice.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="text-[12px] font-extrabold text-navy-950">{invoice.vendor}</p>
                          <p className="mt-0.5 font-mono text-[10.5px] text-slate-500">{invoice.invoiceNo}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[11.5px] font-semibold text-slate-600">{formatDate(invoice.invoiceDate)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(invoice.taxableValue, 2)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-extrabold text-amber-700">{formatNumberIN(invoice.gstAmount, 3)}</td>
                        <td className="px-5 py-3">
                          <Badge tone="amber">{invoice.issue}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-extrabold text-navy-950">
                      <td colSpan={3} className="px-5 py-3 text-[11px] uppercase tracking-wider text-slate-500">Total ITC at risk</td>
                      <td className="px-4 py-3 text-right font-mono text-[12.5px] text-amber-700">{formatNumberIN(missingItcTotal, 3)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right: certification */}
        <div className="space-y-4 xl:col-span-4">
          <section className={cn('card overflow-hidden', cert ? 'border-emerald-200' : 'border-amber-200')}>
            <div className={cn('px-5 py-4', cert ? 'bg-gradient-to-br from-emerald-50 to-white' : 'bg-gradient-to-br from-amber-50 to-white')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', cert ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-700')}>
                    {cert ? <BadgeCheck className="h-5 w-5" aria-hidden="true" /> : <Scale className="h-5 w-5" aria-hidden="true" />}
                  </span>
                  <div>
                    <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Certify Financials &amp; Attach UDIN</h3>
                    <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                      {profile.legalName} · {profile.ca.firm}
                    </p>
                  </div>
                </div>
                <Badge tone={cert ? 'emerald' : 'amber'} dot className="shrink-0">
                  {cert ? 'CA-Certified' : 'Pending'}
                </Badge>
              </div>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  ['Book revenue', formatLakhs(bsRevenue)],
                  ['EBITDA', formatLakhs(analytics.metrics.ebitda)],
                  ['Net worth', formatLakhs(profile.financials.netWorth)],
                  ['Total debt', formatLakhs(profile.financials.totalDebt)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                    <p className="mt-0.5 text-[15px] font-extrabold text-navy-950">{value}</p>
                  </div>
                ))}
              </div>

              {cert ? (
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">UDIN · {cert.financialYear}</p>
                        <p className="mt-1 font-mono text-[19px] font-extrabold tracking-[0.08em] text-navy-950">{cert.udin}</p>
                      </div>
                      <CopyButton text={cert.udin} compact />
                    </div>
                    <p className="mt-2 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
                      Certified by {cert.caName} · {cert.caFirm} · M.No. {cert.membershipNo}
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-medium text-emerald-900/70">Issued {formatDateTime(cert.certifiedAt)}</p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">UDIN SHA-256 stamp</p>
                      <CopyButton text={cert.stampHash} compact />
                    </div>
                    <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-slate-600">{cert.stampHash}</p>
                    <p className="mt-2 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Statement hash</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] leading-relaxed text-slate-600">{cert.statementHash}</p>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{profile.shortName}&apos;s Document Locker status is now <strong>CA-Certified</strong>. The UDIN and SHA-256 stamp are visible to the SME and consented lenders in the BRE Pack.</span>
                  </div>

                  <Button variant="secondary" className="w-full" onClick={() => void handleCertify()} disabled={certifying}>
                    {certifying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                    {certifying ? 'Generating fresh UDIN…' : 'Re-certify & issue fresh UDIN'}
                  </Button>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-amber-900">
                    <strong className="font-bold">Certification pending.</strong> Review the reconciliation and ITC register, then certify the financials. This generates a simulated 18-digit UDIN and a SHA-256 stamp bound to the SME&apos;s PAN and financial snapshot.
                  </div>
                  <Button variant="emerald" className="w-full" onClick={() => void handleCertify()} disabled={certifying}>
                    {certifying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                    {certifying ? 'Generating UDIN & SHA-256 stamp…' : 'Certify Financials & Attach UDIN'}
                  </Button>
                </div>
              )}
            </div>
          </section>

          <section className="card p-5">
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Sign-off checklist</h3>
            <ul className="mt-3 space-y-2.5">
              {[
                { label: 'GST vs ITR vs Balance Sheet reconciled', done: itrVsGst !== null && itrVsGst <= 5 && (itrVsBs ?? 0) <= 5 },
                { label: 'Missing ITC invoices followed up', done: profile.missingInvoices.length === 0 },
                { label: 'A&L Net Worth agrees with financials', done: Math.abs(profile.financials.netWorth - profile.assetLiability.reduce((total, item) => total + (item.type === 'asset' ? item.value : -item.value), 0)) < 0.5 },
                { label: 'CA UDIN attached to financials', done: Boolean(cert) },
              ].map((item) => (
                <li key={item.label} className="flex items-start gap-2 text-[12px] font-medium text-slate-700">
                  {item.done ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
              <Building2 className="mr-1 inline h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Locker status:{' '}
              <strong className={cert ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>
                {cert ? `CA-Certified · UDIN ${cert.udin}` : 'Not CA-certified'}
              </strong>
              {cert && (
                <>
                  {' '}· stamp <span className="font-mono">{shortHash(cert.stampHash, 8, 6)}</span>
                </>
              )}
            </div>
          </section>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: UDINs and SHA-256 stamps are simulated locally for demonstration and are not registered with ICAI. A real UDIN must be generated on the ICAI UDIN portal. The review desk is read/write for assigned demo clients only.
      </p>
    </div>
  );
}
