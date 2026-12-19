import { useMemo, useState, type ComponentType } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Calculator,
  CheckCircle2,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_BYLINE } from '../data/catalog';
import type { Role } from '../types';
import { Badge, Button, Toggle, cn } from './ui';

interface RoleLoginOption {
  id: Role;
  label: string;
  shortLabel: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  fieldLabel: string;
  placeholder: string;
}

const ROLE_LOGIN_OPTIONS: RoleLoginOption[] = [
  {
    id: 'sme',
    label: 'SME Owner',
    shortLabel: 'SME',
    description: 'Sign in with your registered GSTIN and a 6-digit OTP sent to the registered mobile.',
    icon: Briefcase,
    fieldLabel: 'Registered GSTIN',
    placeholder: '27AAAPA1234F1ZJ',
  },
  {
    id: 'ca',
    label: 'Chartered Accountant',
    shortLabel: 'CA',
    description: 'Sign in with your ICAI Membership Registration Number (MRN) to open assigned client files.',
    icon: Calculator,
    fieldLabel: 'ICAI Membership Registration Number (MRN)',
    placeholder: '148293',
  },
  {
    id: 'lender',
    label: 'Bank / NBFC / BRE Partner',
    shortLabel: 'Bank / BRE',
    description: 'Sign in with your institutional BRE officer ID to access consent-gated borrower files.',
    icon: Landmark,
    fieldLabel: 'Institutional ID',
    placeholder: 'HDFC-BRE-2041',
  },
  {
    id: 'verifier',
    label: 'Government / Registry Verifier',
    shortLabel: 'Gov / Registry',
    description: 'Sign in with your Registry Node ID to verify and stamp physical collateral records.',
    icon: BadgeCheck,
    fieldLabel: 'Registry Node ID',
    placeholder: 'GOV-MH-0412',
  },
];

