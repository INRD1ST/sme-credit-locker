import {
  AVAILABLE_AA_ACCOUNTS,
  CA_EMAIL,
  CA_MEMBERSHIP_NO,
  CA_PHONE,
  STATE_VERSION,
} from '../data/catalog';
import {
  DEFAULT_PUBLISHED_INSURANCE_PLANS,
  getInsurancePlan,
} from '../data/insurance';
import { buildHypothecationClauseText, buildPolicyFromPlan } from '../lib/insurance';
import { buildBankCertificate, buildDefaultStatutoryChecklist, generateSimulatedUdin } from '../lib/ca';
import { createDefaultCashBridgeState } from '../lib/cashBridge';
import type {
  AppState,
  AssetLiabilityItem,
  AuditAction,
  AuditActor,
  AuditEvent,
  BankAccount,
  CaBankCertificate,
  CaBankCertificateType,
  CaCertification,
  CashBridgeFile,
  CashBridgeState,
  CashComplianceEntry,
  CersaiState,
  ClarificationRequest,
  ConsentExpiryOption,
  ConsentGrant,
  ConsentScopeId,
  ContactActivity,
  DocCategory,
  DocHealth,
  Filing,
  Financials,
  InsurancePolicy,
  InsuranceRequirement,
  InsuranceState,
  ItrJsonSummary,
  MissingInvoice,
  Profile,
  ProfileId,
  StatutoryChecklistItem,
  StockStatement,
  VaultDocument,
} from '../types';
import { randomHex, sha256Hex, stableStringify } from './crypto';
import { estimateAnnualTax } from './finance';
import {
  expiryFromOption,
  getAssessmentYearLabel,
  getFinancialYearLabel,
  getFinancialYearLabelForDate,
  getMonthYearLabel,
  getNextItrDueDate,
  getPeriodLabels,
  round2,
} from './format';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function daysAgo(now: Date, days: number, hours = 0): Date {
  return new Date(now.getTime() - days * DAY_MS - hours * HOUR_MS);
}

function endOfDay(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, day, 23, 59, 59, 999);
}

function gstinCheckDigit(first14: string): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = chars.indexOf(first14[i]);
    const factor = i % 2 === 0 ? 1 : 2;
    const product = value * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  return chars[(36 - (sum % 36)) % 36];
}

function buildGstin(first14: string): string {
  return `${first14}${gstinCheckDigit(first14)}`;
}

function digits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/* ------------------------------------------------------------------ */
/* Demo financials                                                     */
/* ------------------------------------------------------------------ */

const apexFinancials: Financials = {
  monthlyBankCredits: [54, 57, 60, 58, 62, 59, 61, 63, 60, 58, 62, 62],
  monthlyGstr3b: [53.5, 56, 59, 57.5, 61, 58, 60.5, 62, 59.5, 57, 61, 61],
  monthlyGstr1: [54, 56.5, 59.5, 58, 61.5, 58.5, 61, 62.5, 60, 57.5, 61.5, 61.5],
  monthlyBsRevenue: [52, 55, 58, 56, 60, 57, 59, 61, 58, 56, 60, 60],
  mab: 8.6,
  operatingExpenses: 520,
  existingMonthlyEmi: 1.45,
  proposedMonthlyEmi: 1.8,
  currentAssets: 210,
  currentLiabilities: 118,
  totalDebt: 95,
  netWorth: 148,
  debtorDays: 42,
  creditorDays: 38,
  chequeBounces: 0,
  emiDelays: 0,
  gstRatePct: 18,
  itcRatioPct: 64,
};

const metroFinancials: Financials = {
  monthlyBankCredits: [82, 86, 90, 88, 92, 89, 94, 96, 90, 88, 92, 93],
  monthlyGstr3b: [76, 78, 82, 79, 84, 80, 83, 86, 80, 78, 76, 73],
  monthlyGstr1: [78, 80, 84, 81, 86, 83, 86, 89, 82, 81, 80, 75],
  monthlyBsRevenue: [76, 78, 82, 79, 84, 80, 83, 86, 80, 78, 77, 77],
  mab: 5.4,
  operatingExpenses: 820,
  existingMonthlyEmi: 4.4,
  proposedMonthlyEmi: 3.37,
  currentAssets: 195,
  currentLiabilities: 185,
  totalDebt: 190,
  netWorth: 120,
  debtorDays: 86,
  creditorDays: 48,
  chequeBounces: 2,
  emiDelays: 1,
  gstRatePct: 18,
  itcRatioPct: 58,
};

/* ------------------------------------------------------------------ */
/* Documents                                                           */
/* ------------------------------------------------------------------ */

interface FetchedDocInput {
  profileId: ProfileId;
  borrowerName: string;
  gstin: string;
  pan: string;
  udyam: string;
  category: DocCategory;
  period: string;
  source: 'gstn' | 'entitylocker';
  uploadedAt: string;
  size: number;
  health: DocHealth;
  note?: string;
  payload: Record<string, unknown>;
}

async function createFetchedDoc(input: FetchedDocInput): Promise<VaultDocument> {
  const connector = input.source === 'gstn' ? 'GSTN' : 'EntityLocker';
  const content = {
    sandbox: true,
    connector: `${connector} (Mock API)`,
    document: input.category,
    period: input.period,
    borrower: {
      id: input.profileId,
      name: input.borrowerName,
      gstin: input.gstin,
      pan: input.pan,
      udyam: input.udyam,
    },
    fetchedAt: input.uploadedAt,
    payload: input.payload,
  };
  const preview = JSON.stringify(content, null, 2);
  const sha256 = await sha256Hex(preview);
  const slug = input.category.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const periodSlug = input.period.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    id: `doc_${input.profileId}_${slug}_${randomHex(4)}`,
    name: `${slug}_${periodSlug}_${input.profileId === 'apex' ? 'Apex-Precision' : 'Metro-Logistics'}.pdf`,
    category: input.category,
    period: input.period,
    issuer: connector,
    mimeType: 'application/pdf',
    size: input.size,
    sha256,
    uploadedAt: input.uploadedAt,
    source: input.source,
    health: input.health,
    verified: true,
    preview,
    note:
      input.note ??
      `Sandbox fetch via ${connector} mock connector. SHA-256 fingerprint computed in-browser over the generated document payload.`,
  };
}

/* ------------------------------------------------------------------ */
/* Offline collateral, ITR JSON, stock & A&L seeds                    */
/* ------------------------------------------------------------------ */

interface OfflineDocInput {
  profileId: ProfileId;
  borrowerName: string;
  gstin: string;
  pan: string;
  category: DocCategory;
  name: string;
  period: string;
  issuer: string;
  uploadedAt: string;
  size: number;
  payload: Record<string, unknown>;
  govVerified?: boolean;
  govVerifiedAt?: string;
  govVerifiedBy?: string;
  govRegistryRef?: string;
  note?: string;
}

async function createOfflineDoc(input: OfflineDocInput): Promise<VaultDocument> {
  const content = {
    demo: true,
    recordType: 'offline_physical_record',
    document: input.category,
    period: input.period,
    borrower: {
      id: input.profileId,
      name: input.borrowerName,
      gstin: input.gstin,
      pan: input.pan,
    },
    registeredAt: input.uploadedAt,
    payload: input.payload,
  };
  const preview = JSON.stringify(content, null, 2);
  const sha256 = await sha256Hex(preview);
  let govStampHash: string | undefined;
  if (input.govVerified) {
    govStampHash = await sha256Hex(
      stableStringify({
        documentSha256: sha256,
        registryRef: input.govRegistryRef,
        verifiedAt: input.govVerifiedAt,
        verifiedBy: input.govVerifiedBy,
        profileId: input.profileId,
      }),
    );
  }
  return {
    id: `doc_${input.profileId}_offline_${randomHex(4)}`,
    name: input.name,
    category: input.category,
    period: input.period,
    issuer: input.issuer,
    mimeType: 'application/pdf',
    size: input.size,
    sha256,
    uploadedAt: input.uploadedAt,
    source: 'demo',
    health: 'healthy',
    verified: true,
    preview,
    note:
      input.note ??
      'Demo physical / offline record. SHA-256 fingerprint computed in-browser over the generated record payload; registry verification status is simulated.',
    govVerified: Boolean(input.govVerified),
    govVerifiedAt: input.govVerifiedAt,
    govVerifiedBy: input.govVerifiedBy,
    govRegistryRef: input.govRegistryRef,
    govStampHash,
  };
}

interface ItrSeedInput {
  profileId: ProfileId;
  fileName: string;
  assessmentYear: string;
  pan: string;
  taxpayerName: string;
  form: string;
  grossTurnoverLakhs: number;
  netProfitLakhs: number;
  taxPaidLakhs: number;
  uploadedAt: string;
  filedDate: string;
}

