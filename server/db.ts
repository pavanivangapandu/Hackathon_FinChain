import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditReport,
  IpfsDocument,
  Loan,
  LoanEvent,
  NotificationItem,
  PublicUser,
  RepaymentInstallment,
  UserRole,
} from '../src/types.ts';
import { hashPassword } from './auth.ts';
import {
  buildLoanAgreementText,
  CHAIN_ID,
  computeEventHash,
  computeIpfsCid,
  computeTxHash,
  CONTRACT_ADDRESS,
  GENESIS_HASH,
  NETWORK_NAME,
  sha256Hex,
} from './cryptoLedger.ts';
import { calculateMonthlyEmi, evaluateCreditRisk } from './mlModel.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface DatabaseState {
  users: StoredUser[];
  loans: Loan[];
  loanEvents: LoanEvent[];
  notifications: NotificationItem[];
  auditReports: AuditReport[];
  tamperSnapshots: Record<string, LoanEvent[]>;
  nextBlockNumber: number;
  nextLoanNumericId: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'finchain-db.json');

export function deriveWalletAddress(seed: string): string {
  return '0x' + sha256Hex(seed).slice(0, 40);
}

export function generateInstallmentSchedule(
  approvedAmount: number,
  interestRate: number,
  tenureMonths: number,
  startDateIso: string
): { installments: RepaymentInstallment[]; totalRepayable: number } {
  const emi = calculateMonthlyEmi(approvedAmount, interestRate, tenureMonths);
  const monthlyRate = interestRate / 12 / 100;
  let remainingPrincipal = approvedAmount;
  const startDate = new Date(startDateIso);
  const installments: RepaymentInstallment[] = [];
  let totalRepayable = 0;

  for (let i = 1; i <= tenureMonths; i += 1) {
    const due = new Date(startDate);
    due.setMonth(due.getMonth() + i);
    const interest = Math.round(remainingPrincipal * monthlyRate);
    let amount = emi;
    let principal = Math.max(0, amount - interest);
    if (i === tenureMonths || principal > remainingPrincipal) {
      principal = Math.max(0, Math.round(remainingPrincipal));
      amount = principal + interest;
    }
    remainingPrincipal = Math.max(0, remainingPrincipal - principal);
    totalRepayable += amount;

    installments.push({
      installmentNumber: i,
      dueDate: due.toISOString(),
      amount,
      principalComponent: principal,
      interestComponent: interest,
      status: 'upcoming',
    });
  }

  return { installments, totalRepayable };
}

function appendSeedEvent(
  events: LoanEvent[],
  nextBlockRef: { block: number },
  params: {
    loanId: string;
    eventType: LoanEvent['eventType'];
    actorId: string;
    actorRole: LoanEvent['actorRole'];
    actorName: string;
    timestamp: string;
    payload: Record<string, unknown>;
  }
): LoanEvent {
  const loanEvents = events.filter((e) => e.loanId === params.loanId).sort((a, b) => a.sequence - b.sequence);
  const sequence = loanEvents.length + 1;
  const previousHash = loanEvents.length > 0 ? loanEvents[loanEvents.length - 1].eventHash : GENESIS_HASH;
  const eventId = `EVT-${params.loanId}-${String(sequence).padStart(3, '0')}`;
  const blockNumber = nextBlockRef.block++;
  const eventData = {
    eventId,
    loanId: params.loanId,
    sequence,
    eventType: params.eventType,
    actorId: params.actorId,
    actorRole: params.actorRole,
    actorName: params.actorName,
    timestamp: params.timestamp,
    payload: params.payload,
  };
  const eventHash = computeEventHash(eventData, previousHash);
  const txHash = computeTxHash(`${eventId}:${eventHash}:${blockNumber}`);
  const ev: LoanEvent = {
    ...eventData,
    txHash,
    blockNumber,
    previousHash,
    eventHash,
  };
  events.push(ev);
  return ev;
}

