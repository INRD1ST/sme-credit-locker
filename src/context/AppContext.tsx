// @refresh reset
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import {
  CA_MEMBERSHIP_NO,
  CONSENT_SCOPES,
  DOC_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
  SESSION_KEY,
  SETTINGS_KEY,
  STORAGE_KEY,
  getLender,
  getScope,
} from '../data/catalog';
import { ROLE_HOME_PAGE, isPageAllowed } from '../data/roles';
import { getLenderAccess } from '../lib/access';
import { createPaymentReceipt, type CaBrief, type PaymentReceipt } from '../lib/compliance';
import { randomHex, sha256Hex, stableStringify } from '../lib/crypto';
import { deleteFileBlob } from '../lib/files';
import { computeAnalytics } from '../lib/finance';
import { checkAnalyzeProxy } from '../lib/fireworks';
import {
  expiryFromOption,
  expiryOptionLabel,
  formatLakhs,
  getPeriodLabels,
  makeId,
  round2,
} from '../lib/format';
import { buildDemoState, isPersistedState } from '../lib/seed';
import type {
  AppSettings,
  AppState,
  AssetLiabilityItem,
  AuditAction,
  AuditActor,
  AuditEvent,
  BankAccount,
  CaCertification,
  ConsentExpiryOption,
  ConsentGrant,
  ConsentScopeId,
  Financials,
  ItrJsonSummary,
  PageId,
  PaymentMode,
  Profile,
  ProfileId,
  Role,
  StockStatement,
  ToastItem,
  VaultDocument,
} from '../types';

export interface AuditInput {
  actor: AuditActor;
  action: AuditAction;
  detail: string;
  lenderId?: string;
  token?: string;
}

export interface CreateConsentInput {
  lenderId: string;
  scopes: ConsentScopeId[];
  expiryOption: ConsentExpiryOption;
  readOnly: boolean;
  purpose: string;
}

export interface FinancialUpdateMeta {
  action: 'data_imported' | 'financials_updated';
  detail: string;
}