async function createItrJsonSeed(input: ItrSeedInput): Promise<{ doc: VaultDocument; summary: ItrJsonSummary }> {
  const contentObject = {
    schema: 'sme-credit-locker.itr-sample.v1',
    form: input.form,
    assessmentYear: input.assessmentYear,
    pan: input.pan,
    taxpayerName: input.taxpayerName,
    filedDate: input.filedDate,
    unit: 'INR',
    grossTurnover: Math.round(input.grossTurnoverLakhs * 100000),
    netProfit: Math.round(input.netProfitLakhs * 100000),
    taxPaid: Math.round(input.taxPaidLakhs * 100000),
    notes: 'Demo ITR JSON seeded for SME Credit Locker. Monetary values are in Indian Rupees (INR).',
  };
  const content = `${JSON.stringify(contentObject, null, 2)}\n`;
  const sha256 = await sha256Hex(content);
  const docId = `doc_${input.profileId}_itrjson_${randomHex(4)}`;
  const doc: VaultDocument = {
    id: docId,
    name: input.fileName,
    category: 'ITR JSON',
    period: `AY ${input.assessmentYear}`,
    issuer: 'Income Tax Department (parsed)',
    mimeType: 'application/json',
    size: new TextEncoder().encode(content).length,
    sha256,
    uploadedAt: input.uploadedAt,
    source: 'demo',
    health: 'healthy',
    verified: true,
    preview: content,
    note: 'Parsed ITR .json — gross turnover, net profit, tax paid, assessment year and PAN extracted automatically.',
  } as VaultDocument;
  return {
    doc,
    summary: {
      fileName: input.fileName,
      assessmentYear: input.assessmentYear,
      pan: input.pan,
      taxpayerName: input.taxpayerName,
      form: input.form,
      filedDate: input.filedDate,
      grossTurnover: input.grossTurnoverLakhs,
      netProfit: input.netProfitLakhs,
      taxPaid: input.taxPaidLakhs,
      unit: 'INR',
      uploadedAt: input.uploadedAt,
      sha256,
      docId,
    },
  };
}

function seedApexAssetLiability(): AssetLiabilityItem[] {
  return [
    { id: 'al_apex_1', type: 'asset', name: 'Inventory (raw material, WIP & finished goods)', value: 68 },
    { id: 'al_apex_2', type: 'asset', name: 'Trade receivables', value: 82 },
    { id: 'al_apex_3', type: 'asset', name: 'Cash & bank balances', value: 24 },
    { id: 'al_apex_4', type: 'asset', name: 'Other current assets (loans & advances)', value: 36 },
    { id: 'al_apex_5', type: 'asset', name: 'Plant & machinery', value: 68 },
    { id: 'al_apex_6', type: 'asset', name: 'Land & building', value: 51 },
    { id: 'al_apex_7', type: 'liability', name: 'Sundry creditors', value: 72 },
    { id: 'al_apex_8', type: 'liability', name: 'Other current liabilities & provisions', value: 14 },
    { id: 'al_apex_9', type: 'liability', name: 'Short-term borrowings (CC/OD)', value: 32 },
    { id: 'al_apex_10', type: 'liability', name: 'Term loan', value: 63 },
  ];
}

function seedMetroAssetLiability(): AssetLiabilityItem[] {
  return [
    { id: 'al_metro_1', type: 'asset', name: 'Inventory (packaging, consumables & traded goods)', value: 54 },
    { id: 'al_metro_2', type: 'asset', name: 'Trade receivables', value: 96 },
    { id: 'al_metro_3', type: 'asset', name: 'Cash & bank balances', value: 17 },
    { id: 'al_metro_4', type: 'asset', name: 'Other current assets (loans & advances)', value: 28 },
    { id: 'al_metro_5', type: 'asset', name: 'Plant & machinery (cold-chain equipment)', value: 152 },
    { id: 'al_metro_6', type: 'asset', name: 'Land & building (warehouse)', value: 88 },
    { id: 'al_metro_7', type: 'liability', name: 'Sundry creditors', value: 88 },
    { id: 'al_metro_8', type: 'liability', name: 'Other current liabilities & provisions', value: 37 },
    { id: 'al_metro_9', type: 'liability', name: 'Short-term borrowings (CC/OD)', value: 60 },
    { id: 'al_metro_10', type: 'liability', name: 'Term loan', value: 130 },
  ];
}

function seedApexStockStatement(now: Date): StockStatement {
  const stamp = daysAgo(now, 18).toISOString();
  return {
    items: [
      { id: 'stk_apex_1', category: 'Raw Material', name: 'EN8 Bright Steel Bars', quantity: 12000, unitCost: 82, marketValue: 88 },
      { id: 'stk_apex_2', category: 'Raw Material', name: 'Alloy Steel Flanges', quantity: 5000, unitCost: 210, marketValue: 228 },
      { id: 'stk_apex_3', category: 'Work-in-Progress', name: 'CNC Machined Housings', quantity: 300, unitCost: 4200, marketValue: 4650 },
      { id: 'stk_apex_4', category: 'Finished Goods', name: 'Precision Valve Bodies', quantity: 300, unitCost: 6800, marketValue: 7400 },
      { id: 'stk_apex_5', category: 'Finished Goods', name: 'Hydraulic Manifolds', quantity: 180, unitCost: 5200, marketValue: 5600 },
    ],
    unpaidCreditors: 18.5,
    bankMarginPct: 25,
    eligibleReceivables: 68.5,
    receivableMarginPct: 40,
    statementDate: stamp,
    lastStructuredBy: 'manual',
    lastStructuredAt: stamp,
  };
}

function seedMetroStockStatement(now: Date): StockStatement {
  const stamp = daysAgo(now, 72).toISOString();
  return {
    items: [
      { id: 'stk_metro_1', category: 'Raw Material', name: 'Cold-chain insulation rolls', quantity: 450, unitCost: 3200, marketValue: 3500 },
      { id: 'stk_metro_2', category: 'Raw Material', name: 'Packaging cartons & liners', quantity: 18000, unitCost: 85, marketValue: 92 },
      { id: 'stk_metro_3', category: 'Work-in-Progress', name: 'Temperature-logger kits (assembly)', quantity: 400, unitCost: 1450, marketValue: 1600 },
      { id: 'stk_metro_4', category: 'Finished Goods', name: 'Pharma-grade cold packs', quantity: 3200, unitCost: 420, marketValue: 455 },
      { id: 'stk_metro_5', category: 'Finished Goods', name: 'Reusable gel bricks', quantity: 1800, unitCost: 260, marketValue: 285 },
    ],
    unpaidCreditors: 22,
    bankMarginPct: 25,
    eligibleReceivables: 128,
    receivableMarginPct: 40,
    statementDate: stamp,
    lastStructuredBy: 'manual',
    lastStructuredAt: stamp,
  };
}

async function seedCaCertification(
  profileId: ProfileId,
  pan: string,
  financials: Financials,
  coreDocs: VaultDocument[],
  certifiedAt: Date,
  financialYear: string,
): Promise<CaCertification> {
  const udin = generateSimulatedUdin(CA_MEMBERSHIP_NO, certifiedAt);
  const statementHash = await sha256Hex(
    stableStringify({
      profileId,
      pan,
      financials,
      documentHashes: coreDocs.map((doc) => doc.sha256),
      financialYear,
    }),
  );
  const stampHash = await sha256Hex(
    stableStringify({
      udin,
      pan,
      caName: 'CA Rohan Deshmukh',
      caFirm: 'Deshmukh & Associates',
      membershipNo: CA_MEMBERSHIP_NO,
      statementHash,
      financialYear,
      certifiedAt: certifiedAt.toISOString(),
    }),
  );
  return {
    udin,
    stampHash,
    statementHash,
    certifiedAt: certifiedAt.toISOString(),
    certifiedBy: 'CA Rohan Deshmukh',
    caName: 'CA Rohan Deshmukh',
    caFirm: 'Deshmukh & Associates',
    membershipNo: CA_MEMBERSHIP_NO,
    financialYear,
  };
}

/* ------------------------------------------------------------------ */
/* Insurance, marketplace & Contact Desk seeds                         */
/* ------------------------------------------------------------------ */

async function seedApexInsurance(
  now: Date,
  legalName: string,
  gstin: string,
  pan: string,
): Promise<{ insurance: InsuranceState; doc: VaultDocument }> {
  const requirement: InsuranceRequirement = {
    coverType: 'BSUS',
    hypothecationBankName: 'HDFC Bank',
    addons: ['Burglary', 'Machinery Breakdown'],
    loanFacility: 'Working Capital CC/OD — HDFC Bank Business Growth',
    updatedAt: daysAgo(now, 14).toISOString(),
    updatedBy: 'HDFC Bank · Priya Nair (HDFC-BRE-2041)',
  };
  const plan = getInsurancePlan('hdfc-ergo-bank-bsus');
  if (!plan) throw new Error('Seed insurance plan missing');
  const built = buildPolicyFromPlan({
    plan,
    sumInsuredLakhs: 200,
    requirement,
    borrowerName: legalName,
    now: daysAgo(now, 95),
    policyNumber: 'HDFC-ERGO/BSUS/2026/0041821',
  });
  const docId = `doc_apex_insurance_${randomHex(4)}`;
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
      borrower: { id: 'apex', name: legalName, gstin, pan },
      policy,
    },
    null,
    2,
  );
  const docSha = await sha256Hex(preview);
  const doc: VaultDocument = {
    id: docId,
    name: 'HDFC-ERGO_BSUS_Policy_HDFC-ERGO-BSUS-2026-0041821.pdf',
    category: 'Insurance Policy',
    period: `BSUS · ${policy.policyNumber}`,
    issuer: policy.insurerName,
    mimeType: 'application/pdf',
    size: 196_608,
    sha256: docSha,
    uploadedAt: daysAgo(now, 95).toISOString(),
    source: 'demo',
    health: 'healthy',
    verified: true,
    preview,
    note: 'Policy schedule generated via the sme.bom.ae insurer marketplace (sandbox). Policy SHA-256 covers the schedule with verificationHash set to empty.',
  };
  return { insurance: { requirement, policy }, doc };
}

