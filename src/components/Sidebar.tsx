import { useState, type ComponentType } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Calculator,
  Download,
  FileText,
  Landmark,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Package,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Umbrella,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  BRAND_BYLINE,
  BRAND_URL,
  CA_MEMBERSHIP_NO,
  OFFLINE_COLLATERAL_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
  VERIFIER_CREDENTIALS,
  getLender,
} from '../data/catalog';
import { getLenderAccess } from '../lib/access';
import { evaluateInsurance, getInsuranceSummary } from '../lib/insurance';
import { computeStockDP } from '../lib/stock';
import {
  formatNumberIN,
  getConsentStatus,
  initials,
} from '../lib/format';
import type { PageId } from '../types';
import { Button, Modal, cn } from './ui';

interface NavItemDef {
  id: PageId;
  label: string;
  icon: ComponentType<{ className?: string }>;
  meta?: string;
  alert?: boolean;
}

interface NavSectionDef {
  label: string;
  items: NavItemDef[];
}

export function Sidebar() {
  const {
    state,
    profile,
    analytics,
    now,
    role,
    page,
    sidebarOpen,
    setSidebarOpen,
    navigate,
    openSettings,
    openExport,
    resetDemoData,
  } = useApp();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const activeConsents = profile.consents.filter(
    (consent) => getConsentStatus(consent, now) === 'active',
  );
  const activeLender = getLender(state.activeLenderId);
  const lenderAccess = getLenderAccess(profile, state.activeLenderId, now);
  const verifier = VERIFIER_CREDENTIALS[profile.state] ?? {
    node: `${profile.state} e-Registry Node`,
    officer: 'Registry Verifier',
    id: 'GOV-IN-0412',
  };

  const offlineDocs = profile.docs.filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category));
  const pendingRegistryMine = offlineDocs.filter(
    (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && !doc.govVerified,
  ).length;
  const pendingRegistryAll = Object.values(state.profiles).reduce(
    (total, client) =>
      total +
      client.docs.filter(
        (doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category) && !doc.govVerified,
      ).length,
    0,
  );
  const mainDocsCount = profile.docs.length - offlineDocs.length;
  const stockDP = computeStockDP(profile.stockStatement, now);
  const insuranceEvaluation = evaluateInsurance(profile, now);
  const insuranceSummary = getInsuranceSummary(insuranceEvaluation);
  const clients = Object.values(state.profiles);
  const certifiedClients = clients.filter((client) => Boolean(client.caCertification)).length;

  const smeSections: NavSectionDef[] = [
    {
      label: 'Workspace',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'locker', label: 'Document Locker', icon: FileText, meta: String(mainDocsCount) },
        {
          id: 'collateral',
          label: 'Offline Collateral',
          icon: Building2,
          meta: String(offlineDocs.length),
          alert: pendingRegistryMine > 0,
        },
        {
          id: 'stock-dp',
          label: 'Stock & DP Builder',
          icon: Package,
          meta: `${formatNumberIN(stockDP.finalDrawingPower, 0)}L`,
        },
        {
          id: 'reconciler',
          label: 'AA Reconciler',
          icon: Landmark,
          alert: analytics.metrics.gstBankVarianceFlag,
        },
        { id: 'credit', label: 'Credit Analyzer', icon: Sparkles, meta: String(analytics.score.total) },
      ],
    },
    {
      label: 'Share & Comply',
      items: [
        {
          id: 'consents',
          label: 'Consent Manager',
          icon: ShieldCheck,
          meta: String(activeConsents.length),
        },
        {
          id: 'compliance',
          label: 'Compliance Copilot',
          icon: Receipt,
          alert: analytics.compliance.overdueCount > 0,
          meta: analytics.compliance.overdueCount > 0 ? String(analytics.compliance.overdueCount) : undefined,
        },
        {
          id: 'insurance',
          label: 'Insurance',
          icon: Umbrella,
          alert: insuranceSummary.needsAction,
          meta: insuranceEvaluation.policy ? (insuranceSummary.needsAction ? 'Action' : 'Active') : 'New',
        },
        {
          id: 'contact-desk',
          label: 'Contact Desk',
          icon: MessageSquare,
          meta: String(profile.contactActivity.length),
        },
      ],
    },
  ];

  const caSections: NavSectionDef[] = [
    {
      label: 'CA Workbench',
      items: [
        {
          id: 'ca-workbench',
          label: 'CA Workbench',
          icon: Calculator,
          meta: String(clients.length),
        },
      ],
    },
  ];

  const lenderSections: NavSectionDef[] = [
    {
      label: 'Underwriter workspace',
      items: [
        { id: 'bre-pack', label: 'BRE Underwriting Pack', icon: LayoutDashboard },
        { id: 'lender-data-room', label: 'Lender Data Room', icon: Lock },
        { id: 'lender-memo', label: 'Credit Exposure Memo', icon: Sparkles },
      ],
    },
  ];

  const verifierSections: NavSectionDef[] = [
    {
      label: 'Registry desk',
      items: [
        {
          id: 'verifier-queue',
          label: 'Registry Queue',
          icon: BadgeCheck,
          meta: String(pendingRegistryAll),
          alert: pendingRegistryAll > 0,
        },
      ],
    },
  ];

  const sections =
    role === 'sme'
      ? smeSections
      : role === 'ca'
        ? caSections
        : role === 'lender'
          ? lenderSections
          : verifierSections;

  const workspaceCard =
    role === 'sme'
      ? {
          avatar: initials(profile.shortName),
          title: profile.shortName,
          subtitle: profile.gstin,
          mono: true,
          left: 'Verified vault',
          right: profile.entityType,
        }
      : role === 'ca'
        ? {
            avatar: initials(profile.ca.name.replace(/^CA\s+/i, '')),
            title: profile.ca.name,
            subtitle: `${profile.ca.firm} · M.No. ${CA_MEMBERSHIP_NO}`,
            mono: false,
            left: `${certifiedClients}/${clients.length} CA-Certified`,
            right: 'Review desk',
          }
        : role === 'lender'
          ? {
              avatar: activeLender.short.slice(0, 2),
              title: activeLender.name,
              subtitle: `${activeLender.category} · BRE Credit Desk`,
              mono: false,
              left: lenderAccess.hasAccess ? 'Consent active' : 'No active consent',
              right: `${activeConsents.length} active`,
            }
          : {
              avatar: 'GV',
              title: verifier.node,
              subtitle: `Verifier ID ${verifier.id}`,
              mono: false,
              left: `${pendingRegistryAll} pending`,
              right: 'Gov-Verifier',
            };

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetDemoData();
      setResetOpen(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy-950/60 backdrop-blur-[2px] animate-fadeIn lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col overflow-hidden bg-gradient-to-b from-[#07182C] via-[#0B1F3A] to-[#102A4C] text-white shadow-2xl transition-transform duration-300 ease-out lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Brand */}
        <div className="flex items-center justify-between gap-3 px-5 pb-4 pt-5">
          <button
            type="button"
            onClick={() => navigate(role === 'sme' ? 'overview' : role === 'ca' ? 'ca-workbench' : role === 'lender' ? 'bre-pack' : 'verifier-queue')}
            className="flex items-center gap-3 text-left focus-visible:outline-none"
          >
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-white/[0.07] shadow-inner">
              <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-[15px] font-extrabold leading-tight tracking-tight text-white">
                SME Credit Locker
              </span>
              <span className="mt-0.5 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-navy-300">
                Business Credit Vault
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-navy-200 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Workspace / actor card */}
        <div className="mx-4 mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.055] p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-[12px] font-extrabold text-navy-950 shadow-sm">
              {workspaceCard.avatar}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-white">{workspaceCard.title}</p>
              <p className={cn('mt-0.5 truncate text-[10px] text-navy-300', workspaceCard.mono && 'font-mono')}>
                {workspaceCard.subtitle}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-[10.5px] font-bold',
                role === 'lender' && !lenderAccess.hasAccess ? 'text-amber-300' : 'text-emerald-300',
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full shadow-[0_0_0_3px_rgba(52,211,153,0.15)]',
                  role === 'lender' && !lenderAccess.hasAccess ? 'bg-amber-400' : 'bg-emerald-400',
                )}
              />
              {workspaceCard.left}
            </span>
            <span className="truncate text-[10.5px] font-semibold text-navy-300">{workspaceCard.right}</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-4 pb-3">
          {role === 'lender' && (
            <div className="rounded-xl border border-sky-400/15 bg-sky-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-sky-200">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Consent-gated BRE session
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                One screen replaces multi-tab portal logins. Only consented scopes load; revocation locks access immediately.
              </p>
            </div>
          )}
          {role === 'ca' && (
            <div className="rounded-xl border border-violet-400/15 bg-violet-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-violet-200">
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                CA review &amp; UDIN desk
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                Certify financials to attach a simulated UDIN + SHA-256 stamp and mark the SME locker CA-Certified.
              </p>
            </div>
          )}
          {role === 'verifier' && (
            <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.07] px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-200">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Registry attestation desk
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-navy-200">
                Inspect SHA-256 hashes of physical records and stamp registry verification for Land Patta, Lease and Trade License.
              </p>
            </div>
          )}

          {sections.map((section) => (
            <div key={section.label}>
              <p className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-[0.14em] text-navy-300/80">
                {section.label}
              </p>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn('nav-item group', active ? 'nav-item-active' : 'nav-item-idle')}
                    >
                      <Icon
                        className={cn(
                          'h-[18px] w-[18px] shrink-0 transition-colors',
                          active ? 'text-emerald-300' : 'text-navy-300 group-hover:text-emerald-300',
                        )}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.alert && (
                        <span
                          className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.15)]"
                          title="Needs attention"
                        />
                      )}
                      {item.meta && (
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none',
                            item.alert
                              ? 'bg-red-400/20 text-red-200'
                              : active
                                ? 'bg-emerald-400/15 text-emerald-200'
                                : 'bg-white/[0.07] text-navy-200',
                          )}
                        >
                          {item.meta}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer actions */}
        <div className="border-t border-white/[0.07] bg-navy-950/30 px-4 py-4">
          {role === 'sme' && (
            <button
              type="button"
              onClick={openExport}
              className="mb-2.5 flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.09] px-3 py-2.5 text-left text-[12.5px] font-bold text-emerald-100 transition hover:border-emerald-400/40 hover:bg-emerald-400/[0.15]"
            >
              <span className="inline-flex items-center gap-2">
                <Download className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Export Verifiable Credit Pack
              </span>
            </button>
          )}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={openSettings}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] font-semibold text-navy-100/80 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Settings className="h-4 w-4 text-navy-300" aria-hidden="true" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] font-semibold text-navy-100/80 transition hover:bg-white/[0.06] hover:text-white"
            >
              <RotateCcw className="h-4 w-4 text-navy-300" aria-hidden="true" />
              Reset Demo Data
            </button>
          </div>
          <div className="mt-3 border-t border-white/[0.06] px-3 pt-2.5">
            <p className="text-[10px] font-medium leading-relaxed text-navy-300/70">
              Sandbox-ready · v2.0 · Connectors &amp; payments simulated. Data stays in this browser.
            </p>
            <a
              href={BRAND_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold tracking-wide text-navy-200/80 transition hover:text-emerald-200"
            >
              {BRAND_BYLINE}
            </a>
          </div>
        </div>
      </aside>

      <Modal
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
        title="Reset demo data?"
        subtitle="This restores both seeded SME profiles, clears uploaded documents, offline collateral, stock statements, consents and certifications created in this browser, and returns you to SME Owner View."
        icon={<AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />}
        size="md"
        closeOnBackdrop={!resetting}
        hideClose={resetting}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)} disabled={resetting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleReset()} disabled={resetting}>
              <RotateCcw className={cn('h-4 w-4', resetting && 'animate-spin')} aria-hidden="true" />
              {resetting ? 'Resetting…' : 'Reset Demo Data'}
            </Button>
          </>
        }
      >
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] leading-relaxed text-amber-900">
          <strong>What gets reset:</strong> financial overrides, imported CSV/JSON data, uploaded files, ITR JSON parser output, A&amp;L edits, stock statements, AA links, consents, UDIN certifications, registry stamps, audit log, filing payments and CA sync status. Your Fireworks API key (if saved) is kept.
        </div>
      </Modal>
    </>
  );
}
