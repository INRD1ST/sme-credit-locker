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
  BRE_OFFICER_CREDENTIALS,
  CA_MEMBERSHIP_NO,
  CONSENT_SCOPES,
  DOC_CATEGORIES,
  REGISTRY_DOC_CATEGORIES,
  SESSION_KEY,
  SETTINGS_KEY,
  STORAGE_KEY,
  VERIFIER_CREDENTIALS,
  getLender,
  getScope,
} from '../data/catalog';
import { BANK_RM_CONTACTS, COVER_TYPE_SHORT, getInsurancePlan, type InsurancePlan } from '../data/insurance';
import { ROLE_HOME_PAGE, isPageAllowed } from '../data/roles';
import { getLenderAccess } from '../lib/access';
import { buildBankCertificate, generateSimulatedUdin, getBankCertificateDefinition } from '../lib/ca';
import { buildBlankBusinessProfile, type BlankBusinessInput } from '../lib/blankProfile';
import {
  MAX_LENDER_HAIRCUT_PCT,
  MIN_LENDER_HAIRCUT_PCT,
  evaluateCashCompliance,
} from '../lib/cashBridge';
import { buildPolicyFromPlan } from '../lib/insurance';
import { getRejectionOption } from '../lib/registry';
import { createPaymentReceipt, type CaBrief, type PaymentReceipt } from '../lib/compliance';
import { randomHex, sha256Hex, stableStringify } from '../lib/crypto';
import { base64ToBlob, blobToBase64, deleteFileBlob, downloadJson, getFileBlob, saveFileBlob } from '../lib/files';
import { computeAnalytics } from '../lib/finance';
import { checkAnalyzeProxy } from '../lib/fireworks';
import { validateGstin } from '../lib/indiaVerify';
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
  BreDecisionType,
  BreSanctionDecision,
  CaBankCertificate,
  CaBankCertificateType,
  CaCertification,
  CashBridgeBuckets,
  CashBridgeFile,
  CashComplianceEntry,
  CashEntryType,
  CersaiStepId,
  ClarificationCategory,
  ClarificationRequest,
  ClarificationSource,
  ConsentExpiryOption,
  ConsentGrant,
  ConsentScopeId,
  ContactActivity,
  ContactChannel,
  Financials,
  InsurancePolicy,
  InsuranceRequirement,
  ItrJsonSummary,
  PageId,
  PaymentMode,
  Profile,
  ProfileId,
  RegistryRejectionCode,
  Role,
  StatutoryChecklistId,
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

export interface ContactMessageInput {
  channel: ContactChannel;
  recipientName: string;
  recipientEmail: string;
  organization: string;
  subject: string;
  body: string;
}

export type CreateBusinessInput = Omit<BlankBusinessInput, 'id' | 'now'>;

export interface RaiseClarificationInput {
  source: ClarificationSource;
  category: ClarificationCategory;
  subject: string;
  detail: string;
}

export interface RecordBreDecisionInput {
  decision: BreDecisionType;
  amountLakhs?: number;
  notes: string;
  querySubject?: string;
  queryDetail?: string;
}

export interface RoleLoginInput {
  role: Role;
  identifier: string;
  otp?: string;
}

export interface CashBridgeUpdateInput {
  buckets?: Partial<CashBridgeBuckets>;
  lenderHaircutPct?: number;
}

export interface CashEntryInput {
  type: CashEntryType;
  date: string;
  party: string;
  amountRupees: number;
  note?: string;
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
  roleLoginSession: Role | null;
  navigate: (page: PageId) => void;
  setRole: (role: Role) => void;
  setRoleLoginLocked: (locked: boolean) => void;
  requestSmeLoginOtp: (gstin: string) => Promise<{ ok: boolean; error?: string; otp?: string; profileName?: string }>;
  loginWithRole: (input: RoleLoginInput) => Promise<{ ok: boolean; error?: string }>;
  logoutRole: () => void;
  createBusiness: (input: CreateBusinessInput) => Promise<Profile>;
  downloadVaultBackup: () => Promise<{ ok: boolean; error?: string; fileName?: string }>;
  restoreVaultBackup: (jsonText: string) => Promise<{ ok: boolean; error?: string; profiles?: number }>;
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
  updateInsuranceRequirement: (
    patch: Partial<Pick<InsuranceRequirement, 'coverType' | 'hypothecationBankName' | 'addons' | 'loanFacility'>>,
  ) => Promise<void>;
  activateInsurancePlan: (plan: InsurancePlan, sumInsuredLakhs: number) => Promise<InsurancePolicy>;
  saveUploadedInsurancePolicy: (policy: InsurancePolicy, doc: VaultDocument) => Promise<void>;
  toggleInsurancePlanPublished: (planId: string, published: boolean) => void;
  sendContactMessage: (input: ContactMessageInput) => Promise<ContactActivity>;
  updateCashBridge: (profileId: ProfileId, patch: CashBridgeUpdateInput) => void;
  attestCashBridge: (profileId: ProfileId, attested: boolean) => Promise<void>;
  saveCashBookFile: (profileId: ProfileId, file: CashBridgeFile) => Promise<void>;
  addCashComplianceEntry: (profileId: ProfileId, input: CashEntryInput) => Promise<CashComplianceEntry>;
  removeCashComplianceEntry: (profileId: ProfileId, entryId: string) => Promise<void>;
  raiseClarification: (profileId: ProfileId, input: RaiseClarificationInput) => Promise<ClarificationRequest>;
  resolveClarification: (profileId: ProfileId, clarificationId: string) => Promise<void>;
  certifyFinancials: (profileId: ProfileId) => Promise<CaCertification>;
  certifyBankCertificate: (profileId: ProfileId, type: CaBankCertificateType) => Promise<CaBankCertificate>;
  toggleStatutoryChecklist: (profileId: ProfileId, itemId: StatutoryChecklistId, done: boolean) => Promise<void>;
  recordBreDecision: (profileId: ProfileId, input: RecordBreDecisionInput) => Promise<BreSanctionDecision>;
  updateCersaiReadiness: (profileId: ProfileId, step: CersaiStepId, value: boolean) => Promise<void>;
  stampRegistryVerification: (profileId: ProfileId, docId: string) => Promise<{ registryRef: string; stampHash: string } | null>;
  rejectRegistryVerification: (
    profileId: ProfileId,
    docId: string,
    code: RegistryRejectionCode,
    note?: string,
  ) => Promise<void>;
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
  const [roleLoginSession, setRoleLoginSession] = useState<Role | null>(null);
  const [smeOtpChallenge, setSmeOtpChallenge] = useState<{
    gstin: string;
    profileId: ProfileId;
    otp: string;
  } | null>(null);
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

