import { useState, type ComponentType, type ReactNode } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Calculator,
  ChevronDown,
  Landmark,
  Lock,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRE_OFFICER_CREDENTIALS, LENDERS, getLender } from '../data/catalog';
import { getActorCredentials } from '../data/roles';
import type { PageId, ProfileId, Role } from '../types';
import { AddBusinessModal } from './AddBusinessModal';
import { Toggle, cn } from './ui';

const PAGE_META: Record<PageId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Credit Command Center',
    subtitle: 'Live credit health, cashflow and next best actions',
  },
  locker: {
    title: 'Business Document Locker',
    subtitle: 'SHA-256 verified vault · ITR .json parser · sandbox connectors',
  },
  collateral: {
    title: 'Offline Collateral',
    subtitle: 'Physical records, registry status, GSTIN/PIN checks and A&L net worth',
  },
  'stock-dp': {
    title: 'Stock & DP Builder',
    subtitle: 'AI-structured stock statement, drawing power and RBI IRACP freshness',
  },
  reconciler: {
    title: 'Account Aggregator Reconciler',
    subtitle: '12-month bank cashflow reconciled against GST and books',
  },
  credit: {
    title: 'AI Credit Analyzer',
    subtitle: 'Readiness score, eligible exposure, rejection shield and matched lenders',
  },
  consents: {
    title: 'Consent Manager',
    subtitle: 'Granular, revocable data sharing with an immutable audit trail',
  },
  compliance: {
    title: 'Compliance & CA Copilot',
    subtitle: 'Filing tracker, click-only tax payments and auto-CA sync',
  },
  insurance: {
    title: 'Insurance & Bank Clause',
    subtitle: 'Bank-insisted cover, published insurer marketplace, policy vault and underinsurance checks',
  },
  'contact-desk': {
    title: 'Contact Desk',
    subtitle: 'Quick messages to your CA, Bank RM / BRE Partner and Insurer',
  },
  'ca-workbench': {
    title: 'CA Workbench',
    subtitle: 'Assigned clients, GST/ITR/BS reconciliation, ITC register and UDIN certification',
  },
  'bre-pack': {
    title: 'BRE Underwriting Pack',
    subtitle: 'Single-screen ₹10L+ BRE pack assembled from consent-approved data',
  },
  'lender-data-room': {
    title: 'Lender Data Room',
    subtitle: 'Consent-gated borrower documents and verified hashes',
  },
  'lender-memo': {
    title: 'Credit Memo',
    subtitle: 'AI Credit Exposure Memo generated from consented data only',
  },
  'verifier-queue': {
    title: 'Registry Verification Queue',
    subtitle: 'Physical records, file hashes and Gov-Verified stamps',
  },
};

interface RoleOption {
  id: Role;
  shortLabel: string;
  fullLabel: string;
  icon: ComponentType<{ className?: string }>;
}

const ROLE_OPTIONS: RoleOption[] = [
  { id: 'sme', shortLabel: 'SME Owner', fullLabel: 'SME Owner', icon: Briefcase },
  { id: 'ca', shortLabel: 'CA', fullLabel: 'Chartered Accountant', icon: Calculator },
  { id: 'lender', shortLabel: 'Bank / BRE', fullLabel: 'Bank / NBFC / BRE Partner', icon: Landmark },
  { id: 'verifier', shortLabel: 'Verifier', fullLabel: 'Government / Registry Verifier', icon: BadgeCheck },
];

function SelectShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative inline-flex items-center">
      {children}
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
    </div>
  );
}

