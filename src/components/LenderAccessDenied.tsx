import { ArrowLeft, Clock, Lock, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getLenderAccess } from '../lib/access';
import { getLender } from '../data/catalog';
import { formatDateTime } from '../lib/format';
import { Badge, Button } from './ui';

export function LenderAccessDenied() {
  const { profile, state, now, setRole } = useApp();
  const lender = getLender(state.activeLenderId);
  const access = getLenderAccess(profile, state.activeLenderId, now);
  const lastGrant = access.latestGrant;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="card overflow-hidden">
        <div className="hero-grid relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-6 py-8 text-center text-white sm:px-10 sm:py-10">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-red-400/10 blur-3xl" aria-hidden="true" />
          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.07]">
            <Lock className="h-7 w-7 text-amber-300" aria-hidden="true" />
          </div>
          <div className="relative z-10 mt-4 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-amber-200">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Access restricted
            </span>
          </div>
          <h2 className="relative z-10 mt-3 text-2xl font-extrabold tracking-tight sm:text-[28px]">
            {lender.name} does not have active consent
          </h2>
          <p className="relative z-10 mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-navy-100/90">
            {profile.legalName} has not granted {lender.name} active access to its credit locker — or the SME has revoked / let the consent expire. No documents, ratios, score or credit memo are visible in this view.
          </p>
        </div>

        <div className="space-y-4 px-6 py-6 sm:px-10">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Borrower</p>
              <p className="mt-1.5 text-[13.5px] font-extrabold text-navy-950">{profile.legalName}</p>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">{profile.entityType} · {profile.city}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Lender session</p>
              <p className="mt-1.5 text-[13.5px] font-extrabold text-navy-950">{lender.name}</p>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">{lender.category} · {lender.productHint}</p>
            </div>
          </div>

          {lastGrant && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Most recent consent from this SME</p>
                <Badge tone={lastGrant.status === 'revoked' ? 'red' : 'slate'} dot>
                  {lastGrant.status === 'revoked'
                    ? 'Revoked'
                    : new Date(lastGrant.expiresAt).getTime() <= now.getTime()
                      ? 'Expired'
                      : 'Inactive'}
                </Badge>
              </div>
              <p className="mt-2 text-[12px] font-semibold text-navy-950">{lastGrant.purpose}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-medium text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {lastGrant.status === 'revoked' && lastGrant.revokedAt
                    ? `Revoked on ${formatDateTime(lastGrant.revokedAt)}`
                    : `Expired on ${formatDateTime(lastGrant.expiresAt)}`}
                </span>
                <span className="text-slate-300">·</span>
                <span>Granted {formatDateTime(lastGrant.createdAt)}</span>
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3.5 text-[12px] leading-relaxed text-sky-950">
            <strong>Why this happens:</strong> consent is checked on every action and every page render. If the SME revokes access or the expiry window lapses, the data room locks immediately — even mid-session. {lender.name} can ask the SME to grant a new consent from the SME Owner View.
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] leading-relaxed text-slate-500">
              You can switch to another lender using the selector in the top bar, or return to SME Owner View.
            </p>
            <Button variant="primary" onClick={() => setRole('sme')} className="shrink-0">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Switch to SME Owner View
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