async function seedMetroInsurance(
  now: Date,
  legalName: string,
  gstin: string,
  pan: string,
): Promise<{ insurance: InsuranceState; doc: VaultDocument }> {
  const requirement: InsuranceRequirement = {
    coverType: 'BSUS',
    hypothecationBankName: 'Bajaj Finance',
    addons: ['Burglary', 'Machinery Breakdown'],
    loanFacility: 'SME Flexi Loan — Bajaj Finance',
    updatedAt: daysAgo(now, 20).toISOString(),
    updatedBy: 'Bajaj Finance · Rahul Sethi (BAJAJ-BRE-0916)',
  };
  const start = daysAgo(now, 344);
  const renewal = new Date(now);
  renewal.setDate(renewal.getDate() + 21);
  const docId = `doc_metro_insurance_${randomHex(4)}`;
  const fileName = 'ICICI-Lombard_BSUS_Policy_2025-26.pdf';
  const base: InsurancePolicy = {
    id: 'pol_metro_existing_bsus',
    source: 'upload',
    planName: 'ICICI Lombard Udyam Suraksha (existing policy)',
    insurerName: 'ICICI Lombard',
    insurerShort: 'ICICIL',
    insurerCategory: 'private',
    coverType: 'BSUS',
    policyNumber: 'ICICI-LOM/BSUS/2025/778120',
    sumInsuredLakhs: 40,
    annualPremiumRupees: 11200,
    addons: ['Burglary'],
    startDate: start.toISOString(),
    renewalDate: renewal.toISOString(),
    activatedAt: start.toISOString(),
    verificationHash: '',
    file: { name: fileName, size: 284_672, mimeType: 'application/pdf', sha256: '', hasBlob: false },
    hypothecation: {
      included: true,
      bankName: 'Bajaj Finance',
      lossPayee: 'Bajaj Finance',
      text: buildHypothecationClauseText({
        bankName: 'Bajaj Finance',
        borrowerName: legalName,
        coverType: 'BSUS',
        policyNumber: 'ICICI-LOM/BSUS/2025/778120',
        addons: ['Burglary'],
      }),
    },
    docId,
  };
  const verificationHash = await sha256Hex(stableStringify(base));
  const policy: InsurancePolicy = {
    ...base,
    verificationHash,
    file: { ...base.file!, sha256: verificationHash },
  };
  const preview = JSON.stringify(
    {
      sandbox: true,
      recordType: 'uploaded_insurance_policy',
      borrower: { id: 'metro', name: legalName, gstin, pan },
      policy,
    },
    null,
    2,
  );
  const docSha = await sha256Hex(preview);
  const doc: VaultDocument = {
    id: docId,
    name: fileName,
    category: 'Insurance Policy',
    period: `BSUS · ${policy.policyNumber}`,
    issuer: policy.insurerName,
    mimeType: 'application/pdf',
    size: 284_672,
    sha256: docSha,
    uploadedAt: start.toISOString(),
    source: 'demo',
    health: 'healthy',
    verified: true,
    preview,
    note: 'Uploaded existing policy (demo seed) — SHA-256 fingerprint computed over the policy payload. Sum insured ₹40.00 L is below the live stock value — underinsurance flagged.',
  };
  return { insurance: { requirement, policy }, doc };
}

async function makeSeedContactActivity(args: {
  channel: ContactActivity['channel'];
  recipientName: string;
  recipientEmail: string;
  organization: string;
  subject: string;
  body: string;
  timestamp: Date;
  direction?: 'outgoing' | 'incoming';
  relatedClarificationId?: string;
}): Promise<ContactActivity> {
  const token = await sha256Hex(
    stableStringify({
      channel: args.channel,
      recipientEmail: args.recipientEmail,
      subject: args.subject,
      timestamp: args.timestamp.toISOString(),
      nonce: randomHex(8),
    }),
  );
  const direction = args.direction ?? 'outgoing';
  return {
    id: `msg_${randomHex(6)}`,
    timestamp: args.timestamp.toISOString(),
    channel: args.channel,
    recipientName: args.recipientName,
    recipientEmail: args.recipientEmail,
    organization: args.organization,
    subject: args.subject,
    body: args.body,
    status: direction === 'incoming' ? 'received_sandbox' : 'sent_sandbox',
    direction,
    relatedClarificationId: args.relatedClarificationId,
    token,
  };
}

async function seedClarification(args: {
  source: ClarificationRequest['source'];
  category: ClarificationRequest['category'];
  subject: string;
  detail: string;
  requestedBy: string;
  organization: string;
  timestamp: Date;
  contactActivityId?: string;
}): Promise<ClarificationRequest> {
  const token = await sha256Hex(
    stableStringify({
      source: args.source,
      category: args.category,
      subject: args.subject,
      detail: args.detail,
      timestamp: args.timestamp.toISOString(),
      nonce: randomHex(8),
    }),
  );
  return {
    id: `clr_${randomHex(6)}`,
    source: args.source,
    category: args.category,
    subject: args.subject,
    detail: args.detail,
    requestedBy: args.requestedBy,
    organization: args.organization,
    requestedAt: args.timestamp.toISOString(),
    status: 'open',
    token,
    contactActivityId: args.contactActivityId,
  };
}

async function seedBankCertificates(
  profile: Profile,
  now: Date,
  types: Array<{ type: CaBankCertificateType; daysAgo: number }>,
): Promise<CaBankCertificate[]> {
  const certificates: CaBankCertificate[] = [];
  for (const item of types) {
    certificates.push(
      await buildBankCertificate({
        profile,
        type: item.type,
        certifiedAt: daysAgo(now, item.daysAgo),
      }),
    );
  }
  return certificates;
}

function withStatutoryProgress(
  entityType: string,
  progress: Partial<Record<StatutoryChecklistItem['id'], boolean>>,
  now: Date,
): StatutoryChecklistItem[] {
  const base = buildDefaultStatutoryChecklist(entityType);
  return base.map((item) => {
    const done = Boolean(progress[item.id]);
    return {
      ...item,
      done: item.applicable && done,
      completedAt: item.applicable && done ? daysAgo(now, 11).toISOString() : undefined,
      updatedBy: item.applicable && done ? 'CA Rohan Deshmukh' : undefined,
    };
  });
}

async function seedCashBridgeState(
  now: Date,
  options: {
    buckets: CashBridgeState['buckets'];
    caAttested: boolean;
    caAttestedDaysAgo?: number;
    entries: Array<Omit<CashComplianceEntry, 'id' | 'createdAt'>>;
    file?: { name: string; size: number; mimeType: string; content: string; daysAgo: number };
  },
): Promise<CashBridgeState> {
  const base = createDefaultCashBridgeState();
  let cashBookFile: CashBridgeFile | undefined;
  if (options.file) {
    cashBookFile = {
      name: options.file.name,
      size: options.file.size,
      mimeType: options.file.mimeType,
      sha256: await sha256Hex(options.file.content),
      uploadedAt: daysAgo(now, options.file.daysAgo).toISOString(),
    };
  }
  return {
    ...base,
    buckets: options.buckets,
    lenderHaircutPct: 25,
    caAttested: options.caAttested,
    caAttestedAt:
      options.caAttested && options.caAttestedDaysAgo !== undefined
        ? daysAgo(now, options.caAttestedDaysAgo).toISOString()
        : undefined,
    caAttestedBy: options.caAttested ? 'CA Rohan Deshmukh' : undefined,
    cashBookFile,
    entries: options.entries.map((entry, index) => ({
      ...entry,
      id: `cash_${randomHex(4)}_${index}`,
      createdAt: daysAgo(now, 2 + index).toISOString(),
    })),
    updatedAt: daysAgo(now, 4).toISOString(),
    updatedBy: options.caAttested ? 'CA Rohan Deshmukh' : 'SME Owner',
  };
}

function seedCersai(now: Date, options: { chargeConsent: boolean; updatedBy: string }): CersaiState {
  return {
    steps: {
      collateral_documents_collected: true,
      registry_verification_complete: false,
      charge_holder_consent: options.chargeConsent,
      cersai_filing_acknowledged: false,
    },
    updatedAt: daysAgo(now, 4).toISOString(),
    updatedBy: options.updatedBy,
    note: 'Registry verification pending on remaining physical records; CERSAI filing to be initiated after sanction.',
  };
}

/* ------------------------------------------------------------------ */
/* Consents & audit                                                    */
/* ------------------------------------------------------------------ */

interface SeedConsentInput {
  profileId: ProfileId;
  lenderId: string;
  scopes: ConsentScopeId[];
  purpose: string;
  expiryOption: ConsentExpiryOption;
  readOnly: boolean;
  createdAt: Date;
  expiresAt?: Date;
  status: 'active' | 'revoked';
  revokedAt?: Date;
}

