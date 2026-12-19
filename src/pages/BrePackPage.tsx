import type { ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileJson,
  FileText,
  Landmark,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRE_OFFICER_CREDENTIALS, getLender } from '../data/catalog';
import { buildBrePack, isTenLakhPlusEligible } from '../lib/bre';
import {
  formatDate,
  formatDateTime,
  formatExpiryRemaining,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  shortHash,
} from '../lib/format';
import { CashflowChart } from '../components/CashflowChart';
import { LenderAccessDenied } from '../components/LenderAccessDenied';
import { Badge, Button, CopyButton, cn } from '../components/ui';

function LockedCard({ title, message, className }: { title: string; message: string; className?: string }) {
  return (
    <section className={cn('card flex items-start gap-3.5 border-slate-200 p-5', className)}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
        <Lock className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <div>
        <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">{title}</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{message}</p>
      </div>
    </section>
  );
}

function CardHeader({
  icon,
  title,
  subtitle,
  badge,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">{icon}</span>
        <div>
          <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">{title}</h3>
          <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">{subtitle}</p>
        </div>
      </div>
      {badge}
    </div>
  );
}

function SmallStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className="mt-1 text-[17px] font-extrabold leading-tight tracking-tight text-navy-950">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] font-medium leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

export function BrePackPage() {
  const { state, profile, analytics, now, navigate } = useApp();
  const lender = getLender(state.activeLenderId);
  const pack = buildBrePack(profile, analytics, state.activeLenderId, now);
  const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;

  if (!pack.hasAccess) {
    return <LenderAccessDenied />;
  }

  const memo = pack.memo;
  const score = memo.score;
  const exposure = memo.exposure;
  const expiresAt = pack.access.expiresAt ?? '';
  const readOnly = pack.access.readOnly;
  const tenLakhPlus = isTenLakhPlusEligible(pack);
  const topOffer = memo.offers[0];
  const scopeSet = new Set(pack.scopes);

  const checklist: Array<{ label: string; ok: boolean; received: boolean; detail: string; icon: ReactNode }> = [
    {
      label: 'GST Returns',
      ok: scopeSet.has('gst'),
      received: Boolean(pack.gst && pack.gst.docs.length > 0),
      detail: pack.gst ? `${pack.gst.docs.length} return doc(s)` : 'Scope not consented',
      icon: <FileText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Parsed ITR .json',
      ok: scopeSet.has('itr'),
      received: Boolean(pack.itr?.summary),
      detail: pack.itr ? (pack.itr.summary ? `${pack.itr.summary.form} · AY ${pack.itr.summary.assessmentYear}` : 'ITR JSON not on file') : 'Scope not consented',
      icon: <FileJson className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Balance Sheet & P&L',
      ok: scopeSet.has('financials'),
      received: Boolean(pack.financials?.doc),
      detail: pack.financials ? (pack.financials.doc ? 'Verified on file' : 'Not on file') : 'Scope not consented',
      icon: <FileText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'AA Bank Cashflow',
      ok: scopeSet.has('aa'),
      received: Boolean(pack.aa),
      detail: pack.aa ? `${pack.aa.bankAccounts} linked a/c · 12M cashflow` : 'Scope not consented',
      icon: <Landmark className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Offline Collateral',
      ok: scopeSet.has('collateral'),
      received: Boolean(pack.collateral && pack.collateral.docs.length > 0),
      detail: pack.collateral ? `${pack.collateral.govVerifiedCount}/${pack.collateral.docs.filter((doc) => doc.category !== 'Asset & Liability Statement').length} Gov-Verified` : 'Scope not consented',
      icon: <Building2 className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'CA UDIN status',
      ok: scopeSet.has('financials'),
      received: Boolean(pack.financials?.caCertification),
      detail: pack.financials ? (pack.financials.caCertification ? `UDIN ${shortHash(pack.financials.caCertification.udin, 4, 4)}` : 'Certification pending') : 'Scope not consented',
      icon: <BadgeCheck className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Stock Statement & DP',
      ok: scopeSet.has('stock'),
      received: Boolean(pack.stock),
      detail: pack.stock ? `DP ${formatLakhs(pack.stock.dp.finalDrawingPower)} · ${pack.stock.dp.staleness}` : 'Scope not consented',
      icon: <Package className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] p-5 text-white shadow-lift sm:p-6">
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Single-Screen ₹10L+ BRE Underwriting Pack
            </p>
            <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-tight sm:text-[28px]">{profile.legalName}</h2>
            <p className="mt-1.5 text-[12.5px] font-medium text-navy-100/90">
              Prepared for <strong className="font-bold text-white">{lender.name}</strong> · {officer.officer} ({officer.empId}) · {profile.entityType}, {profile.city}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold ring-1 ring-inset',
                  tenLakhPlus ? 'bg-emerald-400/15 text-emerald-200 ring-emerald-400/25' : 'bg-amber-400/15 text-amber-200 ring-amber-400/25',
                )}
              >
                {tenLakhPlus ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                {tenLakhPlus ? '₹10L+ BRE threshold met' : memo.available ? 'Below ₹10L BRE threshold' : 'AA summary not consented'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Consent valid until {formatDateTime(expiresAt)} · {formatExpiryRemaining(expiresAt, now)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                {readOnly ? <Lock className="h-3 w-3" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
                {readOnly ? 'Read-only consent' : 'Download permitted'}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                {pack.scopes.length} consented scope{pack.scopes.length === 1 ? '' : 's'} · {pack.sharedDocs.length} shared doc{pack.sharedDocs.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-3 max-w-3xl text-[11.5px] leading-relaxed text-navy-200">
              Replaces the multi-tab <span className="font-semibold text-white">sbiloansin59minutes</span>-style ₹10L+ BRE workflow with one consent-gated screen — GST, parsed ITR JSON, Balance Sheet, AA cashflow, offline collateral, CA UDIN and stock/DP together. Zero manual logins to GST or ITR portals.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 xl:w-60">
            <Button variant="emerald" onClick={() => navigate('lender-memo')} disabled={!memo.available}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open Credit Memo
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="outline-light" onClick={() => navigate('lender-data-room')}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              Open Data Room
            </Button>
            <p className="text-center text-[10px] leading-relaxed text-navy-300 xl:text-left">
              Access is bound to the SME&apos;s active consent. Revocation locks every BRE screen immediately.
            </p>
          </div>
        </div>
      </section>

      {/* Zero-login data assembly checklist */}
      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Zero-login data assembly</h3>
            <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">Each source is pulled from the SME&apos;s consent-approved vault — no separate portal logins or uploads.</p>
          </div>
          <Badge tone="emerald">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Consent-scoped only
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
          {checklist.map((item) => (
            <div
              key={item.label}
              className={cn(
                'rounded-2xl border px-3 py-2.5',
                !item.ok
                  ? 'border-slate-200 bg-slate-50/70'
                  : item.received
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-amber-200 bg-amber-50/60',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-lg',
                    !item.ok
                      ? 'bg-white text-slate-400'
                      : item.received
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-white',
                  )}
                >
                  {item.ok ? item.icon : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                {item.ok ? (
                  item.received ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  )
                ) : null}
              </div>
              <p className="mt-2 text-[11.5px] font-extrabold text-navy-950">{item.label}</p>
              <p className="mt-0.5 text-[10px] font-medium leading-snug text-slate-500">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          {
            label: 'Readiness score',
            value: memo.available && score ? `${score.total}/100` : 'Locked',
            hint: memo.available && score ? `${score.band} · Grade ${score.grade}` : 'AA summary not consented',
            icon: Wallet,
            tone: memo.available ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Indicative exposure',
            value: memo.available && exposure ? formatLakhs(exposure.total) : 'Locked',
            hint: memo.available ? 'Across 3 facilities' : 'AA summary not consented',
            icon: Landmark,
            tone: memo.available ? 'bg-navy-50 text-navy-800' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Final drawing power',
            value: pack.stock ? formatLakhs(pack.stock.dp.finalDrawingPower) : 'Locked',
            hint: pack.stock ? `Stock ${formatLakhs(pack.stock.dp.stockDrawingPower)} + receivables ${formatLakhs(pack.stock.dp.eligibleReceivablesAfterMargin)}` : 'Stock scope not consented',
            icon: Package,
            tone: pack.stock ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'CA UDIN status',
            value: pack.financials ? (pack.financials.caCertification ? 'Certified' : 'Pending') : 'Locked',
            hint: pack.financials
              ? pack.financials.caCertification
                ? `UDIN ${pack.financials.caCertification.udin}`
                : 'CA certification not attached'
              : 'Financials scope not consented',
            icon: BadgeCheck,
            tone: pack.financials ? (pack.financials.caCertification ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700') : 'bg-slate-100 text-slate-500',
          },
          {
            label: 'Gov-verified collateral',
            value: pack.collateral ? `${pack.collateral.govVerifiedCount}/${Math.max(1, pack.collateral.docs.filter((doc) => doc.category !== 'Asset & Liability Statement').length)}` : 'Locked',
            hint: pack.collateral
              ? pack.collateral.pendingRegistryCount > 0
                ? `${pack.collateral.pendingRegistryCount} pending registry stamp(s)`
                : 'All registry records stamped'
              : 'Collateral scope not consented',
            icon: ShieldCheck,
            tone: pack.collateral ? (pack.collateral.pendingRegistryCount === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700') : 'bg-slate-100 text-slate-500',
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 truncate text-[19px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 line-clamp-2 text-[10.5px] font-medium leading-snug text-slate-500" title={stat.hint}>
                  {stat.hint}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left main column */}
        <div className="space-y-4 xl:col-span-8">
          {/* GST / ITR / BS trio */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* GST */}
            {pack.gst ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<FileText className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="GST Returns"
                  subtitle="Consent-approved GSTR-1 & GSTR-3B"
                  badge={<Badge tone={pack.gst.bankVariancePct > 12 ? 'red' : 'emerald'}>{pack.gst.bankVariancePct > 12 ? 'Variance flag' : 'Aligned'}</Badge>}
                />
                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <SmallStat label="GSTR-3B turnover" value={formatLakhs(pack.gst.gstr3bTurnover)} />
                  <SmallStat label="GSTR-1 turnover" value={formatLakhs(pack.gst.gstr1Turnover)} />
                  <SmallStat label="Bank vs GST variance" value={formatPct(pack.gst.bankVariancePct)} hint="12% tolerance" />
                  <SmallStat label="GSTR-1 vs 3B" value={formatPct(pack.gst.gstr1Vs3bPct)} hint="5% tolerance" />
                </div>
                <div className="mt-3 flex-1 space-y-1.5">
                  {pack.gst.docs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="truncate text-[10.5px] font-bold text-navy-950">{doc.category} · {doc.period}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono text-[9.5px] text-slate-500">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {shortHash(doc.sha256, 6, 4)}
                      </span>
                    </div>
                  ))}
                  {pack.gst.docs.length === 0 && <p className="text-[11px] text-amber-700">GST scope consented, but no return documents are on file.</p>}
                </div>
              </section>
            ) : (
              <LockedCard title="GST Returns" message="GST scope not consented by the SME — turnover, variance and returns are hidden." className="flex-col" />
            )}

            {/* ITR JSON */}
            {pack.itr ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<FileJson className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="Parsed ITR .json"
                  subtitle="Auto-parsed, no ITR portal login"
                  badge={<Badge tone={pack.itr.summary ? 'emerald' : 'amber'}>{pack.itr.summary ? 'Parsed' : 'Missing'}</Badge>}
                />
                {pack.itr.summary ? (
                  <>
                    <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                      <SmallStat label="Gross turnover" value={formatLakhs(pack.itr.summary.grossTurnover)} />
                      <SmallStat label="Net profit" value={formatLakhs(pack.itr.summary.netProfit)} />
                      <SmallStat label="Tax paid" value={formatLakhs(pack.itr.summary.taxPaid)} />
                      <SmallStat label="Assessment year" value={`AY ${pack.itr.summary.assessmentYear}`} hint={pack.itr.summary.form} />
                    </div>
                    <div className="mt-3 flex-1 rounded-xl bg-slate-50 px-3 py-2.5">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">PAN · file · SHA-256</p>
                      <p className="mt-1 font-mono text-[11.5px] font-bold text-navy-950">{pack.itr.summary.pan}</p>
                      <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">{pack.itr.summary.fileName}</p>
                      <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {shortHash(pack.itr.summary.sha256, 12, 8)}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="mt-3.5 flex-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-[11.5px] leading-relaxed text-amber-900">
                    ITR scope is consented, but no parsed ITR .json is on file yet. Ask the SME to upload it in Document Locker.
                  </div>
                )}
              </section>
            ) : (
              <LockedCard title="Parsed ITR .json" message="ITR scope not consented by the SME — gross turnover, net profit, tax paid and PAN are hidden." className="flex-col" />
            )}

            {/* Balance Sheet + CA UDIN */}
            {pack.financials ? (
              <section className="card flex flex-col p-4">
                <CardHeader
                  icon={<Building2 className="h-[18px] w-[18px]" aria-hidden="true" />}
                  title="Financials & CA UDIN"
                  subtitle="Audited Balance Sheet & P&L"
                  badge={
                    <Badge tone={pack.financials.caCertification ? 'emerald' : 'amber'}>
                      {pack.financials.caCertification ? 'CA-Certified' : 'UDIN pending'}
                    </Badge>
                  }
                />
                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <SmallStat label="Book revenue" value={formatLakhs(pack.financials.bookRevenue)} />
                  <SmallStat label="EBITDA" value={formatLakhs(pack.financials.ebitda)} />
                  <SmallStat label="Net worth" value={formatLakhs(pack.financials.netWorth)} />
                  <SmallStat label="A&L net worth" value={pack.collateral ? formatLakhs(pack.collateral.assetLiability.netWorth) : 'Locked'} hint={pack.collateral ? 'From A&L scope' : 'Collateral scope not consented'} />
                </div>
                <div className="mt-3 flex-1 rounded-xl bg-slate-50 px-3 py-2.5">
                  {pack.financials.caCertification ? (
                    <>
                      <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        UDIN {pack.financials.caCertification.udin}
                      </p>
                      <p className="mt-1 text-[10.5px] font-semibold text-navy-950">
                        {pack.financials.caCertification.caName} · {pack.financials.caCertification.financialYear}
                      </p>
                      <p className="mt-1 break-all font-mono text-[9.5px] leading-relaxed text-slate-500">{shortHash(pack.financials.caCertification.stampHash, 24, 12)}</p>
                    </>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-amber-800">
                      Financials scope consented, but CA certification is pending. The CA can certify and attach UDIN in the CA Workbench.
                    </p>
                  )}
                </div>
              </section>
            ) : (
              <LockedCard title="Financials & CA UDIN" message="Financials scope not consented by the SME — Balance Sheet figures and CA UDIN status are hidden." className="flex-col" />
            )}
          </div>

          {/* AA cashflow */}
          {pack.aa && pack.memo.available && pack.memo.metrics ? (
            <section className="card min-w-0 p-5">
              <CardHeader
                icon={<Landmark className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="AA Bank Cashflow & underwriting ratios"
                subtitle="12-month linked-account cashflow, MAB, DSCR, leverage and conduct — consented AA summary"
                badge={<Badge tone="amber">Sandbox AA data</Badge>}
              />
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
                <SmallStat label="MAB" value={formatLakhs(pack.aa.mab)} hint={`${pack.aa.bankAccounts} linked a/c`} />
                <SmallStat label="Bank credits (12M)" value={formatLakhs(pack.aa.annualBankCredits)} />
                <SmallStat label="DSCR" value={pack.aa.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(pack.aa.dscr)}`} hint="Comfort ≥ 1.50×" />
                <SmallStat label="Current ratio" value={pack.aa.currentRatio >= 90 ? 'Nil CL' : `${formatRatioPlain(pack.aa.currentRatio)}`} hint="Comfort ≥ 1.33×" />
                <SmallStat label="Debt-to-equity" value={pack.aa.debtToEquity >= 90 ? 'Neg. NW' : `${formatRatioPlain(pack.aa.debtToEquity)}`} hint="Comfort ≤ 1.5×" />
                <SmallStat label="Discipline score" value={`${pack.aa.disciplineScore}/100`} hint={`${pack.aa.chequeBounces} cheque bounce${pack.aa.chequeBounces === 1 ? '' : 's'} · ${pack.aa.emiDelays} EMI delay${pack.aa.emiDelays === 1 ? '' : 's'}`} />
              </div>
              {pack.aa.gstBankVariancePct !== undefined && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                  <span>GST vs bank variance</span>
                  <Badge tone={pack.aa.gstBankVarianceFlag ? 'red' : 'emerald'}>{formatPct(pack.aa.gstBankVariancePct)}</Badge>
                  <span>· GSTR-3B overlay is shown because the GST scope is active.</span>
                </div>
              )}
              <div className="mt-4">
                <CashflowChart
                  financials={profile.financials}
                  now={now}
                  height={250}
                  showGst={scopeSet.has('gst')}
                  showBook={scopeSet.has('financials')}
                />
              </div>
            </section>
          ) : (
            <LockedCard
              title="AA Bank Cashflow & underwriting ratios"
              message="The AA Bank Summary scope is not included in the active consent. Bank cashflow, MAB, ratios, score, exposure and matched offers are unavailable in this BRE pack."
            />
          )}

          {/* Offline collateral & A&L */}
          {pack.collateral ? (
            <section className="card p-5">
              <CardHeader
                icon={<Building2 className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="Offline collateral, registry status & A&L net worth"
                subtitle="Physical records that are not available on online portals — hashed in the SME vault"
                badge={
                  <Badge tone={pack.collateral.pendingRegistryCount > 0 ? 'amber' : 'emerald'}>
                    {pack.collateral.govVerifiedCount} Gov-Verified · {pack.collateral.pendingRegistryCount} pending
                  </Badge>
                }
              />
              <div className="mt-4 grid gap-4 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-8">
                  {pack.collateral.docs.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-[11.5px] text-amber-900">
                      Collateral scope is consented, but no offline records are on file yet.
                    </p>
                  ) : (
                    pack.collateral.docs.map((doc) => {
                      const isAl = doc.category === 'Asset & Liability Statement';
                      return (
                        <div key={doc.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-extrabold text-navy-950">{doc.category}</p>
                            <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500">{doc.name} · {doc.period}</p>
                            <p className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                              <ShieldCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              {shortHash(doc.sha256, 14, 8)}
                              {doc.govRegistryRef && <span>· {doc.govRegistryRef}</span>}
                            </p>
                          </div>
                          {isAl ? (
                            <Badge tone={pack.financials?.caCertification ? 'navy' : 'slate'} className="shrink-0 self-start sm:self-auto">
                              {pack.financials?.caCertification ? 'CA-Certified' : 'On file'}
                            </Badge>
                          ) : doc.govVerified ? (
                            <Badge tone="emerald" className="shrink-0 self-start sm:self-auto">
                              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Gov-Verified
                            </Badge>
                          ) : (
                            <Badge tone="amber" dot className="shrink-0 self-start sm:self-auto">
                              Registry pending
                            </Badge>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="lg:col-span-4">
                  <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">Asset & Liability statement</p>
                    <dl className="mt-2.5 space-y-2 text-[11.5px]">
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-slate-500">Total assets</dt>
                        <dd className="font-mono font-extrabold text-emerald-700">{formatLakhs(pack.collateral.assetLiability.totalAssets)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-slate-500">Total liabilities</dt>
                        <dd className="font-mono font-extrabold text-amber-700">{formatLakhs(pack.collateral.assetLiability.totalLiabilities)}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t border-navy-100 pt-2">
                        <dt className="font-extrabold text-navy-950">Net worth</dt>
                        <dd className="font-mono text-[15px] font-extrabold text-navy-950">{formatLakhs(pack.collateral.assetLiability.netWorth)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2.5 text-[10px] leading-relaxed text-slate-500">
                      {pack.collateral.assetLiability.itemCount} A&L line items · live editor syncs net worth to underwriting and this pack.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <LockedCard
              title="Offline collateral & A&L net worth"
              message="Offline Collateral & A&L scope not consented by the SME — Land Patta, Lease, Trade License, registry status and A&L figures are hidden."
            />
          )}

          {/* Red flags */}
          {memo.available ? (
            <section className="card p-5">
              <CardHeader
                icon={<AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />}
                title="Red flags & mitigants in consented scope"
                subtitle="Findings derived only from the data scopes shared by the SME"
                badge={<Badge tone={memo.redFlags.length > 0 ? 'amber' : 'emerald'} dot>{memo.redFlags.length} in scope</Badge>}
              />
              {memo.redFlags.length === 0 ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <p className="text-[12px] leading-relaxed text-slate-700">
                    No material underwriting red flags within the consented scope. GST and documentation findings are included only if those scopes are shared.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid gap-2.5 lg:grid-cols-2">
                  {memo.redFlags.slice(0, 6).map((flag) => (
                    <article key={flag.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[12px] font-extrabold leading-snug text-navy-950">{flag.title}</p>
                        <Badge tone={flag.severity === 'critical' || flag.severity === 'high' ? 'red' : 'amber'} className="shrink-0">
                          {flag.severity}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{flag.detail}</p>
                      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-navy-950">
                        <strong className="font-bold">Mitigant:</strong> {flag.fix}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <LockedCard title="Red flags & mitigants" message="AA Bank Summary is not consented, so the underwriting red-flag engine is not run for this BRE pack." />
          )}
        </div>

        {/* Right column */}
        <aside className="space-y-4 xl:col-span-4">
          {/* BRE recommendation */}
          {memo.available && score && exposure && topOffer ? (
            <section className="card overflow-hidden border-emerald-200">
              <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-sky-400" aria-hidden="true" />
              <div className="p-5">
                <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  BRE decision summary
                </p>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Indicative eligible exposure</p>
                    <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-navy-950">{formatLakhs(exposure.total)}</p>
                  </div>
                  <Badge tone={score.total >= 75 ? 'emerald' : score.total >= 50 ? 'amber' : 'red'}>
                    {score.total}/100 · {score.band}
                  </Badge>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Best-fit facility</p>
                  <p className="mt-1 text-[12.5px] font-extrabold text-navy-950">
                    {topOffer.lenderName} — {topOffer.productName}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    Up to {formatLakhs(topOffer.maxLimit)} · {formatNumberIN(topOffer.rateMin, 2)}–{formatNumberIN(topOffer.rateMax, 2)}% p.a. · ~{topOffer.approvalProbability}% est. approval odds
                  </p>
                </div>
                {pack.stock && (
                  <div className="mt-2.5 rounded-xl border border-violet-200 bg-violet-50/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-violet-950">
                    <strong className="font-extrabold">Drawing power support:</strong> {formatLakhs(pack.stock.dp.finalDrawingPower)} eligible CC/OD DP ({formatLakhs(pack.stock.dp.stockDrawingPower)} stock + {formatLakhs(pack.stock.dp.eligibleReceivablesAfterMargin)} receivables). RBI IRACP: {pack.stock.dp.staleness} · {pack.stock.dp.statementAgeDays} days old.
                  </div>
                )}
                {pack.financials && (
                  <div
                    className={cn(
                      'mt-2.5 rounded-xl border px-3.5 py-2.5 text-[11px] leading-relaxed',
                      pack.financials.caCertification
                        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                        : 'border-amber-200 bg-amber-50/60 text-amber-950',
                    )}
                  >
                    <strong className="font-extrabold">CA UDIN:</strong>{' '}
                    {pack.financials.caCertification
                      ? `Certified — UDIN ${pack.financials.caCertification.udin} (${pack.financials.caCertification.financialYear}), stamp ${shortHash(pack.financials.caCertification.stampHash, 10, 6)}.`
                      : 'Pending — CA certification not yet attached. Treat financials as uncertified.'}
                  </div>
                )}
                <div className="mt-3 flex items-start gap-2 text-[10.5px] leading-relaxed text-slate-500">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>Consent verified · {memo.memoId} · model estimates are decision support, not a sanction letter.</span>
                </div>
              </div>
            </section>
          ) : (
            <LockedCard
              title="BRE decision summary"
              message="AA Bank Summary scope is not active. Readiness score, eligible exposure, matched offers and the BRE recommendation are locked."
            />
          )}

          {/* Stock & DP */}
          {pack.stock ? (
            <section className="card overflow-hidden">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                    <Package className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">AI Stock Statement &amp; Drawing Power</h3>
                    <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">SBI CC/OD format · AI-structured inventory</p>
                  </div>
                </div>
                <Badge
                  tone={pack.stock.dp.staleness === 'stale' ? 'red' : pack.stock.dp.staleness === 'approaching' ? 'amber' : 'emerald'}
                  className="shrink-0"
                >
                  {pack.stock.dp.staleness === 'stale' ? 'IRACP stale' : pack.stock.dp.staleness === 'approaching' ? 'IRACP approaching' : 'IRACP fresh'}
                </Badge>
              </div>
              <div className="p-5">
                <div className="rounded-2xl bg-gradient-to-br from-navy-900 to-navy-950 px-4 py-4 text-white">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.11em] text-navy-200">Final eligible drawing power</p>
                  <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight text-emerald-300">{formatLakhs(pack.stock.dp.finalDrawingPower)}</p>
                  <p className="mt-1.5 text-[11px] font-medium text-navy-200">
                    {formatNumberIN(pack.stock.dp.finalDrawingPower, 2)} Lakhs · statement dated {formatDate(pack.stock.statement.statementDate)} · {pack.stock.dp.statementAgeDays} days old
                  </p>
                </div>
                <dl className="mt-4 space-y-0">
                  {[
                    ['Total stock value (lower of cost / market)', pack.stock.dp.totalStockValue],
                    ['Less: Unpaid sundry creditors', -pack.stock.dp.unpaidCreditors],
                    ['Paid stock value', pack.stock.dp.paidStockValue],
                    [`Less: Bank margin @ ${formatNumberIN(pack.stock.dp.bankMarginPct, 0)}%`, -pack.stock.dp.bankMarginAmount],
                    ['Net stock drawing power', pack.stock.dp.stockDrawingPower],
                    ['Eligible receivables (< 90 days)', pack.stock.dp.eligibleReceivables],
                    [`Less: Receivable margin @ ${formatNumberIN(pack.stock.dp.receivableMarginPct, 0)}%`, -(pack.stock.dp.eligibleReceivables - pack.stock.dp.eligibleReceivablesAfterMargin)],
                    ['Eligible receivables after margin', pack.stock.dp.eligibleReceivablesAfterMargin],
                  ].map(([label, value], index) => (
                    <div key={String(label)} className={cn('flex items-baseline justify-between gap-3 border-b border-slate-100 py-2 last:border-0', index === 4 && 'font-extrabold')}>
                      <dt className={cn('text-[11px] leading-snug', index === 4 ? 'text-navy-950' : 'font-medium text-slate-600')}>{label}</dt>
                      <dd className={cn('shrink-0 font-mono text-[11.5px]', index === 4 ? 'font-extrabold text-navy-950' : 'font-semibold text-slate-600')}>
                        {Number(value) < 0 ? '− ' : ''}
                        {formatNumberIN(Math.abs(Number(value)), 2)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <details className="group mt-3 rounded-xl border border-slate-200 bg-slate-50/60">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[11.5px] font-bold text-navy-950">
                    <span>Stock items ({pack.stock.statement.items.length})</span>
                    <span className="text-[10.5px] font-semibold text-slate-400 group-open:hidden">Show</span>
                    <span className="hidden text-[10.5px] font-semibold text-slate-400 group-open:inline">Hide</span>
                  </summary>
                  <div className="border-t border-slate-200 px-3.5 py-2.5">
                    <ul className="space-y-1.5">
                      {pack.stock.statement.items.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 text-[10.5px]">
                          <span className="min-w-0 font-medium text-slate-600">
                            <span className="font-bold text-navy-950">{item.name}</span> · {item.category} · {formatNumberIN(item.quantity, 0)} units @ ₹{formatNumberIN(Math.min(item.unitCost, item.marketValue || item.unitCost), 0)}
                          </span>
                          <span className="shrink-0 font-mono font-bold text-navy-950">{formatLakhs(pack.stock?.dp.itemValues[item.id] ?? 0)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
                {pack.stock.dp.staleness !== 'fresh' && (
                  <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {pack.stock.dp.staleness === 'stale'
                      ? `Stock statement is ${pack.stock.dp.statementAgeDays} days old — exceeds the 90-day RBI IRACP freshness norm. Refresh before credit committee.`
                      : `Stock statement is ${pack.stock.dp.statementAgeDays} days old — approaching the 90-day RBI IRACP limit (${pack.stock.dp.daysToStale} days left). Refresh before sanction.`}
                  </p>
                )}
              </div>
            </section>
          ) : (
            <LockedCard
              title="AI Stock Statement & Drawing Power"
              message="Stock Statement & Drawing Power scope not consented by the SME — inventory, margins and drawing power are hidden."
            />
          )}

          {/* Consent conditions */}
          <section className="card p-5">
            <h3 className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-navy-950">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Consent &amp; verification
            </h3>
            <dl className="mt-3 space-y-2">
              {[
                ['Consent expires', `${formatDateTime(expiresAt)} (${formatExpiryRemaining(expiresAt, now)})`],
                ['Access mode', readOnly ? 'Read-only · downloads disabled' : 'Download & print allowed'],
                ['Consent token', pack.access.latestActive ? shortHash(pack.access.latestActive.token, 16, 10) : '—'],
                ['Shared docs', `${pack.sharedDocs.length} hash-verified documents`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                  <dt className="shrink-0 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
                  <dd className="break-words text-right text-[11px] font-bold text-navy-950">{value}</dd>
                </div>
              ))}
            </dl>
            {pack.access.latestActive && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <span className="font-mono text-[10px] text-slate-500">{shortHash(pack.access.latestActive.token, 20, 12)}</span>
                <CopyButton text={pack.access.latestActive.token} compact />
              </div>
            )}
            <p className="mt-3 text-[10.5px] leading-relaxed text-slate-400">
              Every section above is gated by the active consent scopes. Revoking consent or expiry locks this page immediately; unconsented data is never loaded into the pack.
            </p>
          </section>
        </aside>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: AA, GSTN, EntityLocker, registry stamps and CA UDIN are simulated; IFSC / PIN verification use live public APIs when online. Model outputs (score, exposure, drawing power, approval odds) are decision support, not a sanction letter. Lenders must complete independent credit, legal and technical verification.
      </p>
    </div>
  );
}