interface AppContextValue {
  state: AppState;
  profile: Profile;
  analytics: ReturnType<typeof computeAnalytics>;
  now: Date;
  role: Role;
  page: PageId;
  settings: AppSettings;
  sidebarOpen: boolean;
  settingsOpen: boolean;
  exportOpen: boolean;
  consentComposerOpen: boolean;
  consentPrefillLender: string | null;
  proxyAvailable: boolean;
  toasts: ToastItem[];
  navigate: (page: PageId) => void;
  setRole: (role: Role) => void;
  switchProfile: (profileId: ProfileId) => void;
  switchLender: (lenderId: string) => void;
  previewAsLender: (lenderId: string) => void;
  setSidebarOpen: (open: boolean) => void;
  openSettings: () => void;
  closeSettings: () => void;
  openExport: () => void;
  closeExport: () => void;
  openConsentComposer: (lenderId?: string) => void;
  closeConsentComposer: () => void;
  saveSettings: (apiKey: string, remember: boolean) => void;
  clearApiKey: () => void;
  addUploadedDocument: (doc: VaultDocument) => Promise<void>;
  upsertFetchedDocuments: (docs: VaultDocument[], detail: string) => Promise<void>;
  applyFinancials: (patch: Partial<Financials>, meta: FinancialUpdateMeta) => void;
  applyItrJson: (summary: ItrJsonSummary, doc: VaultDocument, patch: Partial<Financials>) => Promise<void>;
  updateAssetLiability: (items: AssetLiabilityItem[]) => void;
  updateStockStatement: (statement: StockStatement) => void;
  certifyFinancials: (profileId: ProfileId) => Promise<CaCertification>;
  stampRegistryVerification: (profileId: ProfileId, docId: string) => Promise<{ registryRef: string; stampHash: string } | null>;
  updateBusinessProfile: (
    patch: Partial<Pick<Profile, 'gstin' | 'pan' | 'addressLine' | 'city' | 'state' | 'pincode'>>,
  ) => void;
  linkBankAccounts: (accounts: BankAccount[], detail: string) => Promise<void>;
  syncAA: () => Promise<void>;
  createConsent: (input: CreateConsentInput) => Promise<ConsentGrant>;
  revokeConsent: (consentId: string) => void;
  payFiling: (filingId: string, mode: PaymentMode) => Promise<PaymentReceipt | null>;
  sendCaBrief: (brief: CaBrief) => void;
  logAuditEvent: (input: AuditInput) => Promise<void>;
  toast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  resetDemoData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function BootSplash() {
  return (
    <div className="hero-grid flex min-h-screen items-center justify-center bg-navy-950 px-6">
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/30 bg-white/[0.06] shadow-lift">
          <ShieldCheck className="h-8 w-8 text-emerald-400" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">SME Credit Locker</h1>
        <p className="mt-1.5 text-sm font-medium text-navy-200">Business Credit Vault · Consent-first Lender Data Room</p>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-navy-100">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
          Verifying vault &amp; computing SHA-256 fingerprints…
        </div>
      </div>
    </div>
  );
}

interface BootPayload {
  state: AppState;
  settings: AppSettings;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<BootPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let nextState: AppState | null = null;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isPersistedState(parsed)) nextState = parsed;
        }
      } catch {
        nextState = null;
      }
      if (!nextState) {
        nextState = await buildDemoState(new Date());
      }

      let nextSettings: AppSettings = { fireworksApiKey: '', rememberKey: true };
      try {
        const rawSettings = localStorage.getItem(SETTINGS_KEY);
        if (rawSettings) {
          const parsed = JSON.parse(rawSettings) as Partial<AppSettings>;
          if (parsed.rememberKey === false) {
            const sessionKey = sessionStorage.getItem(SESSION_KEY) ?? '';
            nextSettings = { fireworksApiKey: sessionKey, rememberKey: false };
          } else {
            nextSettings = {
              fireworksApiKey: typeof parsed.fireworksApiKey === 'string' ? parsed.fireworksApiKey : '',
              rememberKey: true,
            };
          }
        } else {
          const sessionKey = sessionStorage.getItem(SESSION_KEY);
          if (sessionKey) nextSettings = { fireworksApiKey: sessionKey, rememberKey: false };
        }
      } catch {
        nextSettings = { fireworksApiKey: '', rememberKey: true };
      }

      if (!cancelled) setBoot({ state: nextState, settings: nextSettings });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!boot) return <BootSplash />;
  return <LoadedAppProvider initial={boot}>{children}</LoadedAppProvider>;
}