async function seedConsent(input: SeedConsentInput): Promise<ConsentGrant> {
  const expiresAt = input.expiresAt ?? expiryFromOption(input.expiryOption, input.createdAt);
  const token = await sha256Hex(
    stableStringify({
      profileId: input.profileId,
      lenderId: input.lenderId,
      scopes: input.scopes,
      expiryOption: input.expiryOption,
      createdAt: input.createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      nonce: randomHex(16),
    }),
  );
  return {
    id: `cns_${input.profileId}_${input.lenderId}_${randomHex(4)}`,
    lenderId: input.lenderId,
    scopes: input.scopes,
    purpose: input.purpose,
    createdAt: input.createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    expiryOption: input.expiryOption,
    readOnly: input.readOnly,
    status: input.status,
    revokedAt: input.revokedAt?.toISOString(),
    token,
  };
}

function makeAudit(
  actor: AuditActor,
  action: AuditAction,
  detail: string,
  timestamp: Date,
  token: string,
  lenderId?: string,
): AuditEvent {
  return {
    id: `aud_${randomHex(6)}`,
    timestamp: timestamp.toISOString(),
    actor,
    action,
    detail,
    lenderId,
    token,
  };
}

/* ------------------------------------------------------------------ */
/* Filings                                                             */
/* ------------------------------------------------------------------ */

function buildFilings(
  profileId: ProfileId,
  now: Date,
  financials: Financials,
  options: { strongProfile: boolean },
): Filing[] {
  const filings: Filing[] = [];
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevLabel = getMonthYearLabel(prevMonth);
  const fyLabel = getFinancialYearLabel(now);
  const gstRate = financials.gstRatePct / 100;
  const itcRatio = financials.itcRatioPct / 100;
  const lastGstr3b = financials.monthlyGstr3b[financials.monthlyGstr3b.length - 1] ?? 0;
  const netGstForPeriod = round2(lastGstr3b * gstRate * (1 - itcRatio));
  const ebitda = sum(financials.monthlyBsRevenue) - financials.operatingExpenses;
  const annualTax = estimateAnnualTax(ebitda, sum(financials.monthlyBsRevenue));

  const gstr1Due = endOfDay(now.getFullYear(), now.getMonth(), 11);
  const gstr3bDue = endOfDay(now.getFullYear(), now.getMonth(), 20);
  const gstr1Passed = now.getTime() > gstr1Due.getTime();
  const gstr3bPassed = now.getTime() > gstr3bDue.getTime();

  filings.push({
    id: `fil_${profileId}_gstr1_${prevLabel.replace(/\s+/g, '_')}`,
    type: 'GSTR-1',
    periodLabel: prevLabel,
    dueDate: gstr1Due.toISOString(),
    amount: 0,
    status: gstr1Passed ? 'paid' : 'unpaid',
    paidAt: gstr1Passed ? new Date(gstr1Due.getTime() - 2 * DAY_MS).toISOString() : undefined,
    challanNo: gstr1Passed ? `ACK-${fyLabel.slice(3, 7)}-${randomHex(3).toUpperCase()}` : undefined,
    utr: gstr1Passed ? `GSTN${digits(10)}` : undefined,
    paymentMode: gstr1Passed ? 'GSTN Portal' : undefined,
    amountPaid: gstr1Passed ? 0 : undefined,
  });

  const gstr3bPaid = options.strongProfile && gstr3bPassed;
  filings.push({
    id: `fil_${profileId}_gstr3b_${prevLabel.replace(/\s+/g, '_')}`,
    type: 'GSTR-3B',
    periodLabel: prevLabel,
    dueDate: gstr3bDue.toISOString(),
    amount: netGstForPeriod,
    status: gstr3bPaid ? 'paid' : 'unpaid',
    paidAt: gstr3bPaid ? new Date(gstr3bDue.getTime() - 1.2 * DAY_MS).toISOString() : undefined,
    challanNo: gstr3bPaid ? `PMT06-${fyLabel.slice(3, 7)}-${randomHex(4).toUpperCase()}` : undefined,
    utr: gstr3bPaid ? digits(12) : undefined,
    paymentMode: gstr3bPaid ? 'NetBanking' : undefined,
    amountPaid: gstr3bPaid ? netGstForPeriod : undefined,
  });

  // Advance-tax instalments around the current date.
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const installments: Array<{ date: Date; pct: number; quarter: number }> = [];
  for (const year of [fyStart - 1, fyStart, fyStart + 1]) {
    installments.push({ date: endOfDay(year, 5, 15), pct: 15, quarter: 1 });
    installments.push({ date: endOfDay(year, 8, 15), pct: 15, quarter: 2 });
    installments.push({ date: endOfDay(year, 11, 15), pct: 30, quarter: 3 });
    installments.push({ date: endOfDay(year + 1, 2, 15), pct: 40, quarter: 4 });
  }
  installments.sort((a, b) => a.date.getTime() - b.date.getTime());
  const previousInstallment = [...installments].reverse().find((item) => item.date.getTime() <= now.getTime());
  const nextInstallment = installments.find((item) => item.date.getTime() > now.getTime());

  const addAdvanceTax = (
    item: { date: Date; pct: number; quarter: number },
    paid: boolean,
    suffix: string,
  ) => {
    const amount = round2((annualTax * item.pct) / 100);
    const paidAt = new Date(item.date.getTime() - 1 * DAY_MS);
    filings.push({
      id: `fil_${profileId}_advtax_${item.date.getFullYear()}_${item.date.getMonth()}_${suffix}`,
      type: 'Advance Tax',
      periodLabel: `Q${item.quarter} ${getFinancialYearLabelForDate(item.date)} · ${item.pct}%`,
      dueDate: item.date.toISOString(),
      amount,
      status: paid ? 'paid' : 'unpaid',
      paidAt: paid ? paidAt.toISOString() : undefined,
      challanNo: paid ? `ITNS280-${item.date.getFullYear()}-${randomHex(4).toUpperCase()}` : undefined,
      utr: paid ? digits(12) : undefined,
      paymentMode: paid ? 'NetBanking' : undefined,
      amountPaid: paid ? amount : undefined,
      installmentPct: item.pct,
    });
  };

  if (previousInstallment) {
    addAdvanceTax(previousInstallment, options.strongProfile, 'prev');
  }
  if (nextInstallment) {
    addAdvanceTax(nextInstallment, false, 'next');
  }

  const itrDue = getNextItrDueDate(now);
  filings.push({
    id: `fil_${profileId}_itr_${getAssessmentYearLabel(now).replace(/\s+/g, '_')}`,
    type: 'ITR',
    periodLabel: getAssessmentYearLabel(now),
    dueDate: itrDue.toISOString(),
    amount: annualTax,
    status: 'unpaid',
  });

  return filings.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
}

/* ------------------------------------------------------------------ */
/* Missing ITC invoices                                                */
/* ------------------------------------------------------------------ */

