import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { REGISTRY_DOC_CATEGORIES, VERIFIER_CREDENTIALS } from '../data/catalog';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  relativeTime,
  shortHash,
} from '../lib/format';
import type { Profile, VaultDocument } from '../types';
import { Badge, Button, CopyButton, Modal, cn } from '../components/ui';

interface QueueItem {
  client: Profile;
  doc: VaultDocument;
}

export function VerifierQueuePage() {
  const { state, profile, now, stampRegistryVerification } = useApp();
  const [filter, setFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [inspect, setInspect] = useState<QueueItem | null>(null);
  const [stampingId, setStampingId] = useState<string | null>(null);

  const verifier = VERIFIER_CREDENTIALS[profile.state] ?? {
    node: `${profile.state} e-Registry Node`,
    officer: 'Registry Verifier',
    id: 'GOV-IN-0412',
  };

  const allItems = useMemo<QueueItem[]>(() => {
    const items: QueueItem[] = [];
    Object.values(state.profiles).forEach((client) => {
      client.docs
        .filter((doc) => REGISTRY_DOC_CATEGORIES.includes(doc.category))
        .forEach((doc) => items.push({ client, doc }));
    });
    return items.sort((a, b) => {
      const pendingDiff = Number(Boolean(a.doc.govVerified)) - Number(Boolean(b.doc.govVerified));
      if (pendingDiff !== 0) return pendingDiff;
      return new Date(b.doc.uploadedAt).getTime() - new Date(a.doc.uploadedAt).getTime();
    });
  }, [state.profiles]);

  const pendingCount = allItems.filter((item) => !item.doc.govVerified).length;
  const verifiedCount = allItems.length - pendingCount;
  const items = allItems.filter((item) =>
    filter === 'all' ? true : filter === 'pending' ? !item.doc.govVerified : Boolean(item.doc.govVerified),
  );

  // Keep the inspect modal in sync with the latest stamped document.
  const inspectedLive = inspect
    ? {
        client: state.profiles[inspect.client.id],
        doc: state.profiles[inspect.client.id]?.docs.find((doc) => doc.id === inspect.doc.id) ?? inspect.doc,
      }
    : null;

  const handleStamp = async (clientId: Profile['id'], docId: string) => {
    setStampingId(docId);
    try {
      await stampRegistryVerification(clientId, docId);
    } finally {
      setStampingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Registry verification queue.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Dedicated Government / Registry Verifier desk for physical and offline records — Land Patta / Title Deed, Registered Lease Agreement and Shop / Municipal Trade License. Inspect file hashes and stamp registry verification to mark records <strong className="font-bold text-navy-950">Gov-Verified</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="navy">
            <Landmark className="h-3 w-3" aria-hidden="true" />
            {verifier.node} · {verifier.id}
          </Badge>
          <Badge tone="amber">Simulated registry</Badge>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Registry records in queue', value: String(allItems.length), hint: 'Across both demo SMEs', icon: FileText, tone: 'bg-navy-50 text-navy-800' },
          { label: 'Pending verification', value: String(pendingCount), hint: 'Awaiting registry stamp', icon: Clock, tone: pendingCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700' },
          { label: 'Gov-Verified', value: String(verifiedCount), hint: 'Stamped with SHA-256 ref', icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Verifier node', value: verifier.id, hint: verifier.node, icon: Landmark, tone: 'bg-sky-50 text-sky-700' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 truncate text-[19px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Queue */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Physical / offline record verification queue</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Every record was uploaded by the SME in Offline Collateral and hashed client-side with SHA-256. Verify the hash before stamping.
            </p>
          </div>
          <div className="inline-flex self-start rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200 lg:self-auto">
            {(
              [
                { id: 'all' as const, label: `All (${allItems.length})` },
                { id: 'pending' as const, label: `Pending (${pendingCount})` },
                { id: 'verified' as const, label: `Gov-Verified (${verifiedCount})` },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-[11.5px] font-bold transition',
                  filter === tab.id ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-navy-900',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">Nothing in this view</p>
            <p className="mt-1 text-[12px] text-slate-500">Try another filter or wait for SMEs to upload offline collateral records.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map(({ client, doc }) => {
              const isStamping = stampingId === doc.id;
              return (
                <article key={`${client.id}-${doc.id}`} className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-50/60 xl:flex-row xl:items-center xl:justify-between">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        doc.govVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
                      )}
                    >
                      {doc.govVerified ? <BadgeCheck className="h-5 w-5" aria-hidden="true" /> : <Building2 className="h-5 w-5" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[12.5px] font-extrabold text-navy-950">{doc.category}</p>
                        <Badge tone="slate">{client.name}</Badge>
                        <Badge tone="navy">{client.state}</Badge>
                        {doc.govVerified ? (
                          <Badge tone="emerald">
                            <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                            Gov-Verified
                          </Badge>
                        ) : (
                          <Badge tone="amber" dot>
                            Pending verification
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 truncate text-[11.5px] font-semibold text-slate-600" title={doc.name}>
                        {doc.name}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-medium text-slate-500">
                        <span>{doc.period} · {doc.issuer} · {formatFileSize(doc.size)}</span>
                        <span className="text-slate-300">·</span>
                        <span>Uploaded {formatDate(doc.uploadedAt)} ({relativeTime(doc.uploadedAt, now)})</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span className="font-mono text-[10.5px] text-slate-600">{shortHash(doc.sha256, 18, 12)}</span>
                        <CopyButton text={doc.sha256} compact />
                        <span className="text-[10px] font-medium text-slate-400">SHA-256</span>
                        {doc.govRegistryRef && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="font-mono text-[10.5px] font-bold text-emerald-700">{doc.govRegistryRef}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2 xl:flex-col xl:items-stretch">
                    <Button variant="secondary" size="sm" onClick={() => setInspect({ client, doc })}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Inspect hash
                    </Button>
                    <Button
                      variant={doc.govVerified ? 'secondary' : 'emerald'}
                      size="sm"
                      disabled={doc.govVerified || isStamping}
                      onClick={() => void handleStamp(client.id, doc.id)}
                    >
                      {isStamping ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {doc.govVerified ? 'Registry stamped' : isStamping ? 'Stamping…' : 'Stamp Registry Verification'}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Showing {items.length} of {allItems.length} registry records · stamps update the SME&apos;s locker, audit log and BRE pack instantly</span>
          <span>Gov stamp = SHA-256(document hash + registry ref + verifier + timestamp)</span>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: registry verification is simulated by the Government / Registry Verifier role. In production this queue would connect to the relevant Sub-Registrar / local-body registry APIs with digitally signed attestations. A Gov-Verified badge confirms the registry stamp attached to the document hash; it is not a legal title opinion.
      </p>

      {/* Inspect modal */}
      <Modal
        open={Boolean(inspectedLive)}
        onClose={() => setInspect(null)}
        title={inspectedLive ? inspectedLive.doc.name : 'Inspect record'}
        subtitle={
          inspectedLive
            ? `${inspectedLive.doc.category} · ${inspectedLive.doc.period} · ${inspectedLive.client.name}`
            : undefined
        }
        icon={<FileText className="h-5 w-5" aria-hidden="true" />}
        size="lg"
        footer={
          inspectedLive ? (
            <>
              <Button variant="secondary" onClick={() => setInspect(null)}>
                Close
              </Button>
              <Button
                variant="emerald"
                disabled={Boolean(inspectedLive.doc.govVerified) || stampingId === inspectedLive.doc.id}
                onClick={() => void handleStamp(inspectedLive.client.id, inspectedLive.doc.id)}
              >
                {stampingId === inspectedLive.doc.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                )}
                {inspectedLive.doc.govVerified ? 'Registry stamped' : 'Stamp Registry Verification'}
              </Button>
            </>
          ) : undefined
        }
      >
        {inspectedLive && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="emerald">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                SHA-256 verified upload
              </Badge>
              {inspectedLive.doc.govVerified ? (
                <Badge tone="emerald">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Gov-Verified
                </Badge>
              ) : (
                <Badge tone="amber" dot>
                  Pending registry verification
                </Badge>
              )}
            </div>

            <div className="grid gap-x-6 sm:grid-cols-2">
              {[
                ['SME / borrower', inspectedLive.client.legalName],
                ['GSTIN', inspectedLive.client.gstin],
                ['Record category', inspectedLive.doc.category],
                ['Period', inspectedLive.doc.period],
                ['Issuer / authority', inspectedLive.doc.issuer],
                ['Uploaded at', formatDateTime(inspectedLive.doc.uploadedAt)],
                ['File size', formatFileSize(inspectedLive.doc.size)],
                ['Registry reference', inspectedLive.doc.govRegistryRef ?? 'Not stamped yet'],
              ].map(([label, value]) => (
                <div key={label} className="border-b border-slate-100 py-2.5">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                  <p className="mt-0.5 break-words text-[12px] font-bold text-navy-950">{value}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-navy-700">Uploaded file SHA-256 fingerprint</p>
                  <p className="mt-2 break-all font-mono text-[11.5px] leading-relaxed text-navy-950">{inspectedLive.doc.sha256}</p>
                </div>
                <CopyButton text={inspectedLive.doc.sha256} compact className="shrink-0" />
              </div>
              <p className="mt-2 border-t border-navy-100 pt-2 text-[10.5px] leading-relaxed text-slate-500">
                Computed in the SME&apos;s browser over the uploaded file bytes. Recompute over the original file to verify integrity.
              </p>
            </div>

            {inspectedLive.doc.govVerified && inspectedLive.doc.govStampHash && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-800">
                      Registry verification stamp · {inspectedLive.doc.govRegistryRef}
                    </p>
                    <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-emerald-950">{inspectedLive.doc.govStampHash}</p>
                    <p className="mt-1.5 text-[10.5px] font-medium text-emerald-900/70">
                      {inspectedLive.doc.govVerifiedBy} · {inspectedLive.doc.govVerifiedAt ? formatDateTime(inspectedLive.doc.govVerifiedAt) : ''}
                    </p>
                  </div>
                  <CopyButton text={inspectedLive.doc.govStampHash} compact className="shrink-0" />
                </div>
              </div>
            )}

            {inspectedLive.doc.preview && (
              <details className="group rounded-2xl border border-slate-200 bg-slate-50/60">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12px] font-bold text-navy-950">
                  <span>Record payload preview (used for fingerprint)</span>
                  <span className="text-[10.5px] font-semibold text-slate-400 group-open:hidden">Show</span>
                  <span className="hidden text-[10.5px] font-semibold text-slate-400 group-open:inline">Hide</span>
                </summary>
                <pre className="max-h-56 overflow-auto border-t border-slate-200 px-4 py-3 font-mono text-[10px] leading-relaxed text-slate-600">
                  {inspectedLive.doc.preview}
                </pre>
              </details>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