function buildInitialSeedState(): DatabaseState {
  const demoPassHash = hashPassword('finchain-demo');
  const now = new Date('2026-12-10T09:00:00.000Z');
  const isoAt = (daysOffset: number, hours = 0) =>
    new Date(now.getTime() + daysOffset * 86400000 + hours * 3600000).toISOString();

  const users: StoredUser[] = [
    {
      id: 'usr_borrower_1',
      name: 'Aarav Mehta',
      email: 'borrower@finchain.demo',
      role: 'borrower',
      walletAddress: deriveWalletAddress('borrower@finchain.demo'),
      organization: 'Individual Applicant',
      phone: '+91 98201 44120',
      address: '402 Indiranagar 12th Main, Bengaluru, KA 560038',
      createdAt: isoAt(-20),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_borrower_2',
      name: 'Priya Nair',
      email: 'priya.nair@finchain.demo',
      role: 'borrower',
      walletAddress: deriveWalletAddress('priya.nair@finchain.demo'),
      organization: 'Nair Design Studio',
      phone: '+91 98450 21894',
      address: '18 Panampilly Nagar, Kochi, KL 682036',
      createdAt: isoAt(-15),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_borrower_3',
      name: 'Rohan Kulkarni',
      email: 'rohan.k@finchain.demo',
      role: 'borrower',
      walletAddress: deriveWalletAddress('rohan.k@finchain.demo'),
      organization: 'Independent Contractor',
      phone: '+91 97652 33018',
      address: '27 Koregaon Park Lane 5, Pune, MH 411001',
      createdAt: isoAt(-10),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_lender_1',
      name: 'Ananya Verma',
      email: 'lender@finchain.demo',
      role: 'lender',
      walletAddress: deriveWalletAddress('lender@finchain.demo'),
      organization: 'Horizon Credit Pool',
      phone: '+91 98112 77504',
      address: 'Tower B, Cyber Hub, Gurugram, HR 122002',
      createdAt: isoAt(-30),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_auditor_1',
      name: 'Vikram Deshmukh',
      email: 'auditor@finchain.demo',
      role: 'auditor',
      walletAddress: deriveWalletAddress('auditor@finchain.demo'),
      organization: 'Veritas Ledger Oversight',
      phone: '+91 98220 66109',
      address: 'BKC FinTech Plaza, Mumbai, MH 400051',
      createdAt: isoAt(-30),
      passwordHash: demoPassHash,
    },
  ];

  const loans: Loan[] = [];
  const loanEvents: LoanEvent[] = [];
  const notifications: NotificationItem[] = [];
  const auditReports: AuditReport[] = [];
  const nextBlockRef = { block: 4819200 };

  // Loan 1: LN1001 — Aarav Mehta (Disbursed & Repaying with 2 paid installments)
  {
    const ai1 = evaluateCreditRisk({
      monthlyIncome: 95000,
      existingMonthlyDebt: 8000,
      requestedAmount: 200000,
      tenureMonths: 12,
      employmentType: 'salaried',
      repaymentHistory: 'good',
    });
    const { installments, totalRepayable } = generateInstallmentSchedule(180000, 10.5, 12, isoAt(-6));
    const txPay1 = computeTxHash('LN1001-PAY-1');
    const txPay2 = computeTxHash('LN1001-PAY-2');
    installments[0].status = 'paid';
    installments[0].paidAt = isoAt(-4);
    installments[0].txHash = txPay1;
    installments[1].status = 'paid';
    installments[1].paidAt = isoAt(-1);
    installments[1].txHash = txPay2;

    const amountRepaid = installments[0].amount + installments[1].amount;
    const remainingBalance = Math.max(0, totalRepayable - amountRepaid);

    const ln1: Loan = {
      loanId: 'LN1001',
      borrowerId: 'usr_borrower_1',
      borrowerName: 'Aarav Mehta',
      borrowerEmail: 'borrower@finchain.demo',
      monthlyIncome: 95000,
      existingMonthlyDebt: 8000,
      employmentType: 'salaried',
      repaymentHistory: 'good',
      requestedAmount: 200000,
      tenureMonths: 12,
      loanPurpose: 'Postgraduate Technical Certification',
      status: 'repaying',
      createdAt: isoAt(-8),
      updatedAt: isoAt(-1),
      aiAssessment: ai1,
      lenderDecision: {
        lenderId: 'usr_lender_1',
        lenderName: 'Ananya Verma',
        decision: 'approved',
        approvedAmount: 180000,
        interestRate: 10.5,
        tenureMonths: 12,
        reason: 'Stable salaried income and healthy EMI-to-income ratio meet underwriting criteria.',
        decidedAt: isoAt(-7),
      },
      smartContract: {
        contractAddress: CONTRACT_ADDRESS,
        network: NETWORK_NAME,
        chainId: CHAIN_ID,
        contractStatus: 'Repaying',
        approvedAmount: 180000,
        interestRate: 10.5,
        tenureMonths: 12,
        totalRepayable,
        amountRepaid,
        remainingBalance,
        lastTxHash: txPay2,
        blockNumber: nextBlockRef.block,
      },
      installments,
      documents: [],
    };

    const agreementText = buildLoanAgreementText(ln1);
    const { cid, contentHash } = computeIpfsCid(agreementText);
    const doc1: IpfsDocument = {
      id: 'DOC-LN1001-01',
      loanId: 'LN1001',
      filename: 'LN1001_smart_loan_agreement.txt',
      documentType: 'Loan Agreement',
      cid,
      contentHash,
      sizeBytes: Buffer.byteLength(agreementText, 'utf8'),
      uploadedAt: isoAt(-7, 1),
      uploadedBy: 'Ananya Verma',
      content: agreementText,
    };
    ln1.documents.push(doc1);
    loans.push(ln1);

    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'APPLICATION_SUBMITTED',
      actorId: 'usr_borrower_1',
      actorRole: 'borrower',
      actorName: 'Aarav Mehta',
      timestamp: isoAt(-8),
      payload: { requestedAmount: 200000, tenureMonths: 12, purpose: ln1.loanPurpose },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      timestamp: isoAt(-8, 0.1),
      payload: { riskScore: ai1.riskScore, riskCategory: ai1.riskCategory, defaultProbability: ai1.defaultProbability },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'LENDER_DECISION_RECORDED',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-7),
      payload: { decision: 'approved', approvedAmount: 180000, interestRate: 10.5, tenureMonths: 12 },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'AGREEMENT_STORED_IPFS',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-7, 1),
      payload: { cid, contentHash, filename: doc1.filename },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'LOAN_DISBURSED',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-6),
      payload: { disbursedAmount: 180000, contractAddress: CONTRACT_ADDRESS },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'REPAYMENT_RECEIVED',
      actorId: 'usr_borrower_1',
      actorRole: 'borrower',
      actorName: 'Aarav Mehta',
      timestamp: isoAt(-4),
      payload: { installmentNumber: 1, amount: installments[0].amount },
    });
    const lastEv1 = appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1001',
      eventType: 'REPAYMENT_RECEIVED',
      actorId: 'usr_borrower_1',
      actorRole: 'borrower',
      actorName: 'Aarav Mehta',
      timestamp: isoAt(-1),
      payload: { installmentNumber: 2, amount: installments[1].amount },
    });
    ln1.smartContract!.lastTxHash = lastEv1.txHash;
    ln1.smartContract!.blockNumber = lastEv1.blockNumber;
  }

  // Loan 2: LN1002 — Aarav Mehta (Pending Lender Review - Low Risk)
  {
    const ai2 = evaluateCreditRisk({
      monthlyIncome: 95000,
      existingMonthlyDebt: 14500,
      requestedAmount: 120000,
      tenureMonths: 18,
      employmentType: 'salaried',
      repaymentHistory: 'excellent',
    });
    const ln2: Loan = {
      loanId: 'LN1002',
      borrowerId: 'usr_borrower_1',
      borrowerName: 'Aarav Mehta',
      borrowerEmail: 'borrower@finchain.demo',
      monthlyIncome: 95000,
      existingMonthlyDebt: 14500,
      employmentType: 'salaried',
      repaymentHistory: 'excellent',
      requestedAmount: 120000,
      tenureMonths: 18,
      loanPurpose: 'Home Solar Inverter Upgrade',
      status: 'pending',
      createdAt: isoAt(-2),
      updatedAt: isoAt(-2),
      aiAssessment: ai2,
      installments: [],
      documents: [],
    };
    loans.push(ln2);
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1002',
      eventType: 'APPLICATION_SUBMITTED',
      actorId: 'usr_borrower_1',
      actorRole: 'borrower',
      actorName: 'Aarav Mehta',
      timestamp: isoAt(-2),
      payload: { requestedAmount: 120000, tenureMonths: 18, purpose: ln2.loanPurpose },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1002',
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      timestamp: isoAt(-2, 0.1),
      payload: { riskScore: ai2.riskScore, riskCategory: ai2.riskCategory, defaultProbability: ai2.defaultProbability },
    });
  }

  // Loan 3: LN1003 — Priya Nair (Pending Lender Review - Medium Risk)
  {
    const ai3 = evaluateCreditRisk({
      monthlyIncome: 62000,
      existingMonthlyDebt: 12000,
      requestedAmount: 250000,
      tenureMonths: 24,
      employmentType: 'self_employed',
      repaymentHistory: 'average',
    });
    const ln3: Loan = {
      loanId: 'LN1003',
      borrowerId: 'usr_borrower_2',
      borrowerName: 'Priya Nair',
      borrowerEmail: 'priya.nair@finchain.demo',
      monthlyIncome: 62000,
      existingMonthlyDebt: 12000,
      employmentType: 'self_employed',
      repaymentHistory: 'average',
      requestedAmount: 250000,
      tenureMonths: 24,
      loanPurpose: 'Design Studio Workstation Expansion',
      status: 'pending',
      createdAt: isoAt(-1),
      updatedAt: isoAt(-1),
      aiAssessment: ai3,
      installments: [],
      documents: [],
    };
    loans.push(ln3);
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1003',
      eventType: 'APPLICATION_SUBMITTED',
      actorId: 'usr_borrower_2',
      actorRole: 'borrower',
      actorName: 'Priya Nair',
      timestamp: isoAt(-1),
      payload: { requestedAmount: 250000, tenureMonths: 24, purpose: ln3.loanPurpose },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1003',
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      timestamp: isoAt(-1, 0.1),
      payload: { riskScore: ai3.riskScore, riskCategory: ai3.riskCategory, defaultProbability: ai3.defaultProbability },
    });
  }

  // Loan 4: LN1004 — Rohan Kulkarni (Pending Lender Review - High Risk)
  {
    const ai4 = evaluateCreditRisk({
      monthlyIncome: 38000,
      existingMonthlyDebt: 18000,
      requestedAmount: 320000,
      tenureMonths: 36,
      employmentType: 'freelancer',
      repaymentHistory: 'poor',
    });
    const ln4: Loan = {
      loanId: 'LN1004',
      borrowerId: 'usr_borrower_3',
      borrowerName: 'Rohan Kulkarni',
      borrowerEmail: 'rohan.k@finchain.demo',
      monthlyIncome: 38000,
      existingMonthlyDebt: 18000,
      employmentType: 'freelancer',
      repaymentHistory: 'poor',
      requestedAmount: 320000,
      tenureMonths: 36,
      loanPurpose: 'Working Capital Consolidation',
      status: 'pending',
      createdAt: isoAt(-0.5),
      updatedAt: isoAt(-0.5),
      aiAssessment: ai4,
      installments: [],
      documents: [],
    };
    loans.push(ln4);
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1004',
      eventType: 'APPLICATION_SUBMITTED',
      actorId: 'usr_borrower_3',
      actorRole: 'borrower',
      actorName: 'Rohan Kulkarni',
      timestamp: isoAt(-0.5),
      payload: { requestedAmount: 320000, tenureMonths: 36, purpose: ln4.loanPurpose },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1004',
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      timestamp: isoAt(-0.4),
      payload: { riskScore: ai4.riskScore, riskCategory: ai4.riskCategory, defaultProbability: ai4.defaultProbability },
    });
  }

  // Loan 5: LN1005 — Priya Nair (Completed 6-month loan)
  {
    const ai5 = evaluateCreditRisk({
      monthlyIncome: 62000,
      existingMonthlyDebt: 5000,
      requestedAmount: 60000,
      tenureMonths: 6,
      employmentType: 'business_owner',
      repaymentHistory: 'excellent',
    });
    const { installments, totalRepayable } = generateInstallmentSchedule(60000, 9.8, 6, isoAt(-14));
    installments.forEach((inst, idx) => {
      inst.status = 'paid';
      inst.paidAt = isoAt(-13 + idx * 2);
      inst.txHash = computeTxHash(`LN1005-PAY-${idx + 1}`);
    });
    const ln5: Loan = {
      loanId: 'LN1005',
      borrowerId: 'usr_borrower_2',
      borrowerName: 'Priya Nair',
      borrowerEmail: 'priya.nair@finchain.demo',
      monthlyIncome: 62000,
      existingMonthlyDebt: 5000,
      employmentType: 'business_owner',
      repaymentHistory: 'excellent',
      requestedAmount: 60000,
      tenureMonths: 6,
      loanPurpose: 'Client Equipment Bridge Financing',
      status: 'completed',
      createdAt: isoAt(-15),
      updatedAt: isoAt(-3),
      aiAssessment: ai5,
      lenderDecision: {
        lenderId: 'usr_lender_1',
        lenderName: 'Ananya Verma',
        decision: 'approved',
        approvedAmount: 60000,
        interestRate: 9.8,
        tenureMonths: 6,
        reason: 'Low leverage and short 6-month repayment cycle approved in full.',
        decidedAt: isoAt(-14.5),
      },
      smartContract: {
        contractAddress: CONTRACT_ADDRESS,
        network: NETWORK_NAME,
        chainId: CHAIN_ID,
        contractStatus: 'Completed',
        approvedAmount: 60000,
        interestRate: 9.8,
        tenureMonths: 6,
        totalRepayable,
        amountRepaid: totalRepayable,
        remainingBalance: 0,
        lastTxHash: computeTxHash('LN1005-COMPLETE'),
        blockNumber: nextBlockRef.block,
      },
      installments,
      documents: [],
    };
    const agreement5 = buildLoanAgreementText(ln5);
    const { cid, contentHash } = computeIpfsCid(agreement5);
    ln5.documents.push({
      id: 'DOC-LN1005-01',
      loanId: 'LN1005',
      filename: 'LN1005_smart_loan_agreement.txt',
      documentType: 'Loan Agreement',
      cid,
      contentHash,
      sizeBytes: Buffer.byteLength(agreement5, 'utf8'),
      uploadedAt: isoAt(-14.4),
      uploadedBy: 'Ananya Verma',
      content: agreement5,
    });
    loans.push(ln5);
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'APPLICATION_SUBMITTED',
      actorId: 'usr_borrower_2',
      actorRole: 'borrower',
      actorName: 'Priya Nair',
      timestamp: isoAt(-15),
      payload: { requestedAmount: 60000, tenureMonths: 6 },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      timestamp: isoAt(-14.9),
      payload: { riskScore: ai5.riskScore, riskCategory: ai5.riskCategory },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'LENDER_DECISION_RECORDED',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-14.5),
      payload: { decision: 'approved', approvedAmount: 60000, interestRate: 9.8 },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'AGREEMENT_STORED_IPFS',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-14.4),
      payload: { cid, contentHash },
    });
    appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'LOAN_DISBURSED',
      actorId: 'usr_lender_1',
      actorRole: 'lender',
      actorName: 'Ananya Verma',
      timestamp: isoAt(-14),
      payload: { disbursedAmount: 60000 },
    });
    const compEv = appendSeedEvent(loanEvents, nextBlockRef, {
      loanId: 'LN1005',
      eventType: 'LOAN_COMPLETED',
      actorId: 'usr_borrower_2',
      actorRole: 'borrower',
      actorName: 'Priya Nair',
      timestamp: isoAt(-3),
      payload: { totalRepaid: totalRepayable },
    });
    ln5.smartContract!.lastTxHash = compEv.txHash;
    ln5.smartContract!.blockNumber = compEv.blockNumber;
  }

  notifications.push(
    {
      id: 'NTF-001',
      userId: 'usr_borrower_1',
      loanId: 'LN1001',
      title: 'Repayment #2 Confirmed',
      message: 'Installment #2 for LN1001 was recorded on the smart contract ledger.',
      type: 'success',
      read: false,
      createdAt: isoAt(-1),
    },
    {
      id: 'NTF-002',
      userId: 'usr_borrower_1',
      loanId: 'LN1002',
      title: 'AI Risk Assessment Ready',
      message: 'Your application LN1002 completed ML credit risk evaluation and awaits lender review.',
      type: 'info',
      read: false,
      createdAt: isoAt(-2),
    },
    {
      id: 'NTF-003',
      userId: 'usr_lender_1',
      loanId: 'LN1002',
      title: '3 Applications Awaiting Review',
      message: 'LN1002, LN1003, and LN1004 have completed AI underwriting and await lender decision.',
      type: 'info',
      read: false,
      createdAt: isoAt(-0.4),
    }
  );

  auditReports.push({
    reportId: 'AUD-2026-001',
    loanId: 'LN1001',
    auditorId: 'usr_auditor_1',
    auditorName: 'Vikram Deshmukh',
    generatedAt: isoAt(-0.5),
    overallStatus: 'VALID',
    totalEventsChecked: 7,
    documentsVerified: 1,
    inconsistencies: [],
    summary: 'All 7 SHA-256 event hashes and IPFS loan agreement CID verified without anomalies.',
  });

  return {
    users,
    loans,
    loanEvents,
    notifications,
    auditReports,
    tamperSnapshots: {},
    nextBlockNumber: nextBlockRef.block + 1,
    nextLoanNumericId: 1006,
  };
}