  /* ------------------ production auth preview / demo mode ------------------ */
  const setRoleLoginLocked = useCallback(
    (locked: boolean) => {
      setState((prev) => ({ ...prev, roleLoginLocked: locked }));
      setRoleLoginSession(null);
      setSmeOtpChallenge(null);
      setSidebarOpen(false);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      setSettingsOpen(false);
      setExportOpen(false);
      toast(
        locked
          ? 'Production auth preview enabled — sign in through the role login screen.'
          : 'Demo mode restored — the 1-click 4-role switcher is active.',
        locked ? 'info' : 'success',
      );
    },
    [toast],
  );

  const requestSmeLoginOtp = useCallback(
    async (gstinInput: string): Promise<{ ok: boolean; error?: string; otp?: string; profileName?: string }> => {
      const normalized = gstinInput.trim().toUpperCase().replace(/\s+/g, '');
      const check = validateGstin(normalized);
      if (!check.valid) {
        return { ok: false, error: check.reasons[0] ?? 'Enter a valid 15-character GSTIN with a valid Mod-36 checksum.' };
      }
      const match = Object.values(state.profiles).find(
        (item) => item.gstin.toUpperCase() === normalized,
      );
      if (!match) {
        return {
          ok: false,
          error: 'No Credit Locker found for this GSTIN in this browser. Create a business in Demo Mode or check the GSTIN.',
        };
      }
      const otp = String(100000 + Math.floor(Math.random() * 900000));
      setSmeOtpChallenge({ gstin: normalized, profileId: match.id, otp });
      return { ok: true, otp, profileName: match.name };
    },
    [state.profiles],
  );

  const loginWithRole = useCallback(
    async (input: RoleLoginInput): Promise<{ ok: boolean; error?: string }> => {
      const normalized = input.identifier.trim().toUpperCase().replace(/\s+/g, '');
      const nowDate = new Date();
      if (input.role === 'sme') {
        if (!smeOtpChallenge || smeOtpChallenge.gstin !== normalized) {
          return { ok: false, error: 'Request a fresh OTP for this GSTIN first.' };
        }
        if (!input.otp || input.otp.trim() !== smeOtpChallenge.otp) {
          return { ok: false, error: 'Incorrect OTP. Enter the 6-digit sandbox OTP shown on screen.' };
        }
        const target = state.profiles[smeOtpChallenge.profileId];
        if (!target) return { ok: false, error: 'This business profile no longer exists.' };
        setState((prev) => ({ ...prev, activeProfileId: target.id }));
        setRoleState('sme');
        setPage('overview');
        setRoleLoginSession('sme');
        setSmeOtpChallenge(null);
        setSidebarOpen(false);
        toast(`Signed in as SME Owner — ${target.name}.`, 'success');
        return { ok: true };
      }
      if (input.role === 'ca') {
        const mrn = normalized.replace(/[^0-9]/g, '');
        if (mrn !== CA_MEMBERSHIP_NO) {
          return { ok: false, error: `ICAI MRN not recognised. Sandbox hint: use ${CA_MEMBERSHIP_NO}.` };
        }
        setRoleState('ca');
        setPage('ca-workbench');
        setRoleLoginSession('ca');
        setSmeOtpChallenge(null);
        setSidebarOpen(false);
        toast('Signed in as Chartered Accountant — isolated CA Workbench.', 'success');
        return { ok: true };
      }
      if (input.role === 'lender') {
        const entry = Object.entries(BRE_OFFICER_CREDENTIALS).find(
          ([, credential]) => credential.empId.toUpperCase() === normalized,
        );
        if (!entry) {
          return {
            ok: false,
            error: 'Institutional ID not recognised. Sandbox hints: HDFC-BRE-2041 (HDFC Bank) or BAJAJ-BRE-0916 (Bajaj Finance).',
          };
        }
        const [lenderId] = entry;
        const current = state.profiles[state.activeProfileId];
        let targetId = current?.id;
        if (!current || !getLenderAccess(current, lenderId, nowDate).hasAccess) {
          const candidate = Object.values(state.profiles).find((item) =>
            getLenderAccess(item, lenderId, nowDate).hasAccess,
          );
          if (candidate) targetId = candidate.id;
        }
        setState((prev) => ({
          ...prev,
          activeLenderId: lenderId,
          activeProfileId: targetId ?? prev.activeProfileId,
        }));
        setRoleState('lender');
        setPage('bre-pack');
        setRoleLoginSession('lender');
        setSmeOtpChallenge(null);
        setSidebarOpen(false);
        if (targetId) {
          const target = state.profiles[targetId];
          const access = getLenderAccess(target, lenderId, nowDate);
          const lender = getLender(lenderId);
          void appendAudit(targetId, {
            actor: 'Lender',
            action: access.hasAccess ? 'lender_access' : 'data_room_denied',
            detail: access.hasAccess
              ? `${lender.name} signed in with institutional ID and opened the consent-gated BRE workspace for ${target.legalName}.`
              : `${lender.name} signed in with institutional ID — no active consent for ${target.legalName}; access denied.`,
            token: access.latestActive?.token,
            lenderId,
          });
        }
        toast(`Signed in as ${getLender(lenderId).name} — isolated BRE workspace.`, 'success');
        return { ok: true };
      }
      const verifierEntry = Object.entries(VERIFIER_CREDENTIALS).find(
        ([, credential]) => credential.id.toUpperCase() === normalized,
      );
      if (!verifierEntry) {
        return {
          ok: false,
          error: 'Registry Node ID not recognised. Sandbox hints: GOV-MH-0412 (Maharashtra) or GOV-DL-0208 (Delhi).',
        };
      }
      const [stateName] = verifierEntry;
      const match =
        Object.values(state.profiles).find((item) => item.state === stateName) ??
        state.profiles[state.activeProfileId];
      if (match) {
        setState((prev) => ({ ...prev, activeProfileId: match.id }));
      }
      setRoleState('verifier');
      setPage('verifier-queue');
      setRoleLoginSession('verifier');
      setSmeOtpChallenge(null);
      setSidebarOpen(false);
      toast(`Signed in as ${verifierEntry[1].node} — isolated registry verification queue.`, 'success');
      return { ok: true };
    },
    [appendAudit, smeOtpChallenge, state.activeProfileId, state.profiles, toast],
  );