function LoadedAppProvider({ initial, children }: { initial: BootPayload; children: ReactNode }) {
  const [state, setState] = useState<AppState>(initial.state);
  const [settings, setSettings] = useState<AppSettings>(initial.settings);
  const [now, setNow] = useState<Date>(() => new Date());
  const [role, setRoleState] = useState<Role>('sme');
  const [page, setPage] = useState<PageId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [consentComposerOpen, setConsentComposerOpen] = useState(false);
  const [consentPrefillLender, setConsentPrefillLender] = useState<string | null>(null);
  const [proxyAvailable, setProxyAvailable] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const quotaWarned = useRef(false);

  const profile = state.profiles[state.activeProfileId];
  const analytics = useMemo(() => computeAnalytics(profile, now), [profile, now]);

  /* ----------------------------- clock ----------------------------- */
  useEffect(() => {
    const tick = () => setNow(new Date());
    const interval = window.setInterval(tick, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  /* -------------------- Vercel Fireworks proxy probe ---------------- */
  useEffect(() => {
    let cancelled = false;
    void checkAnalyzeProxy().then((status) => {
      if (!cancelled) setProxyAvailable(status.available);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /* --------------------------- toasts ------------------------------ */
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'success') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 5200);
    },
    [],
  );

  /* -------------------------- persistence -------------------------- */
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      if (!quotaWarned.current) {
        quotaWarned.current = true;
        toast('Browser storage is full — recent changes may not persist after refresh.', 'warning');
      }
    }
  }, [state, toast]);

  /* ------------------------- profile helpers ----------------------- */
  const updateProfile = useCallback(
    (profileId: ProfileId, updater: (current: Profile) => Profile) => {
      setState((prev) => ({
        ...prev,
        profiles: {
          ...prev.profiles,
          [profileId]: updater(prev.profiles[profileId]),
        },
      }));
    },
    [],
  );

  const appendAudit = useCallback(
    async (profileId: ProfileId, input: AuditInput) => {
      const timestamp = new Date().toISOString();
      const token =
        input.token ??
        (await sha256Hex(
          stableStringify({
            detail: input.detail,
            action: input.action,
            actor: input.actor,
            timestamp,
            nonce: randomHex(10),
          }),
        ));
      const event: AuditEvent = {
        id: makeId('aud'),
        timestamp,
        actor: input.actor,
        action: input.action,
        detail: input.detail,
        lenderId: input.lenderId,
        token,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        auditLog: [...current.auditLog, event],
      }));
    },
    [updateProfile],
  );

  const logAuditEvent = useCallback(
    async (input: AuditInput) => {
      await appendAudit(state.activeProfileId, input);
    },
    [appendAudit, state.activeProfileId],
  );

  /* --------------------------- navigation -------------------------- */
  const navigate = useCallback(
    (nextPage: PageId) => {
      setSidebarOpen(false);
      if (nextPage !== 'consents') {
        setConsentComposerOpen(false);
        setConsentPrefillLender(null);
      }
      if (!isPageAllowed(role, nextPage)) {
        setPage(ROLE_HOME_PAGE[role]);
        return;
      }
      setPage(nextPage);
    },
    [role],
  );

  const setRole = useCallback(
    (nextRole: Role) => {
      if (nextRole === role) return;
      setRoleState(nextRole);
      setSidebarOpen(false);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      const lender = getLender(state.activeLenderId);
      if (nextRole === 'lender') {
        setPage('bre-pack');
        const access = getLenderAccess(profile, state.activeLenderId, new Date());
        if (access.hasAccess && access.latestActive) {
          void appendAudit(profile.id, {
            actor: 'Lender',
            action: 'lender_access',
            detail: `${lender.name} opened the consent-gated BRE underwriting workspace for ${profile.legalName}.`,
            token: access.latestActive.token,
            lenderId: lender.id,
          });
        } else {
          void appendAudit(profile.id, {
            actor: 'Lender',
            action: 'data_room_denied',
            detail: `${lender.name} was denied access — no active consent for ${profile.legalName}.`,
            lenderId: lender.id,
          });
        }
      } else {
        setPage(ROLE_HOME_PAGE[nextRole]);
      }
    },
    [role, state.activeLenderId, profile, appendAudit],
  );

  const switchProfile = useCallback(
    (profileId: ProfileId) => {
      if (profileId === state.activeProfileId) return;
      const nextProfile = state.profiles[profileId];
      setState((prev) => ({ ...prev, activeProfileId: profileId }));
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      if (role === 'lender') {
        const lender = getLender(state.activeLenderId);
        const access = getLenderAccess(nextProfile, state.activeLenderId, new Date());
        if (access.hasAccess && access.latestActive) {
          void appendAudit(profileId, {
            actor: 'Lender',
            action: 'lender_access',
            detail: `${lender.name} opened the consent-gated data room for ${nextProfile.legalName}.`,
            token: access.latestActive.token,
            lenderId: lender.id,
          });
        } else {
          void appendAudit(profileId, {
            actor: 'Lender',
            action: 'data_room_denied',
            detail: `${lender.name} was denied access — no active consent for ${nextProfile.legalName}.`,
            lenderId: lender.id,
          });
        }
      }
      toast(`Switched to ${nextProfile.name}.`, 'info');
    },
    [state.activeProfileId, state.profiles, state.activeLenderId, role, appendAudit, toast],
  );

  const switchLender = useCallback(
    (lenderId: string) => {
      if (lenderId === state.activeLenderId) return;
      const lender = getLender(lenderId);
      setState((prev) => ({ ...prev, activeLenderId: lenderId }));
      if (role === 'lender') {
        const access = getLenderAccess(profile, lenderId, new Date());
        if (access.hasAccess && access.latestActive) {
          void appendAudit(profile.id, {
            actor: 'Lender',
            action: 'lender_access',
            detail: `${lender.name} opened the consent-gated data room for ${profile.legalName}.`,
            token: access.latestActive.token,
            lenderId: lender.id,
          });
        } else {
          void appendAudit(profile.id, {
            actor: 'Lender',
            action: 'data_room_denied',
            detail: `${lender.name} was denied access — no active consent for ${profile.legalName}.`,
            lenderId: lender.id,
          });
        }
      }
    },
    [state.activeLenderId, role, profile, appendAudit],
  );

  const previewAsLender = useCallback(
    (lenderId: string) => {
      const lender = getLender(lenderId);
      const profileId = state.activeProfileId;
      setState((prev) => ({ ...prev, activeLenderId: lenderId }));
      setRoleState('lender');
      setPage('lender-data-room');
      setSidebarOpen(false);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      const access = getLenderAccess(profile, lenderId, new Date());
      if (access.hasAccess && access.latestActive) {
        void appendAudit(profileId, {
          actor: 'Lender',
          action: 'lender_access',
          detail: `${lender.name} opened the consent-gated data room for ${profile.legalName}.`,
          token: access.latestActive.token,
          lenderId: lender.id,
        });
      } else {
        void appendAudit(profileId, {
          actor: 'Lender',
          action: 'data_room_denied',
          detail: `${lender.name} was denied access — no active consent for ${profile.legalName}.`,
          lenderId: lender.id,
        });
      }
    },
    [state.activeProfileId, profile, appendAudit],
  );

  /* --------------------------- modals ------------------------------ */
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const openExport = useCallback(() => setExportOpen(true), []);
  const closeExport = useCallback(() => setExportOpen(false), []);

  const openConsentComposer = useCallback((lenderId?: string) => {
    setConsentPrefillLender(lenderId ?? null);
    setConsentComposerOpen(true);
    setPage('consents');
    setSidebarOpen(false);
  }, []);
  const closeConsentComposer = useCallback(() => {
    setConsentComposerOpen(false);
    setConsentPrefillLender(null);
  }, []);

  /* --------------------------- settings ---------------------------- */
  const saveSettings = useCallback(
    (apiKey: string, remember: boolean) => {
      const key = apiKey.trim();
      setSettings({ fireworksApiKey: key, rememberKey: remember });
      try {
        if (remember) {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: key, rememberKey: true }));
          sessionStorage.removeItem(SESSION_KEY);
        } else {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: '', rememberKey: false }));
          if (key) sessionStorage.setItem(SESSION_KEY, key);
          else sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // storage unavailable — key still lives in memory for this tab
      }
      toast(
        key
          ? 'Settings saved. Fireworks Nexus Live will use your saved browser key.'
          : proxyAvailable
            ? 'Settings saved. Fireworks Nexus Live is active via the sme.bom.ae server proxy.'
            : 'Settings saved. Using the Local Underwriting Engine until a key or proxy is available.',
        'success',
      );
    },
    [toast, proxyAvailable],
  );

  const clearApiKey = useCallback(() => {
    setSettings({ fireworksApiKey: '', rememberKey: true });
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fireworksApiKey: '', rememberKey: true }));
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    toast(
      proxyAvailable
        ? 'Browser key removed. Live AI now runs through the sme.bom.ae Fireworks proxy.'
        : 'Fireworks API key removed from this browser.',
      'info',
    );
  }, [toast, proxyAvailable]);

  /* --------------------------- documents --------------------------- */
  const addUploadedDocument = useCallback(
    async (doc: VaultDocument) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({ ...current, docs: [doc, ...current.docs] }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'document_uploaded',
        detail: `Uploaded "${doc.name}" (${doc.category}) — SHA-256 ${doc.sha256.slice(0, 16)}… verified locally.`,
        token: doc.sha256,
      });
      toast('Document uploaded and SHA-256 verified.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const upsertFetchedDocuments = useCallback(
    async (docs: VaultDocument[], detail: string) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => {
        const byKey = new Map<string, VaultDocument>();
        current.docs.forEach((doc) => byKey.set(`${doc.category}::${doc.period}`, doc));
        docs.forEach((doc) => byKey.set(`${doc.category}::${doc.period}`, doc));
        return { ...current, docs: Array.from(byKey.values()) };
      });
      const token = await sha256Hex(docs.map((doc) => doc.sha256).join('|'));
      await appendAudit(profileId, {
        actor: 'System',
        action: 'documents_fetched',
        detail,
        token,
      });
      toast(`${docs.length} document${docs.length === 1 ? '' : 's'} fetched via sandbox connector and SHA-256 verified.`, 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  /* -------------------------- financials --------------------------- */
  const applyFinancials = useCallback(
    (patch: Partial<Financials>, meta: FinancialUpdateMeta) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({
        ...current,
        financials: { ...current.financials, ...patch },
      }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: meta.action,
        detail: meta.detail,
      });
      toast('Financials updated — credit scores recalculated instantly.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const applyItrJson = useCallback(
    async (summary: ItrJsonSummary, doc: VaultDocument, patch: Partial<Financials>) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({
        ...current,
        itrJson: summary,
        financials: { ...current.financials, ...patch },
        docs: [doc, ...current.docs.filter((item) => item.category !== 'ITR JSON')],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'itr_parsed',
        detail: `Parsed ${summary.form} JSON (AY ${summary.assessmentYear}) — gross turnover ${formatLakhs(summary.grossTurnover)}, net profit ${formatLakhs(summary.netProfit)}, tax paid ${formatLakhs(summary.taxPaid)}, PAN ${summary.pan}; credit eligibility recalculated.`,
        token: doc.sha256,
      });
      toast('ITR .json parsed — credit eligibility recalculated.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const updateAssetLiability = useCallback(
    (items: AssetLiabilityItem[]) => {
      const profileId = state.activeProfileId;
      const totalAssets = round2(
        items.filter((item) => item.type === 'asset').reduce((total, item) => total + (Number(item.value) || 0), 0),
      );
      const totalLiabilities = round2(
        items.filter((item) => item.type === 'liability').reduce((total, item) => total + (Number(item.value) || 0), 0),
      );
      const netWorth = round2(totalAssets - totalLiabilities);
      updateProfile(profileId, (current) => ({
        ...current,
        assetLiability: items,
        financials: { ...current.financials, netWorth },
      }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'al_statement_updated',
        detail: `A&L statement updated — total assets ${formatLakhs(totalAssets)}, total liabilities ${formatLakhs(totalLiabilities)}, net worth ${formatLakhs(netWorth)}. Net worth synced to underwriting and BRE pack.`,
      });
      toast('A&L statement saved — Net Worth synced to credit ratios and the BRE pack.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const updateStockStatement = useCallback(
    (statement: StockStatement) => {
      const profileId = state.activeProfileId;
      const stamped: StockStatement = {
        ...statement,
        lastStructuredAt: statement.lastStructuredAt ?? new Date().toISOString(),
      };
      updateProfile(profileId, (current) => ({ ...current, stockStatement: stamped }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'stock_updated',
        detail: `Stock statement updated — ${stamped.items.length} inventory item(s), unpaid creditors ${formatLakhs(stamped.unpaidCreditors)}, bank margin ${stamped.bankMarginPct}%, eligible receivables ${formatLakhs(stamped.eligibleReceivables)}. Drawing power refreshed.`,
      });
      toast('Stock statement saved — Drawing Power updated in the BRE pack and Credit Pack.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const updateBusinessProfile = useCallback(
    (patch: Partial<Pick<Profile, 'gstin' | 'pan' | 'addressLine' | 'city' | 'state' | 'pincode'>>) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({ ...current, ...patch }));
      const summary = [
        patch.gstin ? `GSTIN ${patch.gstin}` : '',
        patch.pincode ? `PIN ${patch.pincode}` : '',
        patch.city ? `${patch.city}${patch.state ? `, ${patch.state}` : ''}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'business_profile_updated',
        detail: `Business profile / collateral address updated${summary ? ` — ${summary}` : ''}.`,
      });
      toast('Business profile updated.', 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const certifyFinancials = useCallback(
    async (profileId: ProfileId): Promise<CaCertification> => {
      const target = state.profiles[profileId];
      const certifiedAt = new Date();
      const periods = getPeriodLabels(certifiedAt);
      const financialYear = periods.bs.replace(' (Audited)', '');
      const coreDocs = target.docs.filter((doc) => DOC_CATEGORIES.includes(doc.category));
      const statementHash = await sha256Hex(
        stableStringify({
          profileId,
          pan: target.pan,
          financials: target.financials,
          documentHashes: coreDocs.map((doc) => doc.sha256),
          financialYear,
        }),
      );
      const udin = `${1 + Math.floor(Math.random() * 9)}${Array.from({ length: 17 }, () => Math.floor(Math.random() * 10)).join('')}`;
      const stampHash = await sha256Hex(
        stableStringify({
          udin,
          pan: target.pan,
          caName: target.ca.name,
          caFirm: target.ca.firm,
          membershipNo: CA_MEMBERSHIP_NO,
          statementHash,
          financialYear,
          certifiedAt: certifiedAt.toISOString(),
        }),
      );
      const certification: CaCertification = {
        udin,
        stampHash,
        statementHash,
        certifiedAt: certifiedAt.toISOString(),
        certifiedBy: target.ca.name,
        caName: target.ca.name,
        caFirm: target.ca.firm,
        membershipNo: CA_MEMBERSHIP_NO,
        financialYear,
      };
      updateProfile(profileId, (current) => ({ ...current, caCertification: certification }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_certified',
        detail: `${target.ca.name} certified ${financialYear} financials for ${target.legalName} — UDIN ${udin} attached; locker status set to CA-Certified.`,
        token: stampHash,
      });
      toast(`Financials certified — UDIN ${udin} attached to ${target.shortName}; locker status is CA-Certified.`, 'success');
      return certification;
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const stampRegistryVerification = useCallback(
    async (profileId: ProfileId, docId: string): Promise<{ registryRef: string; stampHash: string } | null> => {
      const target = state.profiles[profileId];
      const doc = target?.docs.find((item) => item.id === docId);
      if (!target || !doc) return null;
      if (!REGISTRY_DOC_CATEGORIES.includes(doc.category)) {
        throw new Error('Only Land Patta / Title Deed, Lease Agreement and Trade License records can be registry-stamped.');
      }
      if (doc.govVerified) return null;
      const verifiedAt = new Date().toISOString();
      const stateCode = target.gstin.slice(0, 2) || 'IN';
      const registryRef = `REG-${stateCode}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const verifiedBy = `Government / Registry Verifier · ${target.state} e-Registry Node`;
      const stampHash = await sha256Hex(
        stableStringify({
          documentSha256: doc.sha256,
          registryRef,
          verifiedAt,
          verifiedBy,
          profileId,
          documentId: doc.id,
        }),
      );
      updateProfile(profileId, (current) => ({
        ...current,
        docs: current.docs.map((item) =>
          item.id === docId
            ? {
                ...item,
                govVerified: true,
                govVerifiedAt: verifiedAt,
                govVerifiedBy: verifiedBy,
                govRegistryRef: registryRef,
                govStampHash: stampHash,
              }
            : item,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'Government Verifier',
        action: 'registry_verified',
        detail: `Registry verification stamped for ${doc.category} (${doc.name}) — ref ${registryRef}.`,
        token: stampHash,
      });
      toast(`Registry verification stamped — ${doc.category} is now Gov-Verified.`, 'success');
      return { registryRef, stampHash };
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  /* ------------------------ account aggregator --------------------- */
  const linkBankAccounts = useCallback(
    async (accounts: BankAccount[], detail: string) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => {
        const existing = new Set(current.bankAccounts.map((account) => account.id));
        return {
          ...current,
          bankAccounts: [...current.bankAccounts, ...accounts.filter((account) => !existing.has(account.id))],
          aaLastSyncedAt: new Date().toISOString(),
        };
      });
      await appendAudit(profileId, { actor: 'SME Owner', action: 'aa_linked', detail });
      toast(`${accounts.length} bank account${accounts.length === 1 ? '' : 's'} linked via sandbox AA consent.`, 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const syncAA = useCallback(async () => {
    const profileId = state.activeProfileId;
    updateProfile(profileId, (current) => ({ ...current, aaLastSyncedAt: new Date().toISOString() }));
    await appendAudit(profileId, {
      actor: 'System',
      action: 'aa_synced',
      detail: `Account Aggregator data refreshed for ${profile.bankAccounts.length} linked account(s) (sandbox).`,
    });
    toast('AA data refreshed (sandbox) — ratios recalculated.', 'info');
  }, [state.activeProfileId, profile.bankAccounts.length, updateProfile, appendAudit, toast]);

  /* ---------------------------- consent ---------------------------- */
  const createConsent = useCallback(
    async (input: CreateConsentInput): Promise<ConsentGrant> => {
      const profileId = state.activeProfileId;
      const createdAt = new Date();
      const expiresAt = expiryFromOption(input.expiryOption, createdAt);
      const scopes = CONSENT_SCOPES.map((scope) => scope.id).filter((scopeId) =>
        input.scopes.includes(scopeId),
      );
      const token = await sha256Hex(
        stableStringify({
          profileId,
          lenderId: input.lenderId,
          scopes,
          purpose: input.purpose,
          expiryOption: input.expiryOption,
          readOnly: input.readOnly,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          nonce: randomHex(16),
        }),
      );
      const consent: ConsentGrant = {
        id: makeId('cns'),
        lenderId: input.lenderId,
        scopes,
        purpose: input.purpose.trim() || 'MSME credit assessment',
        createdAt: createdAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        expiryOption: input.expiryOption,
        readOnly: input.readOnly,
        status: 'active',
        token,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        consents: [...current.consents, consent],
      }));
      const lender = getLender(input.lenderId);
      const scopeLabels = scopes.map((scopeId) => getScope(scopeId).label).join(', ');
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'consent_granted',
        detail: `Granted ${lender.name} ${input.readOnly ? 'read-only ' : ''}access to ${scopeLabels} for ${expiryOptionLabel(input.expiryOption)}.`,
        token,
        lenderId: lender.id,
      });
      toast(`Consent granted to ${lender.name} — SHA-256 access token generated.`, 'success');
      return consent;
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const revokeConsent = useCallback(
    (consentId: string) => {
      const profileId = state.activeProfileId;
      const target = state.profiles[profileId].consents.find((consent) => consent.id === consentId);
      if (!target || target.status === 'revoked') return;
      const revokedAt = new Date().toISOString();
      updateProfile(profileId, (current) => ({
        ...current,
        consents: current.consents.map((consent) =>
          consent.id === consentId ? { ...consent, status: 'revoked', revokedAt } : consent,
        ),
      }));
      const lender = getLender(target.lenderId);
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'consent_revoked',
        detail: `Revoked ${lender.name}'s access to ${target.scopes.map((scopeId) => getScope(scopeId).label).join(', ')}. Access terminated immediately.`,
        token: target.token,
        lenderId: lender.id,
      });
      toast(`${lender.name}'s access revoked immediately.`, 'warning');
    },
    [state.activeProfileId, state.profiles, updateProfile, appendAudit, toast],
  );

  /* ----------------------------- tax ------------------------------- */
  const payFiling = useCallback(
    async (filingId: string, mode: PaymentMode): Promise<PaymentReceipt | null> => {
      const profileId = state.activeProfileId;
      const filing = state.profiles[profileId].filings.find((item) => item.id === filingId);
      if (!filing || filing.status === 'paid') return null;
      const receipt = createPaymentReceipt(filing, mode, new Date());
      const storedMode: PaymentMode | 'GSTN Portal' = filing.type === 'GSTR-1' ? 'GSTN Portal' : mode;
      updateProfile(profileId, (current) => ({
        ...current,
        filings: current.filings.map((item) =>
          item.id === filingId
            ? {
                ...item,
                status: 'paid',
                paidAt: receipt.paidAt,
                challanNo: receipt.challanNo,
                utr: receipt.utr,
                paymentMode: storedMode,
                amountPaid: filing.amount,
              }
            : item,
        ),
      }));
      const token = await sha256Hex(stableStringify({ receipt, nonce: randomHex(8) }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'tax_paid',
        detail: `${filing.type} ${filing.periodLabel} paid — ${formatLakhs(filing.amount)} via ${
          filing.type === 'GSTR-1' ? 'GSTN Portal' : mode
        } (sandbox). Challan ${receipt.challanNo}.`,
        token,
      });
      toast(
        filing.type === 'GSTR-1'
          ? 'GSTR-1 filed (sandbox) — acknowledgement generated.'
          : 'Payment successful (sandbox) — filing marked Paid.',
        'success',
      );
      return receipt;
    },
    [state.activeProfileId, state.profiles, updateProfile, appendAudit, toast],
  );

  const sendCaBrief = useCallback(
    (brief: CaBrief) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({
        ...current,
        caLastSentAt: new Date().toISOString(),
        caLastSentSignature: brief.signature,
      }));
      void appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'ca_brief_sent',
        detail: `Compliance brief sent to ${profile.ca.name} (${profile.ca.email}) — "${brief.subject}".`,
      });
      toast(`Brief sent to ${profile.ca.name} (simulated) and logged.`, 'success');
    },
    [state.activeProfileId, profile.ca, updateProfile, appendAudit, toast],
  );

  /* ---------------------------- reset ------------------------------ */
  const resetDemoData = useCallback(async () => {
    const oldDocs = [
      ...state.profiles.apex.docs,
      ...state.profiles.metro.docs,
    ].filter((doc) => doc.hasBlob);
    oldDocs.forEach((doc) => {
      void deleteFileBlob(doc.id);
    });
    const fresh = await buildDemoState(new Date());
    setState(fresh);
    setRoleState('sme');
    setPage('overview');
    setSidebarOpen(false);
    setSettingsOpen(false);
    setExportOpen(false);
    setConsentComposerOpen(false);
    setConsentPrefillLender(null);
    setNow(new Date());
    toast('Demo data reset to the two seeded SME profiles.', 'success');
  }, [state.profiles, toast]);

  const value: AppContextValue = {
    state,
    profile,
    analytics,
    now,
    role,
    page,
    settings,
    sidebarOpen,
    settingsOpen,
    exportOpen,
    consentComposerOpen,
    consentPrefillLender,
    proxyAvailable,
    toasts,
    navigate,
    setRole,
    switchProfile,
    switchLender,
    previewAsLender,
    setSidebarOpen,
    openSettings,
    closeSettings,
    openExport,
    closeExport,
    openConsentComposer,
    closeConsentComposer,
    saveSettings,
    clearApiKey,
    addUploadedDocument,
    upsertFetchedDocuments,
    applyFinancials,
    applyItrJson,
    updateAssetLiability,
    updateStockStatement,
    certifyFinancials,
    stampRegistryVerification,
    updateBusinessProfile,
    linkBankAccounts,
    syncAA,
    createConsent,
    revokeConsent,
    payFiling,
    sendCaBrief,
    logAuditEvent,
    toast,
    dismissToast,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside <AppProvider>.');
  return context;
}