export function TopBar() {
  const {
    state,
    profile,
    analytics,
    role,
    page,
    settings,
    setRole,
    setRoleLoginLocked,
    logoutRole,
    switchProfile,
    switchLender,
    setSidebarOpen,
    openSettings,
  } = useApp();
  const [addBusinessOpen, setAddBusinessOpen] = useState(false);
  const meta = PAGE_META[page];
  const activeLender = getLender(state.activeLenderId);
  const credentials = getActorCredentials(role, profile, activeLender);
  const ActiveRoleIcon = ROLE_OPTIONS.find((option) => option.id === role)?.icon ?? Briefcase;
  const authLocked = state.roleLoginLocked;
  const activeRoleLabel = ROLE_OPTIONS.find((option) => option.id === role)?.fullLabel ?? role;

  return (
    <>
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      {/* Production Auth Preview / Demo Mode banner */}
      <div
        className={cn(
          'flex flex-col gap-2 border-b px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8',
          authLocked
            ? 'border-amber-200/80 bg-amber-50/90'
            : 'border-emerald-200/70 bg-emerald-50/80',
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg',
              authLocked ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white',
            )}
          >
            {authLocked ? (
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
          <p className="min-w-0 text-[11px] leading-snug text-navy-900">
            <strong className="font-extrabold">
              {authLocked ? 'Production Auth Preview' : 'Demo Mode'}
            </strong>{' '}
            <span className="font-medium text-slate-600">
              {authLocked
                ? `Signed in as ${activeRoleLabel} — isolated workspace. Sign out to switch roles.`
                : '1-click 4-role switcher active for Buildathon judges. Real businesses, backups and CA/Bank workflows are live.'}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-auto">
          {authLocked && (
            <button
              type="button"
              onClick={logoutRole}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10.5px] font-bold text-amber-900 transition hover:bg-amber-100"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          )}
          <span className="text-[10.5px] font-bold text-navy-900">Lock to Role Login Screen</span>
          <Toggle
            checked={authLocked}
            onChange={(next) => setRoleLoginLocked(next)}
            label="Lock to Role Login Screen"
            size="sm"
          />
        </div>
      </div>

      {/* Row 1: page title + 4-role portal switcher */}
      <div className="flex flex-col gap-3 px-4 pb-2.5 pt-3 sm:px-6 xl:flex-row xl:items-center xl:justify-between xl:gap-4 lg:px-8">
        <div className="flex min-w-0 items-center gap-3 xl:flex-1">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900 shadow-sm transition hover:bg-slate-50 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[17px] font-extrabold tracking-tight text-navy-950 sm:text-[19px]">
                {meta.title}
              </h1>
              {role !== 'sme' && (
                <span className="hidden items-center rounded-full bg-sky-50 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-sky-700 ring-1 ring-inset ring-sky-600/15 2xl:inline-flex">
                  {role === 'ca' ? 'CA portal' : role === 'lender' ? 'Underwriter portal' : 'Registry portal'}
                </span>
              )}
            </div>
            <p className="mt-0.5 hidden truncate text-[12px] font-medium text-slate-500 sm:block">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2 sm:gap-2.5 xl:shrink-0 xl:flex-nowrap">
          {!authLocked ? (
            <div
              className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200"
              role="group"
              aria-label="Portal role switcher — SME Owner, Chartered Accountant, Bank / NBFC / BRE Partner, Government / Registry Verifier"
            >
              {ROLE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = role === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setRole(option.id)}
                    aria-pressed={active}
                    title={option.fullLabel}
                    className={cn(
                      'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-bold transition-all sm:px-3 sm:text-xs',
                      active
                        ? 'bg-navy-900 text-white shadow-sm'
                        : 'text-slate-500 hover:bg-white/60 hover:text-navy-900',
                    )}
                  >
                    <Icon className={cn('h-3.5 w-3.5', active ? 'text-emerald-300' : 'text-slate-400')} aria-hidden="true" />
                    <span className="hidden 2xl:inline">{option.fullLabel}</span>
                    <span className="2xl:hidden">{option.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5">
              <ActiveRoleIcon className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              <span className="text-[11px] font-extrabold text-amber-950">{activeRoleLabel}</span>
              <button
                type="button"
                onClick={logoutRole}
                className="ml-1 inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-amber-900 ring-1 ring-inset ring-amber-200 transition hover:bg-amber-100"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={openSettings}
            className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-navy-900"
            aria-label="Open settings"
            title="Settings"
          >
            <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            {settings.fireworksApiKey && (
              <span
                className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
                title="Fireworks Nexus Live enabled with saved key"
              />
            )}
          </button>
        </div>
      </div>

      {/* Row 2: compact role login banner + context selectors */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="flex flex-col gap-2 px-4 py-2 sm:px-6 xl:flex-row xl:items-center xl:justify-between xl:gap-4 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-navy-800 shadow-sm ring-1 ring-slate-200">
              <ActiveRoleIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-extrabold text-navy-950">
                {credentials.name}
                <span className="font-semibold text-slate-500"> · {credentials.primary}</span>
              </p>
              <p className="truncate text-[10.5px] font-medium text-slate-500">
                {credentials.secondary} · {credentials.permissions}
              </p>
            </div>
            <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-navy-800 ring-1 ring-inset ring-slate-200 2xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {credentials.badge}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
            {role !== 'verifier' && authLocked && role === 'sme' ? (
              <span className="inline-flex h-9 max-w-[280px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-navy-950 shadow-sm">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="truncate">{profile.name}</span>
                <span className="hidden font-mono text-[10px] font-semibold text-slate-400 sm:inline">· {profile.gstin}</span>
              </span>
            ) : role !== 'verifier' ? (
              <>
                <SelectShell>
                  <label className="sr-only" htmlFor="borrower-select">
                    {role === 'ca' ? 'Active SME client' : role === 'lender' ? 'Active borrower profile' : 'Active borrower profile'}
                  </label>
                  <select
                    id="borrower-select"
                    value={state.activeProfileId}
                    onChange={(event) => switchProfile(event.target.value as ProfileId)}
                    className={cn(
                      'h-9 max-w-[200px] appearance-none rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-[11.5px] font-bold text-navy-950 shadow-sm transition hover:border-slate-300 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15',
                      role === 'lender' ? 'xl:max-w-[190px]' : 'xl:max-w-[236px]',
                    )}
                  >
                    {Object.values(state.profiles).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </SelectShell>
                {role === 'sme' && !authLocked && (
                  <button
                    type="button"
                    onClick={() => setAddBusinessOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[11.5px] font-extrabold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add New Business
                  </button>
                )}
              </>
            ) : null}

            {role === 'lender' && !authLocked && (
              <SelectShell>
                <label className="sr-only" htmlFor="lender-select">
                  Active lender
                </label>
                <select
                  id="lender-select"
                  value={state.activeLenderId}
                  onChange={(event) => switchLender(event.target.value)}
                  className="h-9 max-w-[160px] appearance-none rounded-xl border border-navy-200 bg-navy-50/60 pl-3 pr-8 text-[11.5px] font-bold text-navy-950 shadow-sm transition hover:border-navy-300 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                >
                  {LENDERS.map((lender) => (
                    <option key={lender.id} value={lender.id}>
                      {lender.name} · {lender.category}
                    </option>
                  ))}
                </select>
              </SelectShell>
            )}
            {role === 'lender' && authLocked && (
              <span className="inline-flex h-9 max-w-[240px] items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-50/60 px-3 text-[11.5px] font-bold text-navy-950 shadow-sm">
                <Landmark className="h-3.5 w-3.5 shrink-0 text-navy-600" aria-hidden="true" />
                <span className="truncate">{activeLender.name} · {activeLender.category}</span>
                <span className="hidden font-mono text-[10px] font-semibold text-slate-500 xl:inline">
                  · {(BRE_OFFICER_CREDENTIALS[activeLender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc).empId}
                </span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="sr-only" aria-live="polite">
        Active portal: {credentials.name}. Viewing {profile.name}. Readiness score {analytics.score.total} out of 100.
      </div>
    </header>
    <AddBusinessModal open={addBusinessOpen} onClose={() => setAddBusinessOpen(false)} />
    </>
  );
}