  const logoutRole = useCallback(() => {
    setRoleLoginSession(null);
    setSmeOtpChallenge(null);
    setSidebarOpen(false);
    setConsentComposerOpen(false);
    setConsentPrefillLender(null);
    toast('Signed out — return to the role login screen.', 'info');
  }, [toast]);

  /* ------------------- new business & vault backup ------------------ */
  const createBusiness = useCallback(
    async (input: CreateBusinessInput): Promise<Profile> => {
      const nowDate = new Date();
      const id = `biz_${Date.now().toString(36)}_${randomHex(3)}`;
      const base = buildBlankBusinessProfile({ ...input, id, now: nowDate });
      const token = await sha256Hex(
        stableStringify({
          id,
          name: input.name,
          gstin: input.gstin,
          createdAt: nowDate.toISOString(),
          nonce: randomHex(8),
        }),
      );
      const event: AuditEvent = {
        id: makeId('aud'),
        timestamp: nowDate.toISOString(),
        actor: 'SME Owner',
        action: 'business_created',
        detail: `Created a new Credit Locker for ${input.name} — GSTIN ${input.gstin} (PAN ${input.pan}), ${input.entityType}, ${input.city}, ${input.state}; bank ${input.bankName} (${input.ifsc}).`,
        token,
      };
      const newProfile: Profile = { ...base, auditLog: [event] };
      setState((prev) => ({
        ...prev,
        profiles: { ...prev.profiles, [id]: newProfile },
        activeProfileId: id,
      }));
      setRoleState('sme');
      setPage('overview');
      setSidebarOpen(false);
      setConsentComposerOpen(false);
      setConsentPrefillLender(null);
      toast(
        `New Credit Locker created for ${input.name}. Upload documents, ITR JSON, collateral and stock to activate underwriting.`,
        'success',
      );
      return newProfile;
    },
    [toast],
  );

