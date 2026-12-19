import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
  Building2,
  Clock,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Package,
  Receipt,
  Scale,
  ShieldCheck,
  Umbrella,
  Unlock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CONSENT_SCOPES,
  LENDERS,
  categoryToScope,
  getLender,
  type ConsentScopeDefinition,
} from '../data/catalog';
import { expiryOptionLabel } from '../lib/format';
import type { ConsentExpiryOption, ConsentScopeId } from '../types';
import { Badge, Button, Modal, Toggle, cn } from './ui';

const SCOPE_ICONS: Record<ConsentScopeId, ComponentType<{ className?: string }>> = {
  gst: FileText,
  itr: Receipt,
  financials: Scale,
  aa: Landmark,
  udyam: ShieldCheck,
  collateral: Building2,
  stock: Package,
  insurance: Umbrella,
};

const EXPIRY_OPTIONS: Array<{ id: ConsentExpiryOption; label: string; hint: string }> = [
  { id: '24h', label: '24 hours', hint: 'Fastest expiry' },
  { id: '7d', label: '7 days', hint: 'Recommended' },
  { id: '30d', label: '30 days', hint: 'Extended review' },
];

const DEFAULT_SCOPES: ConsentScopeId[] = ['gst', 'itr', 'financials', 'aa', 'collateral', 'stock', 'insurance'];