class FinChainDatabase {
  private state: DatabaseState;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        this.state = JSON.parse(raw) as DatabaseState;
        const seedContacts: Record<string, { phone: string; address: string }> = {
          usr_borrower_1: {
            phone: '+91 98201 44120',
            address: '402 Indiranagar 12th Main, Bengaluru, KA 560038',
          },
          usr_borrower_2: {
            phone: '+91 98450 21894',
            address: '18 Panampilly Nagar, Kochi, KL 682036',
          },
          usr_borrower_3: {
            phone: '+91 97652 33018',
            address: '27 Koregaon Park Lane 5, Pune, MH 411001',
          },
          usr_lender_1: {
            phone: '+91 98112 77504',
            address: 'Tower B, Cyber Hub, Gurugram, HR 122002',
          },
          usr_auditor_1: {
            phone: '+91 98220 66109',
            address: 'BKC FinTech Plaza, Mumbai, MH 400051',
          },
        };
        let patched = false;
        for (const u of this.state.users) {
          const def = seedContacts[u.id];
          if (def && (!u.phone || !u.address)) {
            u.phone = u.phone || def.phone;
            u.address = u.address || def.address;
            patched = true;
          }
        }
        if (patched) this.persist();
      } catch {
        this.state = buildInitialSeedState();
        this.persist();
      }
    } else {
      this.state = buildInitialSeedState();
      this.persist();
    }
  }

  private persist(): void {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public getSnapshot(): DatabaseState {
    return this.state;
  }

  public toPublicUser(user: StoredUser): PublicUser {
    const { passwordHash: _ignored, ...rest } = user;
    return rest;
  }

  public findUserById = (id: string): PublicUser | null => {
    const found = this.state.users.find((u) => u.id === id);
    return found ? this.toPublicUser(found) : null;
  };

  public findStoredUserByEmail(email: string): StoredUser | null {
    return this.state.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
  }

  public listPublicUsers(): PublicUser[] {
    return this.state.users.map((u) => this.toPublicUser(u));
  }

  public updateUserProfile(
    id: string,
    patch: {
      name?: string;
      organization?: string;
      phone?: string;
      address?: string;
      avatarDataUrl?: string | null;
    }
  ): PublicUser | null {
    const user = this.state.users.find((u) => u.id === id);
    if (!user) return null;
    if (patch.name !== undefined) user.name = patch.name;
    if (patch.organization !== undefined) user.organization = patch.organization;
    if (patch.phone !== undefined) user.phone = patch.phone;
    if (patch.address !== undefined) user.address = patch.address;
    if (patch.avatarDataUrl === null) {
      delete user.avatarDataUrl;
    } else if (patch.avatarDataUrl !== undefined) {
      user.avatarDataUrl = patch.avatarDataUrl;
    }
    this.persist();
    return this.toPublicUser(user);
  }

  public createUser(params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    organization?: string;
    phone?: string;
    address?: string;
  }): PublicUser {
    const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const user: StoredUser = {
      id,
      name: params.name,
      email: params.email.toLowerCase(),
      role: params.role,
      walletAddress: deriveWalletAddress(params.email.toLowerCase() + ':' + id),
      organization: params.organization || (params.role === 'borrower' ? 'Individual Applicant' : 'FinChain Member'),
      ...(params.phone ? { phone: params.phone } : {}),
      ...(params.address ? { address: params.address } : {}),
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(params.password),
    };
    this.state.users.push(user);
    this.persist();
    return this.toPublicUser(user);
  }

  public appendEvent(params: {
    loanId: string;
    eventType: LoanEvent['eventType'];
    actorId: string;
    actorRole: LoanEvent['actorRole'];
    actorName: string;
    payload: Record<string, unknown>;
  }): LoanEvent {
    const loanEvents = this.state.loanEvents
      .filter((e) => e.loanId === params.loanId)
      .sort((a, b) => a.sequence - b.sequence);
    const sequence = loanEvents.length + 1;
    const previousHash = loanEvents.length > 0 ? loanEvents[loanEvents.length - 1].eventHash : GENESIS_HASH;
    const timestamp = new Date().toISOString();
    const eventId = `EVT-${params.loanId}-${String(sequence).padStart(3, '0')}`;
    const blockNumber = this.state.nextBlockNumber++;

    const eventData = {
      eventId,
      loanId: params.loanId,
      sequence,
      eventType: params.eventType,
      actorId: params.actorId,
      actorRole: params.actorRole,
      actorName: params.actorName,
      timestamp,
      payload: params.payload,
    };

    const eventHash = computeEventHash(eventData, previousHash);
    const txHash = computeTxHash(`${eventId}:${eventHash}:${blockNumber}`);
    const event: LoanEvent = {
      ...eventData,
      txHash,
      blockNumber,
      previousHash,
      eventHash,
    };
    this.state.loanEvents.push(event);
    this.persist();
    return event;
  }

  public addNotification(notification: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>): NotificationItem {
    const item: NotificationItem = {
      ...notification,
      id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.state.notifications.unshift(item);
    this.persist();
    return item;
  }

  public save(): void {
    this.persist();
  }
}

export const db = new FinChainDatabase();