  const downloadVaultBackup = useCallback(async (): Promise<{ ok: boolean; error?: string; fileName?: string }> => {
    try {
      const blobs: Record<string, { mimeType: string; dataBase64: string }> = {};
      for (const item of Object.values(state.profiles)) {
        for (const doc of item.docs) {
          if (!doc.hasBlob) continue;
          const blob = await getFileBlob(doc.id);
          if (!blob) continue;
          blobs[doc.id] = {
            mimeType: blob.type || doc.mimeType,
            dataBase64: await blobToBase64(blob),
          };
        }
      }
      const nowDate = new Date();
      const stamp = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, '0')}${String(nowDate.getDate()).padStart(2, '0')}-${String(nowDate.getHours()).padStart(2, '0')}${String(nowDate.getMinutes()).padStart(2, '0')}`;
      const fileName = `SME-Credit-Locker-Vault-Backup_${stamp}.json`;
      const payload = {
        schema: 'sme-credit-locker.vault-backup.v1',
        exportedAt: nowDate.toISOString(),
        appStateVersion: state.version,
        profiles: Object.keys(state.profiles),
        originalFilesIncluded: Object.keys(blobs).length,
        state,
        blobs,
      };
      downloadJson(fileName, payload);
      toast(
        `Vault backup downloaded — ${Object.keys(state.profiles).length} business profile(s), ${Object.keys(blobs).length} original file(s).`,
        'success',
      );
      return { ok: true, fileName };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not create the vault backup.' };
    }
  }, [state, toast]);

  const restoreVaultBackup = useCallback(
    async (jsonText: string): Promise<{ ok: boolean; error?: string; profiles?: number }> => {
      try {
        const parsed: unknown = JSON.parse(jsonText);
        const envelope =
          parsed && typeof parsed === 'object' && 'state' in parsed
            ? (parsed as { state?: unknown; blobs?: unknown })
            : null;
        const candidate = envelope ? envelope.state : parsed;
        if (!isPersistedState(candidate)) {
          return {
            ok: false,
            error:
              'This backup is invalid, incomplete or from an incompatible app version. Use a .json vault backup exported from this version of SME Credit Locker.',
          };
        }
        const rawBlobs =
          envelope && envelope.blobs && typeof envelope.blobs === 'object'
            ? (envelope.blobs as Record<string, { mimeType?: string; dataBase64?: string }>)
            : {};
        let restoredBlobs = 0;
        for (const [docId, entry] of Object.entries(rawBlobs)) {
          if (!entry || typeof entry.dataBase64 !== 'string') continue;
          try {
            const blob = base64ToBlob(entry.dataBase64, entry.mimeType || 'application/octet-stream');
            if (await saveFileBlob(docId, blob)) restoredBlobs += 1;
          } catch {
            // skip corrupt blob entries, metadata still restores
          }
        }
        const restoredAt = new Date();
        const activeId = candidate.profiles[candidate.activeProfileId]
          ? candidate.activeProfileId
          : Object.keys(candidate.profiles)[0];
        const token = await sha256Hex(
          stableStringify({
            profiles: Object.keys(candidate.profiles),
            restoredAt: restoredAt.toISOString(),
            nonce: randomHex(8),
          }),
        );
        const event: AuditEvent = {
          id: makeId('aud'),
          timestamp: restoredAt.toISOString(),
          actor: 'SME Owner',
          action: 'vault_restored',
          detail: `Restored vault backup — ${Object.keys(candidate.profiles).length} business profile(s), ${restoredBlobs} original file blob(s) restored to IndexedDB.`,
          token,
        };
        const activeProfile = candidate.profiles[activeId];
        const nextState: AppState = {
          ...candidate,
          activeProfileId: activeId,
          roleLoginLocked: false,
          profiles: {
            ...candidate.profiles,
            [activeId]: {
              ...activeProfile,
              auditLog: [...activeProfile.auditLog, event],
            },
          },
        };
        setState(nextState);
        setRoleState('sme');
        setPage('overview');
        setRoleLoginSession(null);
        setSmeOtpChallenge(null);
        setSidebarOpen(false);
        setSettingsOpen(false);
        setExportOpen(false);
        setConsentComposerOpen(false);
        setConsentPrefillLender(null);
        setNow(restoredAt);
        toast(
          `Vault restored — ${Object.keys(nextState.profiles).length} business profile(s) loaded${restoredBlobs > 0 ? ` with ${restoredBlobs} original file(s)` : ''}.`,
          'success',
        );
        return { ok: true, profiles: Object.keys(nextState.profiles).length };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? `Could not restore backup: ${error.message}` : 'Could not restore backup.',
        };
      }
    },
    [toast],
  );

  /* --------------------------- documents --------------------------- */
  const addUploadedDocument = useCallback(
    async (doc: VaultDocument) => {
      const profileId = state.activeProfileId;
      const isRegistryUpload = REGISTRY_DOC_CATEGORIES.includes(doc.category);
      updateProfile(profileId, (current) => ({
        ...current,
        docs: [
          doc,
          ...current.docs.map((item) =>
            isRegistryUpload &&
            item.category === doc.category &&
            item.govRejected &&
            !item.govRejectionResolvedByDocId
              ? { ...item, govRejectionResolvedByDocId: doc.id }
              : item,
          ),
        ],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'document_uploaded',
        detail: `Uploaded "${doc.name}" (${doc.category}) — SHA-256 ${doc.sha256.slice(0, 16)}… verified locally.${
          isRegistryUpload ? ' Submitted to the registry verification queue for re-verification.' : ''
        }`,
        token: doc.sha256,
      });
      toast(
        isRegistryUpload
          ? 'Document uploaded and SHA-256 verified — sent to the Registry Verifier queue.'
          : 'Document uploaded and SHA-256 verified.',
        'success',
      );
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

  const updateCashBridge = useCallback(
    (profileId: ProfileId, patch: CashBridgeUpdateInput) => {
      updateProfile(profileId, (current) => {
        const bridge = current.cashBridge;
        const nextBuckets: CashBridgeBuckets = { ...bridge.buckets };
        if (patch.buckets) {
          (Object.keys(patch.buckets) as Array<keyof CashBridgeBuckets>).forEach((key) => {
            const value = Number(patch.buckets?.[key]);
            if (Number.isFinite(value)) {
              nextBuckets[key] = value > 0 ? round2(value) : 0;
            }
          });
        }
        let lenderHaircutPct = bridge.lenderHaircutPct;
        if (patch.lenderHaircutPct !== undefined) {
          const value = Number(patch.lenderHaircutPct);
          if (Number.isFinite(value)) {
            lenderHaircutPct = Math.min(
              MAX_LENDER_HAIRCUT_PCT,
              Math.max(MIN_LENDER_HAIRCUT_PCT, round2(value)),
            );
          }
        }
        const updatedAt = new Date().toISOString();
        const updatedBy =
          role === 'lender'
            ? `${getLender(state.activeLenderId).name} · BRE underwriting`
            : role === 'ca'
              ? current.ca.name
              : 'SME Owner';
        return {
          ...current,
          cashBridge: {
            ...bridge,
            buckets: nextBuckets,
            lenderHaircutPct,
            updatedAt,
            updatedBy,
          },
        };
      });
    },
    [role, state.activeLenderId, updateProfile],
  );

  const attestCashBridge = useCallback(
    async (profileId: ProfileId, attested: boolean) => {
      const target = state.profiles[profileId];
      if (!target) return;
      const nowDate = new Date();
      const haircut = target.cashBridge.lenderHaircutPct;
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          caAttested: attested,
          caAttestedAt: attested ? nowDate.toISOString() : undefined,
          caAttestedBy: attested ? target.ca.name : undefined,
          updatedAt: nowDate.toISOString(),
          updatedBy: target.ca.name,
        },
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'cash_bridge_attested',
        detail: attested
          ? `${target.ca.name} verified & attested the Cash Book for ${target.legalName} — cash book turnover ${formatLakhs(target.cashBridge.buckets.cashBookSales)} is now eligible for underwriting at ${100 - haircut}% weight (${haircut}% lender haircut).`
          : `${target.ca.name} withdrew Cash Book attestation for ${target.legalName} — cash book turnover is excluded from underwriting (0% weight) until re-attested.`,
      });
      toast(
        attested
          ? `Cash Book verified & attested — ${formatLakhs(target.cashBridge.buckets.cashBookSales)} cash turnover now accepted at ${100 - haircut}% weight.`
          : 'Cash Book attestation withdrawn — cash turnover excluded from underwriting.',
        attested ? 'success' : 'info',
      );
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const saveCashBookFile = useCallback(
    async (profileId: ProfileId, file: CashBridgeFile) => {
      const target = state.profiles[profileId];
      if (!target) return;
      const nowDate = new Date();
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          cashBookFile: file,
          updatedAt: nowDate.toISOString(),
          updatedBy: 'SME Owner',
        },
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_book_uploaded',
        detail: `Uploaded Cash Book / Ledger "${file.name}" (${file.mimeType || 'file'}) — client-side SHA-256 ${file.sha256.slice(0, 16)}… verified.`,
        token: file.sha256,
      });
      toast(`Cash Book / Ledger uploaded — SHA-256 ${file.sha256.slice(0, 12)}… verified locally.`, 'success');
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const addCashComplianceEntry = useCallback(
    async (profileId: ProfileId, input: CashEntryInput): Promise<CashComplianceEntry> => {
      const target = state.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const party = input.party.trim();
      const amount = round2(Number(input.amountRupees));
      if (!party) throw new Error('Enter the party name or cash entry description.');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid cash amount in ₹.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Enter a valid entry date.');
      const entry: CashComplianceEntry = {
        id: makeId('cash'),
        type: input.type,
        date: input.date,
        party,
        amountRupees: amount,
        note: input.note?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      const combinedEntries = [entry, ...target.cashBridge.entries];
      const evaluation = evaluateCashCompliance(combinedEntries);
      const entryFlagged = evaluation.flags.some((flag) => flag.entryId === entry.id);
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          entries: [entry, ...current.cashBridge.entries],
          updatedAt: entry.createdAt,
          updatedBy: 'SME Owner',
        },
      }));
      const token = await sha256Hex(
        stableStringify({ profileId, entry, nonce: randomHex(8) }),
      );
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_entry_logged',
        detail: `Logged cash entry — ${input.type.replace(/_/g, ' ')} · ${party} · ₹${amount.toLocaleString('en-IN')} on ${entry.date}. ${
          entryFlagged
            ? 'Cash compliance checker flagged a statutory limit breach.'
            : 'Within statutory cash limits.'
        }`,
        token,
      });
      toast(
        entryFlagged
          ? 'Cash entry logged — statutory cash limit breach flagged.'
          : 'Cash entry logged — within statutory cash limits.',
        entryFlagged ? 'warning' : 'success',
      );
      return entry;
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const removeCashComplianceEntry = useCallback(
    async (profileId: ProfileId, entryId: string) => {
      const target = state.profiles[profileId];
      const entry = target?.cashBridge.entries.find((item) => item.id === entryId);
      if (!target || !entry) return;
      updateProfile(profileId, (current) => ({
        ...current,
        cashBridge: {
          ...current.cashBridge,
          entries: current.cashBridge.entries.filter((item) => item.id !== entryId),
          updatedAt: new Date().toISOString(),
          updatedBy: 'SME Owner',
        },
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'cash_entry_removed',
        detail: `Removed cash entry — ${entry.type.replace(/_/g, ' ')} · ${entry.party} · ₹${entry.amountRupees.toLocaleString('en-IN')} on ${entry.date}.`,
      });
      toast('Cash entry removed — compliance check recalculated.', 'info');
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const updateInsuranceRequirement = useCallback(
    async (
      patch: Partial<Pick<InsuranceRequirement, 'coverType' | 'hypothecationBankName' | 'addons' | 'loanFacility'>>,
    ) => {
      const profileId = state.activeProfileId;
      const current = state.profiles[profileId];
      const nowDate = new Date();
      const lender = getLender(state.activeLenderId);
      const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
      const next: InsuranceRequirement = {
        ...current.insurance.requirement,
        ...patch,
        updatedAt: nowDate.toISOString(),
        updatedBy:
          role === 'lender'
            ? `${lender.name} · ${officer.officer} (${officer.empId})`
            : 'SME Owner',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        insurance: { ...profileCurrent.insurance, requirement: next },
      }));
      await appendAudit(profileId, {
        actor: role === 'lender' ? 'Lender' : 'SME Owner',
        action: 'insurance_requirement_updated',
        detail: `Bank-insisted insurance requirement updated — ${COVER_TYPE_SHORT[next.coverType]} · hypothecation / Loss Payee in favour of ${next.hypothecationBankName} · add-ons: ${next.addons.join(', ') || 'None'}.`,
        lenderId: role === 'lender' ? lender.id : undefined,
      });
      toast(
        role === 'lender'
          ? 'Insurance requirement synced to the SME Owner Insurance tab.'
          : 'Insurance requirement updated.',
        'success',
      );
    },
    [state.activeProfileId, state.profiles, state.activeLenderId, role, updateProfile, appendAudit, toast],
  );

  const activateInsurancePlan = useCallback(
    async (plan: InsurancePlan, sumInsuredLakhs: number): Promise<InsurancePolicy> => {
      const profileId = state.activeProfileId;
      const current = state.profiles[profileId];
      const nowDate = new Date();
      const requirement = current.insurance.requirement;
      const policyNumber = `${plan.insurerShort}/${plan.coverType}/${nowDate.getFullYear()}/${Math.floor(100000 + Math.random() * 900000)}`;
      const docId = makeId('doc');
      const built = buildPolicyFromPlan({
        plan,
        sumInsuredLakhs,
        requirement,
        borrowerName: current.legalName,
        now: nowDate,
        policyNumber,
      });
      const policyWithId: InsurancePolicy = { ...built, docId };
      const verificationHash = await sha256Hex(
        stableStringify({ ...policyWithId, verificationHash: '' }),
      );
      const policy: InsurancePolicy = { ...policyWithId, verificationHash };
      const preview = JSON.stringify(
        {
          sandbox: true,
          recordType: 'insurance_policy_schedule',
          marketplace: 'sme.bom.ae (sandbox)',
          borrower: { id: current.id, name: current.legalName, gstin: current.gstin, pan: current.pan },
          policy,
        },
        null,
        2,
      );
      const docSha = await sha256Hex(preview);
      const doc: VaultDocument = {
        id: docId,
        name: `${plan.insurerShort}_${plan.coverType}_Policy_${policyNumber.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`,
        category: 'Insurance Policy',
        period: `${policy.coverType} · ${policy.policyNumber}`,
        issuer: policy.insurerName,
        mimeType: 'application/pdf',
        size: 196_608,
        sha256: docSha,
        uploadedAt: nowDate.toISOString(),
        source: 'demo',
        health: 'healthy',
        verified: true,
        preview,
        note: 'Policy schedule generated via the sme.bom.ae insurer marketplace (sandbox). Policy SHA-256 covers the schedule with verificationHash set to empty.',
      };
      updateProfile(profileId, (profileCurrent) => ({
        ...profileCurrent,
        insurance: { ...profileCurrent.insurance, policy },
        docs: [doc, ...profileCurrent.docs.filter((item) => item.category !== 'Insurance Policy')],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'insurance_policy_activated',
        detail: `Activated ${plan.insurerName} plan "${plan.planName}" (${plan.coverType}) — sum insured ${formatLakhs(sumInsuredLakhs)}; Bank Hypothecation clause added in favour of ${requirement.hypothecationBankName}.`,
        token: verificationHash,
      });
      toast(
        `Policy activated — ${plan.insurerName} ${plan.coverType} with Bank Hypothecation clause in favour of ${requirement.hypothecationBankName}.`,
        'success',
      );
      return policy;
    },
    [state.activeProfileId, state.profiles, updateProfile, appendAudit, toast],
  );

  const saveUploadedInsurancePolicy = useCallback(
    async (policy: InsurancePolicy, doc: VaultDocument) => {
      const profileId = state.activeProfileId;
      updateProfile(profileId, (current) => ({
        ...current,
        insurance: { ...current.insurance, policy },
        docs: [doc, ...current.docs.filter((item) => item.category !== 'Insurance Policy')],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'insurance_policy_uploaded',
        detail: `Uploaded existing ${policy.insurerName} ${policy.coverType} policy ${policy.policyNumber} — sum insured ${formatLakhs(policy.sumInsuredLakhs)}; Bank Hypothecation clause ${policy.hypothecation.included ? `in favour of ${policy.hypothecation.bankName}` : 'not attached'}.`,
        token: policy.verificationHash,
      });
      toast(`Policy uploaded and SHA-256 verified — ${policy.policyNumber} added to Active Policy Vault.`, 'success');
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const toggleInsurancePlanPublished = useCallback(
    (planId: string, published: boolean) => {
      setState((prev) => ({
        ...prev,
        publishedInsurancePlans: { ...prev.publishedInsurancePlans, [planId]: published },
      }));
      const plan = getInsurancePlan(planId);
      toast(
        `${plan?.planName ?? 'Plan'} ${published ? 'published on' : 'unpublished from'} sme.bom.ae (sandbox).`,
        published ? 'success' : 'info',
      );
    },
    [toast],
  );

  const sendContactMessage = useCallback(
    async (input: ContactMessageInput): Promise<ContactActivity> => {
      const profileId = state.activeProfileId;
      const timestamp = new Date().toISOString();
      const token = await sha256Hex(
        stableStringify({
          channel: input.channel,
          recipientEmail: input.recipientEmail,
          subject: input.subject,
          timestamp,
          nonce: randomHex(8),
        }),
      );
      const entry: ContactActivity = {
        id: makeId('msg'),
        timestamp,
        channel: input.channel,
        recipientName: input.recipientName,
        recipientEmail: input.recipientEmail,
        organization: input.organization,
        subject: input.subject,
        body: input.body,
        status: 'sent_sandbox',
        token,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        contactActivity: [entry, ...current.contactActivity],
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'contact_message_sent',
        detail: `Message sent to ${input.recipientName} (${input.organization}) via Contact Desk — "${input.subject}".`,
        token,
      });
      toast(`Message sent to ${input.recipientName} (sandbox) and saved to activity log.`, 'success');
      return entry;
    },
    [state.activeProfileId, updateProfile, appendAudit, toast],
  );

  const raiseClarification = useCallback(
    async (profileId: ProfileId, input: RaiseClarificationInput): Promise<ClarificationRequest> => {
      const target = state.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const timestamp = new Date().toISOString();
      const subject = input.subject.trim();
      const detail = input.detail.trim();
      if (!subject || !detail) throw new Error('Enter both a subject and the clarification detail.');
      const token = await sha256Hex(
        stableStringify({
          profileId,
          source: input.source,
          category: input.category,
          subject,
          detail,
          timestamp,
          nonce: randomHex(8),
        }),
      );
      const contactActivityId = makeId('msg');
      let activity: ContactActivity;
      let requestedBy: string;
      let organization: string;
      if (input.source === 'ca') {
        requestedBy = target.ca.name;
        organization = target.ca.firm;
        activity = {
          id: contactActivityId,
          timestamp,
          channel: 'ca',
          recipientName: target.ca.name,
          recipientEmail: target.ca.email,
          organization: target.ca.firm,
          subject: `Clarification request: ${subject}`,
          body: detail,
          status: 'received_sandbox',
          direction: 'incoming',
          token,
        };
      } else {
        const lender = getLender(state.activeLenderId);
        const contact = BANK_RM_CONTACTS[lender.id] ?? BANK_RM_CONTACTS.hdfc;
        const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
        requestedBy = `${lender.name} · ${contact.name}`;
        organization = lender.name;
        activity = {
          id: contactActivityId,
          timestamp,
          channel: 'bank',
          recipientName: contact.name,
          recipientEmail: contact.email,
          organization: `${lender.name} · ${officer.empId}`,
          subject: `Bank query: ${subject}`,
          body: detail,
          status: 'received_sandbox',
          direction: 'incoming',
          token,
        };
      }
      const request: ClarificationRequest = {
        id: makeId('clr'),
        source: input.source,
        category: input.category,
        subject,
        detail,
        requestedBy,
        organization,
        requestedAt: timestamp,
        status: 'open',
        token,
        contactActivityId,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        clarifications: [request, ...current.clarifications],
        contactActivity: [
          { ...activity, relatedClarificationId: request.id },
          ...current.contactActivity,
        ],
      }));
      await appendAudit(profileId, {
        actor: input.source === 'ca' ? 'CA' : 'Lender',
        action: input.source === 'ca' ? 'ca_query_raised' : 'bank_query_raised',
        detail:
          input.source === 'ca'
            ? `${requestedBy} raised a clarification request and put ${target.legalName} on file hold — "${subject}". Pushed to the SME dashboard and Contact Desk.`
            : `${requestedBy} raised a bank query on ${target.legalName} — "${subject}". Sent to the SME Contact Desk.`,
        token,
        lenderId: input.source === 'bank' ? state.activeLenderId : undefined,
      });
      toast(
        input.source === 'ca'
          ? `Clarification sent to ${target.shortName} — file is on hold until resolved.`
          : `Bank query sent to ${target.shortName}'s Contact Desk.`,
        'success',
      );
      return request;
    },
    [state.activeProfileId, state.profiles, updateProfile, appendAudit, toast],
  );

  const resolveClarification = useCallback(
    async (profileId: ProfileId, clarificationId: string) => {
      const target = state.profiles[profileId];
      const query = target?.clarifications.find((item) => item.id === clarificationId);
      if (!target || !query || query.status === 'resolved') return;
      const resolvedAt = new Date().toISOString();
      updateProfile(profileId, (current) => ({
        ...current,
        clarifications: current.clarifications.map((item) =>
          item.id === clarificationId
            ? { ...item, status: 'resolved', resolvedAt, resolvedBy: 'SME Owner' }
            : item,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'SME Owner',
        action: 'clarification_resolved',
        detail: `Resolved clarification request from ${query.requestedBy} (${query.organization}) — "${query.subject}".`,
        token: query.token,
      });
      toast(
        query.source === 'ca'
          ? 'Clarification marked resolved — the CA file hold is lifted.'
          : 'Bank query marked resolved.',
        'success',
      );
    },
    [state.profiles, updateProfile, appendAudit, toast],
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
      const udin = generateSimulatedUdin(CA_MEMBERSHIP_NO, certifiedAt);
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

  const certifyBankCertificate = useCallback(
    async (profileId: ProfileId, type: CaBankCertificateType): Promise<CaBankCertificate> => {
      const target = state.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const certifiedAt = new Date();
      const certificate = await buildBankCertificate({ profile: target, type, certifiedAt });
      updateProfile(profileId, (current) => ({
        ...current,
        caBankCertificates: [
          certificate,
          ...current.caBankCertificates.filter((item) => item.type !== type),
        ],
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_bank_certificate_certified',
        detail: `${target.ca.name} certified ${certificate.label} for ${target.legalName} (${certificate.financialYear}) — simulated UDIN ${certificate.udin} attached; synced live to the Bank BRE Pack.`,
        token: certificate.stampHash,
      });
      toast(
        `${getBankCertificateDefinition(type).shortLabel} certified — UDIN ${certificate.udin} synced to the BRE Pack.`,
        'success',
      );
      return certificate;
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const toggleStatutoryChecklist = useCallback(
    async (profileId: ProfileId, itemId: StatutoryChecklistId, done: boolean) => {
      const target = state.profiles[profileId];
      const item = target?.statutoryChecklist.find((entry) => entry.id === itemId);
      if (!target || !item || !item.applicable) return;
      const updatedAt = new Date().toISOString();
      updateProfile(profileId, (current) => ({
        ...current,
        statutoryChecklist: current.statutoryChecklist.map((entry) =>
          entry.id === itemId
            ? {
                ...entry,
                done,
                completedAt: done ? updatedAt : undefined,
                updatedBy: done ? target.ca.name : undefined,
              }
            : entry,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'CA',
        action: 'ca_checklist_updated',
        detail: `Statutory audit & filing checklist updated for ${target.legalName} — ${item.label}: ${done ? 'marked complete' : 'reopened'}.`,
      });
      toast(`${item.label} ${done ? 'marked complete' : 'reopened'}.`, 'success');
    },
    [state.profiles, updateProfile, appendAudit, toast],
  );

  const recordBreDecision = useCallback(
    async (profileId: ProfileId, input: RecordBreDecisionInput): Promise<BreSanctionDecision> => {
      const target = state.profiles[profileId];
      if (!target) throw new Error('Business profile not found.');
      const lender = getLender(state.activeLenderId);
      const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
      const decidedAt = new Date().toISOString();
      let clarification: ClarificationRequest | undefined;
      if (input.decision === 'query_raised') {
        const subject = input.querySubject?.trim() || `Bank query on ${target.legalName} credit proposal`;
        const detail =
          input.queryDetail?.trim() ||
          input.notes.trim() ||
          'Please review the query and respond through Contact Desk.';
        clarification = await raiseClarification(profileId, {
          source: 'bank',
          category: 'document',
          subject,
          detail,
        });
      }
      const label =
        input.decision === 'in_principle_sanction'
          ? 'In-Principle Sanction'
          : input.decision === 'hold'
            ? 'Hold'
            : 'Bank Query';
      const prefix =
        input.decision === 'in_principle_sanction'
          ? 'IPS'
          : input.decision === 'hold'
            ? 'HOLD'
            : 'QRY';
      const reference = `${prefix}-${lender.id.toUpperCase()}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const amountLakhs =
        input.decision === 'in_principle_sanction' &&
        typeof input.amountLakhs === 'number' &&
        Number.isFinite(input.amountLakhs) &&
        input.amountLakhs > 0
          ? round2(input.amountLakhs)
          : undefined;
      const notes =
        input.notes.trim() ||
        (input.decision === 'in_principle_sanction'
          ? 'In-principle sanction subject to satisfactory insurance, CERSAI charge creation and pre-disbursement conditions.'
          : input.decision === 'hold'
            ? 'Proposal put on hold pending clarification / credit committee review.'
            : 'Bank query raised — awaiting SME response through Contact Desk.');
      const token = await sha256Hex(
        stableStringify({
          profileId,
          lenderId: lender.id,
          decision: input.decision,
          amountLakhs: amountLakhs ?? null,
          notes,
          reference,
          decidedAt,
          nonce: randomHex(8),
        }),
      );
      const decision: BreSanctionDecision = {
        id: makeId('dec'),
        decision: input.decision,
        lenderId: lender.id,
        lenderName: lender.name,
        officer: `${officer.officer} (${officer.empId})`,
        decidedAt,
        amountLakhs,
        notes,
        reference,
        token,
        clarificationId: clarification?.id,
      };
      updateProfile(profileId, (current) => ({
        ...current,
        breDecisions: [decision, ...current.breDecisions],
      }));
      await appendAudit(profileId, {
        actor: 'Lender',
        action: 'sanction_decision_recorded',
        detail: `${lender.name} recorded ${label} for ${target.legalName}${amountLakhs ? ` — ${formatLakhs(amountLakhs)}` : ''}. Ref ${reference}. ${notes}`,
        token,
        lenderId: lender.id,
      });
      toast(
        input.decision === 'in_principle_sanction'
          ? `In-Principle Sanction recorded${amountLakhs ? ` — ${formatLakhs(amountLakhs)}` : ''}. Ref ${reference}.`
          : input.decision === 'hold'
            ? `Proposal put on Hold. Ref ${reference}.`
            : `Bank query sent to ${target.shortName}'s Contact Desk. Ref ${reference}.`,
        'success',
      );
      return decision;
    },
    [state.activeLenderId, state.profiles, raiseClarification, updateProfile, appendAudit, toast],
  );

  const updateCersaiReadiness = useCallback(
    async (profileId: ProfileId, step: CersaiStepId, value: boolean) => {
      const target = state.profiles[profileId];
      if (!target) return;
      const lender = getLender(state.activeLenderId);
      const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
      const updatedAt = new Date().toISOString();
      const stepLabel =
        step === 'collateral_documents_collected'
          ? 'Collateral documents collected'
          : step === 'registry_verification_complete'
            ? 'Registry verification complete'
            : step === 'charge_holder_consent'
              ? 'Charge-holder & borrower consent'
              : 'CERSAI filing acknowledged';
      updateProfile(profileId, (current) => ({
        ...current,
        cersai: {
          ...current.cersai,
          steps: { ...current.cersai.steps, [step]: value },
          updatedAt,
          updatedBy: `${lender.name} · ${officer.officer} (${officer.empId})`,
        },
      }));
      await appendAudit(profileId, {
        actor: 'Lender',
        action: 'cersai_readiness_updated',
        detail: `CERSAI security-interest readiness updated for ${target.legalName} — ${stepLabel}: ${value ? 'complete' : 'pending'}.`,
        lenderId: lender.id,
      });
      toast(`CERSAI readiness updated — ${stepLabel} ${value ? 'marked complete' : 'set pending'}.`, 'success');
    },
    [state.activeLenderId, state.profiles, updateProfile, appendAudit, toast],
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
                govRejected: false,
                govRejectedAt: undefined,
                govRejectedBy: undefined,
                govRejectionCode: undefined,
                govRejectionReason: undefined,
                govRejectionNote: undefined,
                govRejectionResolvedByDocId: undefined,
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

  const rejectRegistryVerification = useCallback(
    async (profileId: ProfileId, docId: string, code: RegistryRejectionCode, note?: string) => {
      const target = state.profiles[profileId];
      const doc = target?.docs.find((item) => item.id === docId);
      if (!target || !doc) return;
      if (!REGISTRY_DOC_CATEGORIES.includes(doc.category)) {
        throw new Error('Only Land Patta / Title Deed, Lease Agreement and Trade License records can be flagged or rejected.');
      }
      const option = getRejectionOption(code);
      const rejectedAt = new Date().toISOString();
      const verifier = VERIFIER_CREDENTIALS[target.state] ?? {
        node: `${target.state} e-Registry Node`,
        officer: 'Registry Verifier',
        id: 'GOV-IN-0412',
      };
      const rejectedBy = `Government / Registry Verifier · ${verifier.node} (${verifier.id})`;
      const cleanNote = note?.trim() || undefined;
      const token = await sha256Hex(
        stableStringify({
          documentSha256: doc.sha256,
          code,
          note: cleanNote ?? '',
          rejectedAt,
          rejectedBy,
          profileId,
          documentId: doc.id,
          nonce: randomHex(6),
        }),
      );
      updateProfile(profileId, (current) => ({
        ...current,
        docs: current.docs.map((item) =>
          item.id === docId
            ? {
                ...item,
                govVerified: false,
                govVerifiedAt: undefined,
                govVerifiedBy: undefined,
                govRegistryRef: undefined,
                govStampHash: undefined,
                govRejected: true,
                govRejectedAt: rejectedAt,
                govRejectedBy: rejectedBy,
                govRejectionCode: code,
                govRejectionReason: option.label,
                govRejectionNote: cleanNote,
                govRejectionResolvedByDocId: undefined,
              }
            : item,
        ),
      }));
      await appendAudit(profileId, {
        actor: 'Government Verifier',
        action: 'registry_rejected',
        detail: `Registry verification flagged / rejected for ${doc.category} (${doc.name}) — ${option.label}${cleanNote ? `: ${cleanNote}` : ''}. Fix instruction sent to the SME Offline Collateral tab.`,
        token,
      });
      toast(
        `${doc.category} flagged — rejection reason and fix instruction sent to ${target.shortName}'s Offline Collateral tab.`,
        'warning',
      );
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
    const oldDocs = Object.values(state.profiles).flatMap((item) => item.docs).filter((doc) => doc.hasBlob);
    oldDocs.forEach((doc) => {
      void deleteFileBlob(doc.id);
    });
    const fresh = await buildDemoState(new Date());
    setState(fresh);
    setRoleState('sme');
    setPage('overview');
    setRoleLoginSession(null);
    setSmeOtpChallenge(null);
    setSidebarOpen(false);
    setSettingsOpen(false);
    setExportOpen(false);
    setConsentComposerOpen(false);
    setConsentPrefillLender(null);
    setNow(new Date());
    toast('Demo data reset to the two seeded SME profiles — custom businesses were removed.', 'success');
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
    roleLoginSession,
    navigate,
    setRole,
    setRoleLoginLocked,
    requestSmeLoginOtp,
    loginWithRole,
    logoutRole,
    createBusiness,
    downloadVaultBackup,
    restoreVaultBackup,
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
    updateInsuranceRequirement,
    activateInsurancePlan,
    saveUploadedInsurancePolicy,
    toggleInsurancePlanPublished,
    sendContactMessage,
    updateCashBridge,
    attestCashBridge,
    saveCashBookFile,
    addCashComplianceEntry,
    removeCashComplianceEntry,
    raiseClarification,
    resolveClarification,
    certifyFinancials,
    certifyBankCertificate,
    toggleStatutoryChecklist,
    recordBreDecision,
    updateCersaiReadiness,
    stampRegistryVerification,
    rejectRegistryVerification,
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