export function ConsentComposerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, consentPrefillLender, createConsent } = useApp();
  const [lenderId, setLenderId] = useState('hdfc');
  const [scopes, setScopes] = useState<Set<ConsentScopeId>>(new Set(DEFAULT_SCOPES));
  const [expiryOption, setExpiryOption] = useState<ConsentExpiryOption>('7d');
  const [readOnly, setReadOnly] = useState(true);
  const [purpose, setPurpose] = useState('MSME credit assessment');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLenderId(consentPrefillLender && LENDERS.some((lender) => lender.id === consentPrefillLender) ? consentPrefillLender : 'hdfc');
    setScopes(new Set(DEFAULT_SCOPES));
    setExpiryOption('7d');
    setReadOnly(true);
    setPurpose('MSME credit assessment');
    setSubmitting(false);
    setError(null);
  }, [open, consentPrefillLender]);

  const docCounts = useMemo(() => {
    const counts: Record<ConsentScopeId, number> = {
      gst: 0,
      itr: 0,
      financials: 0,
      aa: 0,
      udyam: 0,
      collateral: 0,
      stock: 0,
      insurance: 0,
    };
    profile.docs.forEach((doc) => {
      counts[categoryToScope(doc.category)] += 1;
    });
    return counts;
  }, [profile.docs]);

  const toggleScope = (scope: ConsentScopeDefinition) => {
    setScopes((prev) => {
      const next = new Set(prev);
      if (next.has(scope.id)) next.delete(scope.id);
      else next.add(scope.id);
      return next;
    });
    setError(null);
  };

  const selectedLender = getLender(lenderId);
  const selectedScopes = CONSENT_SCOPES.filter((scope) => scopes.has(scope.id));
  const memoEnabled = scopes.has('aa');

  const handleSubmit = async () => {
    if (scopes.size === 0) {
      setError('Select at least one data scope to share.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createConsent({
        lenderId,
        scopes: Array.from(scopes),
        expiryOption,
        readOnly,
        purpose,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the consent grant.');
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Create consent grant"
      subtitle={`Choose exactly what ${selectedLenderName(lenderId)} can access from ${profile.shortName}'s vault. Access is time-bound, read-only by default, and revocable instantly.`}
      icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      size="xl"
      hideClose={submitting}
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={() => void handleSubmit()} disabled={submitting || scopes.size === 0}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? 'Generating SHA-256 token…' : 'Grant Consent & Generate Token'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800" role="alert">
            {error}
          </div>
        )}

        {/* Lender */}
        <div>
          <p className="label mb-2">1 · Select bank or NBFC</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {LENDERS.map((lender) => {
              const active = lender.id === lenderId;
              return (
                <button
                  key={lender.id}
                  type="button"
                  onClick={() => setLenderId(lender.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                    active
                      ? 'border-navy-900 bg-navy-50/60 ring-1 ring-navy-900'
                      : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[9.5px] font-extrabold"
                    style={{ backgroundColor: lender.bg, color: lender.color }}
                  >
                    {lender.short}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-extrabold text-navy-950">{lender.name}</span>
                    <span className="block text-[10px] font-semibold text-slate-500">{lender.category} · {lender.productHint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scopes */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="label">2 · Choose documents &amp; data to share</p>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
              <span>{selectedScopes.length} of {CONSENT_SCOPES.length} scopes selected</span>
              <button
                type="button"
                onClick={() => setScopes(new Set(CONSENT_SCOPES.map((scope) => scope.id)))}
                className="font-bold text-navy-700 hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setScopes(new Set())}
                className="font-bold text-slate-500 hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {CONSENT_SCOPES.map((scope) => {
              const checked = scopes.has(scope.id);
              const Icon = SCOPE_ICONS[scope.id];
              const count = docCounts[scope.id];
              return (
                <label
                  key={scope.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition',
                    checked ? 'border-navy-200 bg-navy-50/40' : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleScope(scope)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                  />
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      checked ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] font-extrabold text-navy-950">{scope.label}</span>
                      {scope.id === 'aa' && (
                        <Badge tone="navy">Required for AI Credit Exposure Memo</Badge>
                      )}
                      {scope.id === 'aa' && <Badge tone="amber">Sensitive</Badge>}
                      {scope.id === 'stock' && <Badge tone="navy">Feeds BRE Pack</Badge>}
                      {scope.id === 'collateral' && <Badge tone="amber">Sensitive</Badge>}
                      {scope.id === 'insurance' && <Badge tone="navy">Feeds BRE Pack</Badge>}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-relaxed text-slate-500">{scope.description}</span>
                    <span className="mt-1 block text-[10.5px] font-bold text-slate-400">
                      {count > 0
                        ? `${count} verified document${count === 1 ? '' : 's'} in vault`
                        : 'No document in vault yet — summary data only'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Expiry + read-only */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="label mb-2">3 · Consent expiry</p>
            <div className="grid grid-cols-3 gap-2">
              {EXPIRY_OPTIONS.map((option) => {
                const active = option.id === expiryOption;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setExpiryOption(option.id)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-xl border px-3 py-2.5 text-left transition',
                      active
                        ? 'border-navy-900 bg-navy-50/60 ring-1 ring-navy-900'
                        : 'border-slate-200 bg-white hover:border-slate-300',
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-[12px] font-extrabold text-navy-950">
                      <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {option.label}
                    </span>
                    <span className={cn('mt-1 block text-[10.5px] font-semibold', active ? 'text-emerald-700' : 'text-slate-400')}>
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="label mb-2">4 · Access mode</p>
            <div
              className={cn(
                'flex items-start justify-between gap-4 rounded-xl border px-3.5 py-3',
                readOnly ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/50',
              )}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    readOnly ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
                  )}
                >
                  {readOnly ? <Lock className="h-4 w-4" aria-hidden="true" /> : <Unlock className="h-4 w-4" aria-hidden="true" />}
                </span>
                <div>
                  <p className="text-[12.5px] font-extrabold text-navy-950">
                    {readOnly ? 'Read-only access' : 'Read & download access'}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {readOnly
                      ? 'The lender can view documents, hashes and the credit memo, but downloads and printing are disabled.'
                      : 'The lender can also download originals / proofs and print the credit memo while consent is active.'}
                  </p>
                </div>
              </div>
              <Toggle checked={readOnly} onChange={setReadOnly} label="Read-only access" />
            </div>
          </div>
        </div>

        {/* Purpose */}
        <label className="block">
          <span className="label mb-1.5 block">5 · Purpose of sharing</span>
          <input
            type="text"
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            maxLength={140}
            placeholder="e.g. Working capital credit assessment"
            className="field h-10 py-2 text-[12.5px] font-semibold"
          />
        </label>

        {/* Summary */}
        <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-navy-700">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Consent preview
          </p>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
            <strong className="font-bold text-navy-950">{selectedLender.name}</strong> will get{' '}
            <strong className="font-bold text-navy-950">{readOnly ? 'read-only' : 'read & download'}</strong> access to{' '}
            <strong className="font-bold text-navy-950">{selectedScopes.length} scope{selectedScopes.length === 1 ? '' : 's'}</strong>{' '}
            ({selectedScopes.map((scope) => scope.shortLabel).join(', ') || 'none'}) for{' '}
            <strong className="font-bold text-navy-950">{expiryOptionLabel(expiryOption)}</strong>.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {selectedScopes.map((scope) => (
              <span key={scope.id} className="rounded-md bg-white px-2 py-1 text-[10.5px] font-bold text-navy-800 ring-1 ring-inset ring-navy-600/10">
                {scope.label}
              </span>
            ))}
          </div>
          {!memoEnabled && (
            <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-900">
              AA Bank Summary is not selected, so the lender will only see shared documents — the AI Credit Exposure Memo will be unavailable in their data room.
            </p>
          )}
          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
            A unique SHA-256 access token is generated for this grant and appended to the immutable audit log. Revoking it ends access immediately, even mid-session.
          </p>
        </div>
      </div>
    </Modal>
  );
}

function selectedLenderName(lenderId: string): string {
  return getLender(lenderId).name;
}