function missingInvoicesFor(profileId: ProfileId, now: Date): MissingInvoice[] {
  const dateLabel = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString();
  if (profileId === 'apex') {
    return [
      {
        id: 'inv_apex_1',
        vendor: 'Bharat Fasteners Pvt Ltd',
        invoiceNo: 'BF/26-27/1187',
        invoiceDate: dateLabel(18),
        taxableValue: 1.24,
        gstAmount: 0.2232,
        issue: 'Not reflected in GSTR-2B',
      },
      {
        id: 'inv_apex_2',
        vendor: 'Orion Tooling Works',
        invoiceNo: 'OTW-4521',
        invoiceDate: dateLabel(12),
        taxableValue: 0.86,
        gstAmount: 0.1548,
        issue: 'Supplier filed GSTR-1 after cut-off',
      },
    ];
  }
  return [
    {
      id: 'inv_metro_1',
      vendor: 'Sharma Cold Storage',
      invoiceNo: 'SCS/26-27/0412',
      invoiceDate: dateLabel(21),
      taxableValue: 4.8,
      gstAmount: 0.864,
      issue: 'Not reflected in GSTR-2B',
    },
    {
      id: 'inv_metro_2',
      vendor: 'Diesel Direct Fuels',
      invoiceNo: 'DDF-2291',
      invoiceDate: dateLabel(15),
      taxableValue: 3.2,
      gstAmount: 0.576,
      issue: 'Supplier filed GSTR-1 after cut-off',
    },
    {
      id: 'inv_metro_3',
      vendor: 'Metro Tyre Works',
      invoiceNo: 'MTW/889',
      invoiceDate: dateLabel(9),
      taxableValue: 1.95,
      gstAmount: 0.351,
      issue: 'Supplier GSTIN inactive on portal',
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Profile builders                                                    */
/* ------------------------------------------------------------------ */

async function buildApexProfile(now: Date): Promise<Profile> {
  const periods = getPeriodLabels(now);
  const financials = apexFinancials;
  const legalName = 'Apex Precision Traders';
  const gstin = buildGstin('27AAAPA1234F1Z');
  const pan = 'AAAPA1234F';
  const udyam = 'UDYAM-MH-18-0045218';
  const annualBank = sum(financials.monthlyBankCredits);
  const annualGst = sum(financials.monthlyGstr3b);
  const annualGstr1 = sum(financials.monthlyGstr1);
  const annualRevenue = sum(financials.monthlyBsRevenue);

  const docInputs: FetchedDocInput[] = [
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'GSTR-1',
      period: periods.gstr,
      source: 'gstn',
      uploadedAt: daysAgo(now, 2, 3).toISOString(),
      size: 184_320,
      health: 'healthy',
      payload: {
        returnType: 'GSTR-1',
        financialYear: periods.fy,
        taxPeriod: periods.gstr,
        totalInvoices: 148,
        taxableValueLakhs: round2(financials.monthlyGstr1[11]),
        annualTurnoverLakhs: round2(annualGstr1),
        filingStatus: 'Filed',
      },
    },
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'GSTR-3B',
      period: periods.gstr,
      source: 'gstn',
      uploadedAt: daysAgo(now, 2, 2).toISOString(),
      size: 156_672,
      health: 'healthy',
      payload: {
        returnType: 'GSTR-3B',
        financialYear: periods.fy,
        taxPeriod: periods.gstr,
        taxableTurnoverLakhs: round2(financials.monthlyGstr3b[11]),
        annualDeclaredTurnoverLakhs: round2(annualGst),
        itcUtilisationPct: financials.itcRatioPct,
        filingStatus: 'Filed',
      },
    },
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'ITR Acknowledgement',
      period: periods.itr,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 12).toISOString(),
      size: 98_304,
      health: 'healthy',
      payload: {
        acknowledgementNumber: `2748${digits(10)}`,
        assessmentYear: periods.itr,
        returnForm: 'ITR-3',
        pan,
        filingDate: new Date(now.getFullYear(), 6, 18).toISOString(),
        eVerificationStatus: 'Verified',
      },
    },
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'Balance Sheet & P&L',
      period: periods.bs,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 15).toISOString(),
      size: 412_876,
      health: 'healthy',
      payload: {
        financialYear: periods.bs,
        revenueFromOperationsLakhs: round2(annualRevenue),
        ebitdaLakhs: round2(annualRevenue - financials.operatingExpenses),
        netWorthLakhs: financials.netWorth,
        totalDebtLakhs: financials.totalDebt,
        auditor: 'Deshmukh & Associates, Chartered Accountants',
        opinion: 'Unqualified',
      },
    },
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'Udyam Registration',
      period: periods.udyam,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 20).toISOString(),
      size: 76_800,
      health: 'healthy',
      payload: {
        udyamNumber: udyam,
        enterpriseType: 'Micro Enterprise',
        majorActivity: 'Manufacturing',
        nicCode: '25999 — Manufacture of other fabricated metal products',
        dateOfRegistration: '12 Mar 2024',
        socialCategory: 'General',
      },
    },
    {
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'Bank Statement',
      period: periods.bank,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 1, 4).toISOString(),
      size: 863_232,
      health: 'healthy',
      payload: {
        accounts: ['HDFC Bank Current A/C •••• 4821', 'SBI OD A/C •••• 7734'],
        annualBankCreditsLakhs: round2(annualBank),
        monthlyAverageBalanceLakhs: financials.mab,
        chequeBounces: financials.chequeBounces,
        statementMonths: 12,
      },
    },
  ];

  const docs: VaultDocument[] = [];
  for (const input of docInputs) {
    docs.push(await createFetchedDoc(input));
  }
  const coreDocs = [...docs];
  const ay = periods.itr.replace(/^AY\s+/, '');
  const assetLiability = seedApexAssetLiability();
  const stockStatement = seedApexStockStatement(now);
  const itrSeed = await createItrJsonSeed({
    profileId: 'apex',
    fileName: `ITR-3_AY${ay}_Apex-Precision.json`,
    assessmentYear: ay,
    pan,
    taxpayerName: legalName,
    form: 'ITR-3',
    grossTurnoverLakhs: 692,
    netProfitLakhs: 136,
    taxPaidLakhs: 36,
    uploadedAt: daysAgo(now, 11).toISOString(),
    filedDate: new Date(now.getFullYear(), 6, 18).toISOString().slice(0, 10),
  });
  const offlineDocs: VaultDocument[] = [
    await createOfflineDoc({
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Land Patta / Title Deed',
      name: 'Land-Patta-Title-Deed_Gat-No-142_Pune.pdf',
      period: 'Registered 2019',
      issuer: 'Sub-Registrar, Pune',
      uploadedAt: daysAgo(now, 22).toISOString(),
      size: 428_032,
      payload: {
        documentNo: 'PUNE/2019/14287',
        surveyNo: 'Gat No. 142, Bhosari MIDC',
        owner: legalName,
        areaSqFt: 12500,
        encumbrance: 'Nil',
      },
      govVerified: false,
      note: 'Demo physical record — awaiting government / registry verification stamp.',
    }),
    await createOfflineDoc({
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Lease / Rent Agreement',
      name: 'Registered-Lease-Agreement_Unit-B_Pune.pdf',
      period: 'Registered 2024',
      issuer: 'Sub-Registrar, Pune',
      uploadedAt: daysAgo(now, 21).toISOString(),
      size: 312_400,
      payload: {
        documentNo: 'PUNE/LEASE/2024/0918',
        premises: 'Unit B, Gat No. 142, Bhosari MIDC, Pune',
        lessor: 'MIDC Industrial Estates',
        term: '9 years (2024–2033)',
        monthlyRentLakhs: 1.35,
      },
      govVerified: true,
      govVerifiedAt: daysAgo(now, 18).toISOString(),
      govVerifiedBy: 'Government / Registry Verifier · GOV-MH-0412',
      govRegistryRef: 'REG-MH-2026-118204',
    }),
    await createOfflineDoc({
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Shop / Municipal Trade License',
      name: 'Shop-Municipal-Trade-License_PMC-2026.pdf',
      period: periods.fy,
      issuer: 'Pune Municipal Corporation',
      uploadedAt: daysAgo(now, 19).toISOString(),
      size: 186_240,
      payload: {
        licenseNo: 'PMC/TL/2026/044512',
        trade: 'Precision engineering components manufacturing',
        validUntil: '31 Mar 2027',
        zone: 'Bhosari',
      },
      govVerified: false,
      note: 'Demo physical record — awaiting government / registry verification stamp.',
    }),
    await createOfflineDoc({
      profileId: 'apex',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Asset & Liability Statement',
      name: 'Asset-Liability-Statement_FY-2025-26_Apex.pdf',
      period: periods.bs,
      issuer: 'Deshmukh & Associates',
      uploadedAt: daysAgo(now, 14).toISOString(),
      size: 142_336,
      payload: {
        asOn: periods.bs,
        assets: assetLiability.filter((item) => item.type === 'asset'),
        liabilities: assetLiability.filter((item) => item.type === 'liability'),
        totalAssetsLakhs: assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0),
        totalLiabilitiesLakhs: assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0),
        netWorthLakhs: assetLiability.reduce((total, item) => total + (item.type === 'asset' ? item.value : -item.value), 0),
      },
      note: 'A&L statement snapshot. Use the interactive A&L editor to update the live Net Worth feeding the BRE pack.',
    }),
  ];
  const apexInsurance = await seedApexInsurance(now, legalName, gstin, pan);
  const allDocs = [...docs, itrSeed.doc, ...offlineDocs, apexInsurance.doc];
  const caCertification = await seedCaCertification(
    'apex',
    pan,
    financials,
    coreDocs,
    daysAgo(now, 8),
    periods.bs.replace(' (Audited)', ''),
  );
  const apexContactActivity: ContactActivity[] = [
    await makeSeedContactActivity({
      channel: 'ca',
      recipientName: 'CA Rohan Deshmukh',
      recipientEmail: CA_EMAIL,
      organization: 'Deshmukh & Associates',
      subject: 'UDIN / financials certification — Apex Precision Traders',
      body: 'Please review and certify the FY 2025-26 financials for Apex Precision Traders and attach the UDIN for lender submission.',
      timestamp: daysAgo(now, 9),
    }),
  ];

  const hdfcConsent = await seedConsent({
    profileId: 'apex',
    lenderId: 'hdfc',
    scopes: ['gst', 'itr', 'financials', 'aa', 'udyam', 'collateral', 'stock', 'insurance'],
    purpose: 'Working capital credit assessment — HDFC Bank Business Growth CC/OD',
    expiryOption: '7d',
    readOnly: true,
    createdAt: daysAgo(now, 1, 2),
    status: 'active',
  });
  const bajajConsent = await seedConsent({
    profileId: 'apex',
    lenderId: 'bajaj',
    scopes: ['gst', 'aa'],
    purpose: 'Exploratory NBFC flexi-loan eligibility check',
    expiryOption: '30d',
    readOnly: false,
    createdAt: daysAgo(now, 9),
    expiresAt: expiryFromOption('30d', daysAgo(now, 9)),
    status: 'revoked',
    revokedAt: daysAgo(now, 7),
  });

  const docFingerprintToken = await sha256Hex(docs.map((doc) => doc.sha256).join('|'));
  const offlineFingerprintToken = await sha256Hex(offlineDocs.map((doc) => doc.sha256).join('|'));

  const auditLog: AuditEvent[] = [
    makeAudit(
      'System',
      'documents_fetched',
      '6 online documents fetched via EntityLocker / GSTN (sandbox) and SHA-256 fingerprinted.',
      daysAgo(now, 2, 1),
      docFingerprintToken,
    ),
    makeAudit(
      'SME Owner',
      'document_uploaded',
      'Added 4 offline collateral & A&L records to the vault — Land Patta, Lease Agreement, Trade License and A&L Statement.',
      daysAgo(now, 19),
      offlineFingerprintToken,
    ),
    makeAudit(
      'Government Verifier',
      'registry_verified',
      'Registry verification stamped for Registered Lease Agreement (Unit B, Pune) — ref REG-MH-2026-118204.',
      daysAgo(now, 18),
      offlineDocs[1].govStampHash ?? offlineDocs[1].sha256,
    ),
    makeAudit(
      'SME Owner',
      'itr_parsed',
      `Parsed ITR-3 JSON (AY ${ay}) — gross turnover ₹6.92 Cr, net profit ₹1.36 Cr, tax paid ₹0.36 Cr; credit eligibility recalculated.`,
      daysAgo(now, 11),
      itrSeed.summary.sha256,
    ),
    makeAudit(
      'CA',
      'ca_certified',
      `CA Rohan Deshmukh certified ${periods.bs.replace(' (Audited)', '')} financials — UDIN ${caCertification.udin} attached; locker status set to CA-Certified.`,
      daysAgo(now, 8),
      caCertification.stampHash,
    ),
    makeAudit(
      'Lender',
      'insurance_requirement_updated',
      'HDFC Bank set the bank-insisted insurance requirement — BSUS, Loss Payee in favour of HDFC Bank, add-ons Burglary and Machinery Breakdown.',
      daysAgo(now, 14),
      await sha256Hex(`insurance-req-apex-${apexInsurance.insurance.requirement.updatedAt}`),
      'hdfc',
    ),
    makeAudit(
      'SME Owner',
      'insurance_policy_activated',
      `Activated HDFC ERGO plan "HDFC Bank Recommended — MSME Suraksha" (BSUS) — sum insured ₹2.00 Cr, annual premium ₹29,980; Bank Hypothecation clause added in favour of HDFC Bank.`,
      daysAgo(now, 95),
      apexInsurance.insurance.policy?.verificationHash ?? '',
    ),
    makeAudit(
      'SME Owner',
      'contact_message_sent',
      'Message sent to CA Rohan Deshmukh (Deshmukh & Associates) via Contact Desk — "UDIN / financials certification — Apex Precision Traders".',
      daysAgo(now, 9),
      apexContactActivity[0].token,
    ),
    makeAudit(
      'SME Owner',
      'consent_granted',
      'Granted HDFC Bank read-only access to GST, ITR, financials, AA summary, Udyam, offline collateral, stock/DP and insurance for 7 days.',
      daysAgo(now, 1, 2),
      hdfcConsent.token,
      'hdfc',
    ),
    makeAudit(
      'SME Owner',
      'consent_granted',
      'Granted Bajaj Finance access to GST and AA summary for 30 days (download allowed).',
      daysAgo(now, 9),
      bajajConsent.token,
      'bajaj',
    ),
    makeAudit(
      'SME Owner',
      'consent_revoked',
      'Revoked Bajaj Finance consent before any credit assessment was completed.',
      daysAgo(now, 7),
      bajajConsent.token,
      'bajaj',
    ),
    makeAudit(
      'Lender',
      'lender_access',
      'HDFC Bank opened the consent-gated data room for Apex Precision Traders.',
      daysAgo(now, 0, 6),
      hdfcConsent.token,
      'hdfc',
    ),
    makeAudit(
      'Lender',
      'document_viewed',
      `HDFC Bank viewed GSTR-3B (${periods.gstr}) — SHA-256 verified.`,
      daysAgo(now, 0, 5),
      hdfcConsent.token,
      'hdfc',
    ),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const bankAccounts: BankAccount[] = AVAILABLE_AA_ACCOUNTS.apex.slice(0, 2).map((account) => ({
    ...account,
    status: 'linked',
    linkedAt: daysAgo(now, 30).toISOString(),
  }));

  const dateDaysAgo = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString().slice(0, 10);
  const apexCashBridge = await seedCashBridgeState(now, {
    buckets: {
      cashBookSales: 4,
      creditSales: 1,
      unlinkedBank: 0.6,
      contraOffsets: 0.4,
    },
    caAttested: true,
    caAttestedDaysAgo: 5,
    entries: [
      {
        type: 'cash_receipt',
        date: dateDaysAgo(6),
        party: 'Bhosari counter cash sales',
        amountRupees: 125000,
        note: 'Counter cash receipts from walk-in customers',
      },
      {
        type: 'cash_expense',
        date: dateDaysAgo(4),
        party: 'Local labour & petty transport',
        amountRupees: 8500,
        note: 'Daily cash labour and local cartage',
      },
      {
        type: 'cash_loan_deposit_accepted',
        date: dateDaysAgo(9),
        party: 'Promoter current account',
        amountRupees: 15000,
        note: 'Short-term cash advance from proprietor',
      },
    ],
    file: {
      name: 'Cash-Book-Ledger_FY2025-26_Apex.csv',
      size: 48_210,
      mimeType: 'text/csv',
      content:
        'date,particulars,receipt_rs,payment_rs,cash_in_hand_rs\n2026-04-01,Opening cash balance,0,0,185000\n2026-04-08,Counter cash sales,125000,0,310000\n2026-04-10,Local labour and cartage,0,8500,301500\n2026-04-15,Promoter advance,15000,0,316500\n',
      daysAgo: 6,
    },
  });
  const baseProfile: Profile = {
    id: 'apex',
    name: 'Apex Precision Traders',
    shortName: 'Apex Precision',
    legalName,
    entityType: 'Proprietorship',
    gstin,
    pan,
    udyam,
    city: 'Pune',
    state: 'Maharashtra',
    addressLine: 'Plot 14, Gat No. 142, Bhosari MIDC, Pune',
    pincode: '411001',
    segment: 'Precision engineering components',
    tagline: 'GST Proprietorship — Strong Credit',
    badgeLabel: 'Strong Credit',
    financials,
    docs: allDocs,
    bankAccounts,
    aaLastSyncedAt: daysAgo(now, 0, 3).toISOString(),
    consents: [hdfcConsent, bajajConsent],
    auditLog,
    filings: buildFilings('apex', now, financials, { strongProfile: true }),
    missingInvoices: missingInvoicesFor('apex', now),
    ca: {
      name: 'CA Rohan Deshmukh',
      firm: 'Deshmukh & Associates',
      email: CA_EMAIL,
      phone: CA_PHONE,
    },
    caCertification,
    itrJson: itrSeed.summary,
    assetLiability,
    stockStatement,
    insurance: apexInsurance.insurance,
    contactActivity: apexContactActivity,
    cashBridge: apexCashBridge,
    caBankCertificates: [],
    clarifications: [],
    statutoryChecklist: withStatutoryProgress('Proprietorship', { tax_audit_3cd: true }, now),
    breDecisions: [],
    cersai: seedCersai(now, {
      chargeConsent: true,
      updatedBy: 'HDFC Bank · Priya Nair (HDFC-BRE-2041)',
    }),
    isDemo: true,
    createdAt: daysAgo(now, 45).toISOString(),
  };
  const caBankCertificates = await seedBankCertificates(baseProfile, now, [
    { type: 'audited_bs_pl', daysAgo: 8 },
    { type: 'net_worth', daysAgo: 7 },
    { type: 'turnover', daysAgo: 6 },
  ]);
  return { ...baseProfile, caBankCertificates };
}

