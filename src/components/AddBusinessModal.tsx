import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Landmark,
  Loader2,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateGstin, verifyIfsc, verifyPin, type IfscResult, type PinResult } from '../lib/indiaVerify';
import { Button, Modal, cn } from './ui';

const ENTITY_TYPES = ['Proprietorship', 'Partnership', 'Pvt Ltd', 'LLP'] as const;

export function AddBusinessModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createBusiness } = useApp();
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [entityType, setEntityType] = useState<string>('Proprietorship');
  const [pincode, setPincode] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [pinResult, setPinResult] = useState<PinResult | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [ifscResult, setIfscResult] = useState<IfscResult | null>(null);
  const [ifscBusy, setIfscBusy] = useState(false);
  const [ifscError, setIfscError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastPinLookup = useRef('');
  const lastIfscLookup = useRef('');

  useEffect(() => {
    if (!open) return;
    setName('');
    setGstin('');
    setEntityType('Proprietorship');
    setPincode('');
    setAddressLine('');
    setIfsc('');
    setPinResult(null);
    setPinError(null);
    setPinBusy(false);
    setIfscResult(null);
    setIfscError(null);
    setIfscBusy(false);
    setSubmitting(false);
    setSubmitError(null);
    lastPinLookup.current = '';
    lastIfscLookup.current = '';
  }, [open]);

  const normalizedGstin = gstin.trim().toUpperCase().replace(/\s+/g, '');
  const gstinCheck = useMemo(() => validateGstin(normalizedGstin), [normalizedGstin]);
  const showGstinFeedback = normalizedGstin.length >= 2;

  const runPinLookup = async (value: string) => {
    const clean = value.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPinError('Enter a valid 6-digit Indian PIN code (e.g. 411001 or 110001).');
      setPinResult(null);
      return;
    }
    if (lastPinLookup.current === clean && pinResult?.pin === clean) return;
    lastPinLookup.current = clean;
    setPinBusy(true);
    setPinError(null);
    try {
      const result = await verifyPin(clean);
      if (lastPinLookup.current !== clean) return;
      if (result.state === '—') {
        setPinResult(result);
        setPinError(result.note ?? 'PIN code not found. Check the 6-digit PIN and try again.');
      } else {
        setPinResult(result);
      }
    } catch (error) {
      if (lastPinLookup.current !== clean) return;
      setPinResult(null);
      setPinError(error instanceof Error ? error.message : 'PIN lookup failed.');
    } finally {
      if (lastPinLookup.current === clean) setPinBusy(false);
    }
  };

  const runIfscLookup = async (value: string) => {
    const clean = value.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
      setIfscError('Enter a valid 11-character IFSC (e.g. HDFC0000240 or SBIN0000300).');
      setIfscResult(null);
      return;
    }
    if (lastIfscLookup.current === clean && ifscResult?.ifsc === clean) return;
    lastIfscLookup.current = clean;
    setIfscBusy(true);
    setIfscError(null);
    try {
      const result = await verifyIfsc(clean);
      if (lastIfscLookup.current !== clean) return;
      setIfscResult(result);
      if (!result.bank || result.bank.startsWith('Bank code')) {
        setIfscError('IFSC could not be verified. Check the 11-character code and try again.');
      }
    } catch (error) {
      if (lastIfscLookup.current !== clean) return;
      setIfscResult(null);
      setIfscError(error instanceof Error ? error.message : 'IFSC lookup failed.');
    } finally {
      if (lastIfscLookup.current === clean) setIfscBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const clean = pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPinResult(null);
      setPinError(null);
      lastPinLookup.current = '';
      return;
    }
    if (lastPinLookup.current === clean) return;
    const timer = window.setTimeout(() => {
      void runPinLookup(clean);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pincode, open]);

  useEffect(() => {
    if (!open) return;
    const clean = ifsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
      setIfscResult(null);
      setIfscError(null);
      lastIfscLookup.current = '';
      return;
    }
    if (lastIfscLookup.current === clean) return;
    const timer = window.setTimeout(() => {
      void runIfscLookup(clean);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ifsc, open]);

  const pinState = pinResult && pinResult.state !== '—' ? pinResult.state : '';
  const gstinState = gstinCheck.valid ? gstinCheck.stateName : '';
  const stateMismatch = Boolean(pinState && gstinState && pinState.toLowerCase() !== gstinState.toLowerCase());
  const pinOk = Boolean(pinResult && pinResult.state !== '—' && !pinBusy);
  const ifscOk = Boolean(ifscResult && ifscResult.bank && !ifscResult.bank.startsWith('Bank code') && !ifscBusy);
  const canSubmit =
    name.trim().length >= 2 &&
    gstinCheck.valid &&
    Boolean(entityType) &&
    pinOk &&
    ifscOk &&
    !submitting;

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!canSubmit || !pinResult || !ifscResult) return;
    setSubmitting(true);
    try {
      await createBusiness({
        name: name.trim(),
        gstin: gstinCheck.normalized,
        pan: gstinCheck.pan,
        entityType,
        pincode: pincode.trim(),
        city:
          pinResult.district && pinResult.district !== '—'
            ? pinResult.district
            : pinResult.postOffice !== '—'
              ? pinResult.postOffice
              : pinResult.state,
        state: gstinState || pinResult.state,
        addressLine: addressLine.trim(),
        ifsc: ifscResult.ifsc,
        bankName: ifscResult.bank,
        branch: ifscResult.branch,
      });
      onClose();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not create the business locker.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Add New Business — Real Credit Locker"
      subtitle="Create a blank locker for your own business. GSTIN, PIN code and IFSC are validated live; you can upload your real documents, ITR .json, collateral and stock next."
      icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      hideClose={submitting}
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={() => void handleSubmit()} disabled={!canSubmit}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Building2 className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? 'Creating locker…' : 'Create Business Locker'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-2xl border border-navy-100 bg-navy-50/60 px-4 py-3 text-[11.5px] leading-relaxed text-navy-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-navy-700" aria-hidden="true" />
          <span>
            A blank locker starts with zero financials and no documents. Your business appears alongside the two seeded demo profiles, and can be backed up or restored from Settings. Original uploaded files stay in this browser until included in a vault backup.
          </span>
        </div>

        {submitError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
            {submitError}
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              Business / legal name <span className="text-red-500">*</span>
            </span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Sunrise Components Pvt Ltd"
              className="field h-10 py-2 text-[12.5px] font-semibold"
              autoFocus
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              GSTIN <span className="text-red-500">*</span>
            </span>
            <input
              type="text"
              value={gstin}
              onChange={(event) => setGstin(event.target.value.toUpperCase())}
              placeholder="27AAAPA1234F1ZJ"
              maxLength={15}
              spellCheck={false}
              className={cn(
                'field h-10 py-2 font-mono text-[12.5px] font-bold uppercase tracking-wide',
                normalizedGstin.length === 15 && (gstinCheck.valid ? 'border-emerald-400' : 'border-red-300'),
              )}
            />
            <span className="mt-1 block text-[10.5px] font-medium text-slate-500">
              15 characters · official Mod-36 checksum + embedded PAN validation.
            </span>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
              Entity type <span className="text-red-500">*</span>
            </span>
            <select
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
              className="field h-10 py-2 text-[12.5px] font-bold"
              style={{ height: 40 }}
            >
              {ENTITY_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10.5px] font-medium text-slate-500">
              ROC / MCA checklist items apply automatically to Pvt Ltd and LLP.
            </span>
          </label>

          {showGstinFeedback && (
            <div
              className={cn(
                'rounded-2xl border px-3.5 py-3 text-[11.5px] leading-relaxed sm:col-span-2',
                gstinCheck.valid
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-amber-200 bg-amber-50/70 text-amber-950',
              )}
            >
              {gstinCheck.valid ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800">
                    <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    GSTIN valid
                  </span>
                  <span>
                    PAN extracted: <strong className="font-mono font-extrabold">{gstinCheck.pan}</strong>
                  </span>
                  <span>
                    State: <strong className="font-bold">{gstinCheck.stateName}</strong> ({gstinCheck.stateCode})
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-extrabold">GSTIN validation</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                      {(gstinCheck.reasons.length > 0
                        ? gstinCheck.reasons
                        : ['Keep typing the 15-character GSTIN.']
                      )
                        .slice(0, 3)
                        .map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                    </ul>
                    {normalizedGstin.length === 15 && gstinCheck.panValid && (
                      <p className="mt-1">
                        PAN extracted: <strong className="font-mono font-extrabold">{gstinCheck.pan}</strong>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                PIN code <span className="text-red-500">*</span>
              </span>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={pincode}
                  onChange={(event) => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="411001"
                  maxLength={6}
                  className={cn(
                    'field h-10 py-2 pr-10 font-mono text-[12.5px] font-bold tracking-wide',
                    pinOk ? 'border-emerald-400' : pinError ? 'border-amber-300' : '',
                  )}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {pinBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
                  ) : pinOk ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <MapPin className="h-4 w-4 text-slate-300" aria-hidden="true" />
                  )}
                </span>
              </div>
            </label>
            <div className="mt-1.5 text-[10.5px] leading-relaxed">
              {pinBusy && <p className="text-slate-500">Looking up PIN code via India Post…</p>}
              {!pinBusy && pinResult && pinResult.state !== '—' && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                  <strong className="font-bold">{pinResult.postOffice}</strong> · {pinResult.district}, {pinResult.state}
                  <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">
                    {pinResult.source === 'live' ? 'Live India Post lookup' : 'Offline cache fallback'}
                    {pinResult.branchType ? ` · ${pinResult.branchType}` : ''}
                  </span>
                </p>
              )}
              {!pinBusy && pinError && (
                <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">{pinError}</p>
              )}
              {!pinBusy && !pinResult && !pinError && (
                <p className="text-slate-500">6-digit PIN · live India Post lookup fills city and state.</p>
              )}
            </div>
          </div>

          <div>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-bold text-slate-700">
                Bank IFSC <span className="text-red-500">*</span>
              </span>
              <div className="relative">
                <input
                  type="text"
                  value={ifsc}
                  onChange={(event) => setIfsc(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
                  placeholder="HDFC0000240"
                  maxLength={11}
                  spellCheck={false}
                  className={cn(
                    'field h-10 py-2 pr-10 font-mono text-[12.5px] font-bold uppercase tracking-wide',
                    ifscOk ? 'border-emerald-400' : ifscError ? 'border-amber-300' : '',
                  )}
                  style={{ height: 40 }}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {ifscBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
                  ) : ifscOk ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Landmark className="h-4 w-4 text-slate-300" aria-hidden="true" />
                  )}
                </span>
              </div>
            </label>
            <div className="mt-1.5 text-[10.5px] leading-relaxed">
              {ifscBusy && <p className="text-slate-500">Looking up IFSC via Razorpay IFSC directory…</p>}
              {!ifscBusy && ifscResult && !ifscError && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
                  <strong className="font-bold">{ifscResult.bank}</strong>
                  <span className="block">{ifscResult.branch}{ifscResult.city !== '—' ? ` · ${ifscResult.city}` : ''}</span>
                  <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">
                    {ifscResult.source === 'live' ? 'Live Razorpay IFSC lookup' : 'Offline cache fallback'}
                  </span>
                </p>
              )}
              {!ifscBusy && ifscError && (
                <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-amber-900">{ifscError}</p>
              )}
              {!ifscBusy && !ifscResult && !ifscError && (
                <p className="text-slate-500">11-character IFSC · live Razorpay lookup fills bank and branch.</p>
              )}
            </div>
          </div>

          {stateMismatch && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950 sm:col-span-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                PIN code state (<strong>{pinResult?.state}</strong>) differs from GSTIN state (<strong>{gstinState}</strong>). The GSTIN state will be used as the registered state; confirm this is your place of business.
              </span>
            </div>
          )}

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Registered address / premises (optional)</span>
            <input
              type="text"
              value={addressLine}
              onChange={(event) => setAddressLine(event.target.value)}
              placeholder="Plot / building, street, area — auto-filled from bank branch if left blank"
              className="field h-10 py-2 text-[12.5px] font-semibold"
            />
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-[11px] leading-relaxed text-slate-600">
          <strong className="font-bold text-navy-950">What gets created:</strong> a clean locker with your GSTIN + extracted PAN, linked bank account from IFSC, BSUS insurance requirement placeholder, statutory checklist and audit trail. Upload GSTR-1/3B, ITR JSON, Balance Sheet, collateral and stock from the left navigation to build your credit file.
        </div>
      </div>
    </Modal>
  );
}