export function RoleLoginScreen() {
  const { state, setRoleLoginLocked, requestSmeLoginOtp, loginWithRole } = useApp();
  const [role, setRole] = useState<Role>('sme');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [pendingProfileName, setPendingProfileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const option = ROLE_LOGIN_OPTIONS.find((item) => item.id === role) ?? ROLE_LOGIN_OPTIONS[0];
  const RoleIcon = option.icon;
  const profiles = useMemo(() => Object.values(state.profiles), [state.profiles]);

  const resetForRole = (nextRole: Role) => {
    setRole(nextRole);
    setIdentifier('');
    setOtp('');
    setOtpSent(false);
    setDevOtp(null);
    setPendingProfileName(null);
    setError(null);
    setBusy(false);
  };

  const handleSendOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const result = await requestSmeLoginOtp(identifier);
      if (!result.ok) {
        setError(result.error ?? 'Could not send OTP.');
        setOtpSent(false);
        setDevOtp(null);
        return;
      }
      setOtpSent(true);
      setDevOtp(result.otp ?? null);
      setPendingProfileName(result.profileName ?? null);
      setOtp('');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async () => {
    setError(null);
    setBusy(true);
    try {
      const result = await loginWithRole({
        role,
        identifier,
        otp: role === 'sme' ? otp : undefined,
      });
      if (!result.ok) {
        setError(result.error ?? 'Authentication failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] text-white">
      <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="pointer-events-none absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1180px] flex-col px-4 py-5 sm:px-6 lg:px-8">
        {/* Banner */}
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-300/25 bg-amber-400/[0.08] px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400 text-navy-950">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="text-[11.5px] leading-snug text-navy-100">
              <strong className="font-extrabold text-amber-200">Production Auth Preview</strong> — Demo Mode is locked. Each role authenticates into its own isolated workspace.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-auto">
            <span className="text-[10.5px] font-bold text-navy-100">Lock to Role Login Screen</span>
            <Toggle
              checked
              onChange={(next) => setRoleLoginLocked(next)}
              label="Lock to Role Login Screen"
              size="sm"
            />
          </div>
        </div>

        <div className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-12 lg:gap-10">
          {/* Brand / explanation */}
          <div className="lg:col-span-5">
            <div className="flex items-center gap-3">
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/35 bg-white/[0.07] shadow-inner">
                <ShieldCheck className="h-6 w-6 text-emerald-400" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[18px] font-extrabold leading-tight tracking-tight">SME Credit Locker</p>
                <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-emerald-300">Business Credit Vault</p>
              </div>
            </div>
            <h1 className="mt-7 text-[28px] font-extrabold leading-tight tracking-tight sm:text-[34px]">
              One locker.<br />Four isolated workspaces.
            </h1>
            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-navy-100/90">
              This preview demonstrates how production authentication separates access by role. SME Owners sign in with GSTIN + OTP, CAs with their ICAI MRN, Bank / BRE officers with an institutional ID, and Registry Verifiers with a node ID — each landing only in their own workspace.
            </p>
            <div className="mt-6 space-y-2.5">
              {ROLE_LOGIN_OPTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.07] text-emerald-300">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-extrabold text-white">{item.label}</p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-navy-200">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-5 text-[10.5px] font-medium text-navy-300">
              Sandbox preview: OTPs and credentials are simulated. Toggle off to return to the 1-click 4-role switcher used by Buildathon judges.
            </p>
          </div>

          {/* Login card */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-white/15 bg-white p-5 text-navy-950 shadow-modal sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-400">Role login</p>
                  <h2 className="mt-0.5 text-[20px] font-extrabold tracking-tight text-navy-950">Sign in to your workspace</h2>
                </div>
                <Badge tone="amber">Simulated auth · preview</Badge>
              </div>

              {/* Role tabs */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ROLE_LOGIN_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = role === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => resetForRole(item.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition',
                        active
                          ? 'border-navy-900 bg-navy-900 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-navy-300 hover:bg-slate-50',
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-emerald-300' : 'text-slate-400')} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-extrabold">{item.shortLabel}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-emerald-300">
                    <RoleIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[13.5px] font-extrabold text-navy-950">{option.label}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{option.description}</p>
                  </div>
                </div>

                {error && (
                  <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-red-800" role="alert">
                    {error}
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-bold text-slate-700">{option.fieldLabel}</span>
                    <input
                      type="text"
                      value={identifier}
                      onChange={(event) => {
                        setIdentifier(role === 'sme' ? event.target.value.toUpperCase() : event.target.value.toUpperCase());
                        if (role === 'sme') {
                          setOtpSent(false);
                          setDevOtp(null);
                          setPendingProfileName(null);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && role !== 'sme') void handleLogin();
                      }}
                      placeholder={option.placeholder}
                      spellCheck={false}
                      autoComplete="off"
                      className="field h-10 py-2 font-mono text-[12.5px] font-bold tracking-wide"
                    />
                  </label>

                  {role === 'sme' && otpSent && (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-emerald-950">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        <div>
                          <p className="font-extrabold font-bold">
                            OTP sent to the registered mobile for {pendingProfileName ?? 'your business'} (sandbox).
                          </p>
                          <p className="mt-0.5">
                            Sandbox OTP:{' '}
                            <strong className="font-mono text-[13px] font-extrabold tracking-[0.12em]">{devOtp}</strong>
                          </p>
                        </div>
                      </div>
                      <label className="block">
                        <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Enter 6-digit OTP</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={otp}
                          onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') void handleLogin();
                          }}
                          placeholder="••••••"
                          maxLength={6}
                          className="field h-10 py-2 font-mono text-[15px] font-extrabold tracking-[0.3em]"
                        />
                      </label>
                    </div>
                  )}

                  {role === 'sme' ? (
                    otpSent ? (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="emerald" onClick={() => void handleLogin()} disabled={busy || otp.length !== 6}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
                          {busy ? 'Verifying…' : 'Verify OTP & Enter Locker'}
                        </Button>
                        <Button variant="secondary" onClick={() => void handleSendOtp()} disabled={busy}>
                          Resend OTP
                        </Button>
                      </div>
                    ) : (
                      <Button variant="primary" onClick={() => void handleSendOtp()} disabled={busy || !identifier.trim()}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
                        {busy ? 'Sending OTP…' : 'Send OTP (Sandbox)'}
                      </Button>
                    )
                  ) : (
                    <Button variant="primary" onClick={() => void handleLogin()} disabled={busy || !identifier.trim()}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                      {busy ? 'Authenticating…' : 'Sign in to workspace'}
                    </Button>
                  )}
                </div>

                {/* Sandbox hints */}
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-3 text-[10.5px] leading-relaxed text-slate-500">
                  <p className="font-extrabold uppercase tracking-[0.1em] text-slate-400">Sandbox credentials for this preview</p>
                  {role === 'sme' && (
                    <div className="mt-1.5 space-y-1.5">
                      <p>Use a GSTIN from a locker in this browser, then enter the OTP shown above.</p>
                      <div className="flex flex-wrap gap-1.5">
                        {profiles.slice(0, 4).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setIdentifier(item.gstin);
                              setOtpSent(false);
                              setDevOtp(null);
                              setPendingProfileName(null);
                              setError(null);
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] font-bold text-navy-900 transition hover:border-navy-300 hover:bg-white"
                          >
                            {item.name} · {item.gstin}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {role === 'ca' && (
                    <p className="mt-1">
                      ICAI MRN: <strong className="font-mono text-navy-950">148293</strong> (CA Rohan Deshmukh · Deshmukh &amp; Associates).
                    </p>
                  )}
                  {role === 'lender' && (
                    <p className="mt-1">
                      Institutional IDs: <strong className="font-mono text-navy-950">HDFC-BRE-2041</strong> (HDFC Bank · Priya Nair) or{' '}
                      <strong className="font-mono text-navy-950">BAJAJ-BRE-0916</strong> (Bajaj Finance · Rahul Sethi). SBI and ICICI IDs also exist but have no active consent in the demo.
                    </p>
                  )}
                  {role === 'verifier' && (
                    <p className="mt-1">
                      Registry Node IDs: <strong className="font-mono text-navy-950">GOV-MH-0412</strong> (Maharashtra) or{' '}
                      <strong className="font-mono text-navy-950">GOV-DL-0208</strong> (Delhi).
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-medium text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Each role only sees its own workspace; role switching requires sign out.
                </span>
                <span>{BRAND_BYLINE}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