async function buildMetroProfile(now: Date): Promise<Profile> {
  const periods = getPeriodLabels(now);
  const financials = metroFinancials;
  const legalName = 'Metro Logistics & Cold Chain Pvt. Ltd.';
  const gstin = buildGstin('07AABCM4821K1Z');
  const pan = 'AABCM4821K';
  const udyam = 'UDYAM-DL-03-0091824';
  const annualBank = sum(financials.monthlyBankCredits);
  const annualGst = sum(financials.monthlyGstr3b);
  const annualGstr1 = sum(financials.monthlyGstr1);
  const annualRevenue = sum(financials.monthlyBsRevenue);

  const docInputs: FetchedDocInput[] = [
    {
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'GSTR-1',
      period: periods.gstr,
      source: 'gstn',
      uploadedAt: daysAgo(now, 3, 5).toISOString(),
      size: 268_288,
      health: 'healthy',
      payload: {
        returnType: 'GSTR-1',
        financialYear: periods.fy,
        taxPeriod: periods.gstr,
        totalInvoices: 312,
        taxableValueLakhs: round2(financials.monthlyGstr1[11]),
        annualTurnoverLakhs: round2(annualGstr1),
        filingStatus: 'Filed',
      },
    },
    {
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'GSTR-3B',
      period: periods.gstr,
      source: 'gstn',
      uploadedAt: daysAgo(now, 3, 4).toISOString(),
      size: 214_016,
      health: 'review',
      note: 'Turnover variance against linked bank credits exceeds 12%. Reconciliation advised before lender submission.',
      payload: {
        returnType: 'GSTR-3B',
        financialYear: periods.fy,
        taxPeriod: periods.gstr,
        taxableTurnoverLakhs: round2(financials.monthlyGstr3b[11]),
        annualDeclaredTurnoverLakhs: round2(annualGst),
        itcUtilisationPct: financials.itcRatioPct,
        filingStatus: 'Filed',
      },
    },
    {
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'ITR Acknowledgement',
      period: periods.itr,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 16).toISOString(),
      size: 118_784,
      health: 'healthy',
      payload: {
        acknowledgementNumber: `2748${digits(10)}`,
        assessmentYear: periods.itr,
        returnForm: 'ITR-6',
        pan,
        filingDate: new Date(now.getFullYear(), 6, 29).toISOString(),
        eVerificationStatus: 'Verified',
      },
    },
    {
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'Balance Sheet & P&L',
      period: periods.bs,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 18).toISOString(),
      size: 524_288,
      health: 'healthy',
      payload: {
        financialYear: periods.bs,
        revenueFromOperationsLakhs: round2(annualRevenue),
        ebitdaLakhs: round2(annualRevenue - financials.operatingExpenses),
        netWorthLakhs: financials.netWorth,
        totalDebtLakhs: financials.totalDebt,
        auditor: 'Kapoor & Sethi LLP, Chartered Accountants',
        opinion: 'Unqualified',
      },
    },
    {
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      udyam,
      category: 'Bank Statement',
      period: periods.bank,
      source: 'entitylocker',
      uploadedAt: daysAgo(now, 2, 6).toISOString(),
      size: 1_146_880,
      health: 'healthy',
      payload: {
        accounts: ['HDFC Bank Current A/C •••• 9126'],
        annualBankCreditsLakhs: round2(annualBank),
        monthlyAverageBalanceLakhs: financials.mab,
        chequeBounces: financials.chequeBounces,
        statementMonths: 12,
      },
    },
  ];

  const docs: VaultDocument[] = [];
  for (const input of docInputs) {
    docs.push(await createFetchedDoc(input));
  }
  const ay = periods.itr.replace(/^AY\s+/, '');
  const assetLiability = seedMetroAssetLiability();
  const stockStatement = seedMetroStockStatement(now);
  const itrSeed = await createItrJsonSeed({
    profileId: 'metro',
    fileName: `ITR-6_AY${ay}_Metro-Logistics.json`,
    assessmentYear: ay,
    pan,
    taxpayerName: legalName,
    form: 'ITR-6',
    grossTurnoverLakhs: 910,
    netProfitLakhs: 95,
    taxPaidLakhs: 8,
    uploadedAt: daysAgo(now, 15).toISOString(),
    filedDate: new Date(now.getFullYear(), 6, 29).toISOString().slice(0, 10),
  });
  const offlineDocs: VaultDocument[] = [
    await createOfflineDoc({
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Land Patta / Title Deed',
      name: 'Land-Patta-Title-Deed_Khasra-62_Delhi.pdf',
      period: 'Registered 2017',
      issuer: 'Sub-Registrar, New Delhi',
      uploadedAt: daysAgo(now, 26).toISOString(),
      size: 512_000,
      payload: {
        documentNo: 'DL/2017/REG/62041',
        surveyNo: 'Khasra No. 62, Okhla Industrial Area',
        owner: legalName,
        areaSqFt: 28000,
        encumbrance: 'Mortgage charge in favour of existing term lender',
      },
      govVerified: false,
      note: 'Demo physical record — awaiting government / registry verification stamp.',
    }),
    await createOfflineDoc({
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Lease / Rent Agreement',
      name: 'Registered-Lease-Agreement_Cold-Chain-Park_Delhi.pdf',
      period: 'Registered 2023',
      issuer: 'Sub-Registrar, New Delhi',
      uploadedAt: daysAgo(now, 25).toISOString(),
      size: 364_544,
      payload: {
        documentNo: 'DL/LEASE/2023/07811',
        premises: 'Bay 4, Cold Chain Park, Okhla Phase II, New Delhi',
        lessor: 'Delhi Logistics Estates LLP',
        term: '6 years (2023–2029)',
        monthlyRentLakhs: 2.8,
      },
      govVerified: false,
      note: 'Demo physical record — awaiting government / registry verification stamp.',
    }),
    await createOfflineDoc({
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Shop / Municipal Trade License',
      name: 'Shop-Municipal-Trade-License_MCD-2026.pdf',
      period: periods.fy,
      issuer: 'Municipal Corporation of Delhi',
      uploadedAt: daysAgo(now, 24).toISOString(),
      size: 208_896,
      payload: {
        licenseNo: 'MCD/TL/2026/093117',
        trade: 'Cold storage & refrigerated transport services',
        validUntil: '31 Mar 2027',
        zone: 'Central Zone',
      },
      govVerified: true,
      govVerifiedAt: daysAgo(now, 20).toISOString(),
      govVerifiedBy: 'Government / Registry Verifier · GOV-DL-0208',
      govRegistryRef: 'REG-DL-2026-093117',
    }),
    await createOfflineDoc({
      profileId: 'metro',
      borrowerName: legalName,
      gstin,
      pan,
      category: 'Asset & Liability Statement',
      name: 'Asset-Liability-Statement_FY-2025-26_Metro.pdf',
      period: periods.bs,
      issuer: 'Deshmukh & Associates',
      uploadedAt: daysAgo(now, 17).toISOString(),
      size: 164_864,
      payload: {
        asOn: periods.bs,
        assets: assetLiability.filter((item) => item.type === 'asset'),
        liabilities: assetLiability.filter((item) => item.type === 'liability'),
        totalAssetsLakhs: assetLiability.filter((item) => item.type === 'asset').reduce((total, item) => total + item.value, 0),
        totalLiabilitiesLakhs: assetLiability.filter((item) => item.type === 'liability').reduce((total, item) => total + item.value, 0),
        netWorthLakhs: assetLiability.reduce((total, item) => total + (item.type === 'asset' ? item.value : -item.value), 0),
      },
      note: 'A&L statement snapshot. Use the interactive A&L editor to update the live Net Worth feeding the BRE pack.',
    }),
  ];
  const metroInsurance = await seedMetroInsurance(now, legalName, gstin, pan);
  const allDocs = [...docs, itrSeed.doc, ...offlineDocs, metroInsurance.doc];
  const metroClarification = await seedClarification({
    source: 'ca',
    category: 'gst_bank_gap',
    subject: 'GST vs bank turnover gap — missing bills & reconciliation',
    detail:
      'Bank credits exceed GSTR-3B turnover by more than 12% for Metro Logistics. Please share the missing purchase bills / GST invoices and a reconciliation of non-GST bank receipts before we finalise the CMA data and turnover certificate.',
    requestedBy: 'CA Rohan Deshmukh',
    organization: 'Deshmukh & Associates',
    timestamp: daysAgo(now, 1, 3),
  });
  const metroIncomingActivity = await makeSeedContactActivity({
    channel: 'ca',
    direction: 'incoming',
    recipientName: 'CA Rohan Deshmukh',
    recipientEmail: CA_EMAIL,
    organization: 'Deshmukh & Associates',
    subject: `Clarification request: ${metroClarification.subject}`,
    body: metroClarification.detail,
    timestamp: daysAgo(now, 1, 3),
    relatedClarificationId: metroClarification.id,
  });
  const metroClarifications: ClarificationRequest[] = [
    { ...metroClarification, contactActivityId: metroIncomingActivity.id },
  ];
  const metroContactActivity: ContactActivity[] = [
    await makeSeedContactActivity({
      channel: 'bank',
      recipientName: 'Rahul Sethi',
      recipientEmail: 'rahul.sethi@bajajfinance.example',
      organization: 'Bajaj Finance',
      subject: 'Loan / insurance clause query — Metro Logistics & Cold Chain Pvt. Ltd.',
      body: 'Please confirm the required cover type, add-ons and Loss Payee clause wording for the Bajaj Finance SME Flexi Loan, and advise the expected sum insured.',
      timestamp: daysAgo(now, 1, 5),
    }),
    metroIncomingActivity,
  ];

  const bajajConsent = await seedConsent({
    profileId: 'metro',
    lenderId: 'bajaj',
    scopes: ['gst', 'financials', 'aa', 'collateral', 'stock', 'insurance'],
    purpose: 'SME Flexi Loan assessment — Bajaj Finance',
    expiryOption: '7d',
    readOnly: true,
    createdAt: daysAgo(now, 2, 3),
    status: 'active',
  });
  const hdfcConsent = await seedConsent({
    profileId: 'metro',
    lenderId: 'hdfc',
    scopes: ['gst', 'itr', 'financials', 'aa', 'udyam', 'collateral', 'stock', 'insurance'],
    purpose: 'Working capital enquiry — HDFC Bank',
    expiryOption: '30d',
    readOnly: false,
    createdAt: daysAgo(now, 6),
    expiresAt: expiryFromOption('30d', daysAgo(now, 6)),
    status: 'revoked',
    revokedAt: daysAgo(now, 2, 1),
  });

  const docFingerprintToken = await sha256Hex(docs.map((doc) => doc.sha256).join('|'));
  const offlineFingerprintToken = await sha256Hex(offlineDocs.map((doc) => doc.sha256).join('|'));

  const auditLog: AuditEvent[] = [
    makeAudit(
      'System',
      'documents_fetched',
      '5 online documents fetched via EntityLocker / GSTN (sandbox) and SHA-256 fingerprinted.',
      daysAgo(now, 2, 7),
      docFingerprintToken,
    ),
    makeAudit(
      'SME Owner',
      'document_uploaded',
      'Added 4 offline collateral & A&L records — Land Patta, Lease Agreement, Trade License and A&L Statement.',
      daysAgo(now, 24),
      offlineFingerprintToken,
    ),
    makeAudit(
      'Government Verifier',
      'registry_verified',
      'Registry verification stamped for Shop / Municipal Trade License (MCD/TL/2026/093117) — ref REG-DL-2026-093117.',
      daysAgo(now, 20),
      offlineDocs[2].govStampHash ?? offlineDocs[2].sha256,
    ),
    makeAudit(
      'SME Owner',
      'itr_parsed',
      `Parsed ITR-6 JSON (AY ${ay}) — gross turnover ₹9.10 Cr, net profit ₹0.95 Cr, tax paid ₹0.08 Cr; variance flagged against GST and books.`,
      daysAgo(now, 15),
      itrSeed.summary.sha256,
    ),
    makeAudit(
      'Lender',
      'insurance_requirement_updated',
      'Bajaj Finance set the bank-insisted insurance requirement — BSUS, Loss Payee in favour of Bajaj Finance, add-ons Burglary and Machinery Breakdown.',
      daysAgo(now, 20),
      await sha256Hex(`insurance-req-metro-${metroInsurance.insurance.requirement.updatedAt}`),
      'bajaj',
    ),
    makeAudit(
      'SME Owner',
      'insurance_policy_uploaded',
      'Uploaded existing ICICI Lombard BSUS policy ICICI-LOM/BSUS/2025/778120 — sum insured ₹40.00 L; Bank Hypothecation clause in favour of Bajaj Finance. Live stock exceeds sum insured — underinsurance flagged.',
      daysAgo(now, 344),
      metroInsurance.insurance.policy?.verificationHash ?? '',
    ),
    makeAudit(
      'SME Owner',
      'contact_message_sent',
      'Message sent to Rahul Sethi (Bajaj Finance) via Contact Desk — "Loan / insurance clause query — Metro Logistics & Cold Chain Pvt. Ltd.".',
      daysAgo(now, 1, 5),
      metroContactActivity[0].token,
    ),
    makeAudit(
      'SME Owner',
      'consent_granted',
      'Granted HDFC Bank access to GST, ITR, financials, AA summary, Udyam, offline collateral, stock/DP and insurance for 30 days.',
      daysAgo(now, 6),
      hdfcConsent.token,
      'hdfc',
    ),
    makeAudit(
      'SME Owner',
      'consent_revoked',
      'Revoked HDFC Bank consent after the bank raised a GST–bank turnover mismatch query.',
      daysAgo(now, 2, 1),
      hdfcConsent.token,
      'hdfc',
    ),
    makeAudit(
      'SME Owner',
      'consent_granted',
      'Granted Bajaj Finance read-only access to GST, financials, AA summary, offline collateral, stock/DP and insurance for 7 days.',
      daysAgo(now, 2, 3),
      bajajConsent.token,
      'bajaj',
    ),
    makeAudit(
      'Lender',
      'lender_access',
      'Bajaj Finance opened the consent-gated data room for Metro Logistics & Cold Chain.',
      daysAgo(now, 0, 9),
      bajajConsent.token,
      'bajaj',
    ),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const bankAccounts: BankAccount[] = AVAILABLE_AA_ACCOUNTS.metro.slice(0, 1).map((account) => ({
    ...account,
    status: 'linked',
    linkedAt: daysAgo(now, 12).toISOString(),
  }));

  const metroDateDaysAgo = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString().slice(0, 10);
  const metroCashBridge = await seedCashBridgeState(now, {
    buckets: {
      cashBookSales: 5,
      creditSales: 1.25,
      unlinkedBank: 1.75,
      contraOffsets: 0.5,
    },
    caAttested: false,
    entries: [
      {
        type: 'cash_receipt',
        date: metroDateDaysAgo(2),
        party: 'Okhla walk-in cold storage customer',
        amountRupees: 250000,
        note: 'Single cash receipt for cold storage rental — exceeds ₹2,00,000',
      },
      {
        type: 'cash_expense',
        date: metroDateDaysAgo(3),
        party: 'Local loading labour & diesel cash',
        amountRupees: 18000,
        note: 'Daily cash expense — above ₹10,000 limit',
      },
      {
        type: 'cash_loan_deposit_accepted',
        date: metroDateDaysAgo(5),
        party: 'Director / promoter current account',
        amountRupees: 50000,
        note: 'Cash advance received from director — exceeds ₹20,000',
      },
      {
        type: 'cash_receipt',
        date: metroDateDaysAgo(7),
        party: 'Counter cash collections — retail',
        amountRupees: 85000,
        note: 'Within per-day cash receipt limit',
      },
    ],
  });
  const baseProfile: Profile = {
    id: 'metro',
    name: 'Metro Logistics & Cold Chain',
    shortName: 'Metro Logistics',
    legalName,
    entityType: 'Private Limited',
    gstin,
    pan,
    udyam,
    city: 'New Delhi',
    state: 'Delhi',
    addressLine: 'Bay 4, Cold Chain Park, Okhla Phase II, New Delhi',
    pincode: '110001',
    segment: 'Cold-chain logistics & warehousing',
    tagline: 'Mid-size SME — GST/Bank Mismatch Alert',
    badgeLabel: 'GST/Bank Mismatch Alert',
    financials,
    docs: allDocs,
    bankAccounts,
    aaLastSyncedAt: daysAgo(now, 0, 8).toISOString(),
    consents: [bajajConsent, hdfcConsent],
    auditLog,
    filings: buildFilings('metro', now, financials, { strongProfile: false }),
    missingInvoices: missingInvoicesFor('metro', now),
    ca: {
      name: 'CA Rohan Deshmukh',
      firm: 'Deshmukh & Associates',
      email: CA_EMAIL,
      phone: CA_PHONE,
    },
    itrJson: itrSeed.summary,
    assetLiability,
    stockStatement,
    insurance: metroInsurance.insurance,
    contactActivity: metroContactActivity,
    cashBridge: metroCashBridge,
    caBankCertificates: [],
    clarifications: metroClarifications,
    statutoryChecklist: withStatutoryProgress('Private Limited', { tax_audit_3cd: true }, now),
    breDecisions: [],
    cersai: seedCersai(now, {
      chargeConsent: false,
      updatedBy: 'Bajaj Finance · Rahul Sethi (BAJAJ-BRE-0916)',
    }),
    isDemo: true,
    createdAt: daysAgo(now, 60).toISOString(),
  };
  const caBankCertificates = await seedBankCertificates(baseProfile, now, [
    { type: 'audited_bs_pl', daysAgo: 12 },
  ]);
  return { ...baseProfile, caBankCertificates };
}

export async function buildDemoState(now: Date = new Date()): Promise<AppState> {
  const [apex, metro] = await Promise.all([buildApexProfile(now), buildMetroProfile(now)]);
  return {
    version: STATE_VERSION,
    activeProfileId: 'apex',
    activeLenderId: 'hdfc',
    profiles: { apex, metro },
    publishedInsurancePlans: { ...DEFAULT_PUBLISHED_INSURANCE_PLANS },
    roleLoginLocked: false,
  };
}

function isPersistedProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<Profile>;
  if (typeof profile.id !== 'string' || !profile.id) return false;
  if (typeof profile.legalName !== 'string' || typeof profile.gstin !== 'string') return false;
  if (typeof profile.addressLine !== 'string' || typeof profile.pincode !== 'string') return false;
  if (!Array.isArray(profile.docs)) return false;
  if (!Array.isArray(profile.consents)) return false;
  if (!Array.isArray(profile.auditLog)) return false;
  if (!Array.isArray(profile.filings)) return false;
  if (!profile.financials || typeof profile.financials !== 'object') return false;
  if (!profile.stockStatement || typeof profile.stockStatement !== 'object') return false;
  if (!Array.isArray(profile.assetLiability)) return false;
  if (!profile.insurance || typeof profile.insurance !== 'object') return false;
  if (!Array.isArray(profile.contactActivity)) return false;
  if (!profile.cashBridge || typeof profile.cashBridge !== 'object' || !profile.cashBridge.buckets) return false;
  if (!Array.isArray(profile.cashBridge.entries)) return false;
  if (!Array.isArray(profile.caBankCertificates)) return false;
  if (!Array.isArray(profile.clarifications)) return false;
  if (!Array.isArray(profile.statutoryChecklist)) return false;
  if (!Array.isArray(profile.breDecisions)) return false;
  if (!profile.cersai || typeof profile.cersai !== 'object' || !profile.cersai.steps) return false;
  if (!profile.ca || typeof profile.ca !== 'object') return false;
  return true;
}

/** Shape check for persisted state / restored backups; returns false when stale or corrupt. */
export function isPersistedState(value: unknown): value is AppState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<AppState>;
  if (state.version !== STATE_VERSION) return false;
  if (!state.profiles || typeof state.profiles !== 'object') return false;
  const profiles = Object.values(state.profiles as Record<string, unknown>);
  if (profiles.length === 0) return false;
  if (!profiles.every((profile) => isPersistedProfile(profile))) return false;
  if (!state.publishedInsurancePlans || typeof state.publishedInsurancePlans !== 'object') return false;
  if (typeof state.activeProfileId !== 'string') return false;
  if (!(state.profiles as Record<string, Profile>)[state.activeProfileId]) return false;
  if (typeof state.activeLenderId !== 'string') return false;
  if (typeof state.roleLoginLocked !== 'boolean') return false;
  return true;
}
