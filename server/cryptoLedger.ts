import { createHash } from 'node:crypto';
import type {
  DocumentVerificationCheck,
  EventVerificationStep,
  IpfsDocument,
  Loan,
  LoanEvent,
  TamperVerificationResult,
} from '../src/types.ts';

export const GENESIS_HASH = '0'.repeat(64);
export const CONTRACT_ADDRESS = '0x7F9c4A2E81B3d905F6e12a4B88C3D19A0E4b21D8';
export const NETWORK_NAME = 'FinChain Sepolia Testnet';
export const CHAIN_ID = 11155111;

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalize(item)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  return (
    '{' +
    sortedKeys
      .map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k]))
      .join(',') +
    '}'
  );
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

// Base32 RFC 4648 lowercase alphabet used by IPFS CIDv1 (multibase 'b')
const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

function toBase32Lower(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

// Generates a deterministic CIDv1 (dag-pb/raw sha2-256) from exact document content or bytes
export function computeIpfsCid(content: string | Buffer): { cid: string; contentHash: string } {
  const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  const digest = createHash('sha256').update(buf).digest();
  const contentHash = digest.toString('hex');
  // CIDv1 prefix: version(0x01) + codec raw/dag-pb(0x55) + multihash sha2-256(0x12, 0x20) + 32-byte digest
  const multihashPrefix = Buffer.from([0x01, 0x55, 0x12, 0x20]);
  const cidBytes = Buffer.concat([multihashPrefix, digest]);
  const cid = 'b' + toBase32Lower(cidBytes);
  return { cid, contentHash };
}

export function computeEventHash(
  eventData: {
    eventId: string;
    loanId: string;
    sequence: number;
    eventType: string;
    actorId: string;
    actorRole: string;
    actorName: string;
    timestamp: string;
    payload: Record<string, unknown>;
  },
  previousHash: string
): string {
  const serialized = canonicalize(eventData) + '|' + previousHash;
  return sha256Hex(serialized);
}

export function computeTxHash(seed: string): string {
  return '0x' + sha256Hex(seed);
}

export function buildLoanAgreementText(loan: Loan): string {
  const decision = loan.lenderDecision;
  const contract = loan.smartContract;
  return [
    'FINCHAIN FORGE — DECENTRALIZED SMART LOAN AGREEMENT',
    '====================================================',
    `Loan Reference ID : ${loan.loanId}`,
    `Smart Contract    : ${CONTRACT_ADDRESS} (${NETWORK_NAME})`,
    `Agreement Issued  : ${decision?.decidedAt ?? new Date().toISOString()}`,
    '',
    '1. PARTIES',
    `   Borrower       : ${loan.borrowerName} (${loan.borrowerEmail})`,
    ...(loan.borrowerPhone ? [`   Borrower Phone : ${loan.borrowerPhone}`] : []),
    ...(loan.borrowerAddress ? [`   Address        : ${loan.borrowerAddress}`] : []),
    `   Lender         : ${decision?.lenderName ?? 'Authorized FinChain Lender'}`,
    '',
    '2. APPROVED FINANCIAL TERMS',
    `   Approved Principal : INR ${Number(contract?.approvedAmount ?? loan.requestedAmount).toLocaleString('en-IN')}`,
    `   Interest Rate      : ${contract?.interestRate ?? loan.aiAssessment.suggestedInterestRate}% APR`,
    `   Repayment Tenure   : ${contract?.tenureMonths ?? loan.tenureMonths} months`,
    `   Total Repayable    : INR ${Number(contract?.totalRepayable ?? loan.requestedAmount).toLocaleString('en-IN')}`,
    `   Loan Purpose       : ${loan.loanPurpose}`,
    '',
    '3. AI RISK ASSESSMENT SNAPSHOT',
    `   Credit Risk Score  : ${loan.aiAssessment.riskScore}/100 (${loan.aiAssessment.riskCategory} Risk)`,
    `   Model Algorithm    : ${loan.aiAssessment.modelMetadata.algorithm}`,
    `   Lender Rationale   : ${decision?.reason ?? 'Meets institutional underwriting rules.'}`,
    '',
    '4. SMART CONTRACT ENFORCEMENT RULES',
    '   - Only the assigned Lender address may invoke approveLoan() and disburseLoan().',
    '   - Double approval and post-completion repayments are rejected by contract invariants.',
    '   - Repayments exceeding remainingBalance are reverted.',
    '   - All lifecycle state transitions emit SHA-256 linked audit events.',
  ].join('\n');
}

export function verifyLoanLedgerChain(
  loanId: string,
  events: LoanEvent[],
  documents: IpfsDocument[]
): TamperVerificationResult {
  const sorted = [...events].sort((a, b) => a.sequence - b.sequence);
  let expectedPrevious = GENESIS_HASH;
  let brokenAtSequence: number | null = null;
  let tamperedReason: string | null = null;
  let validCount = 0;

  const eventSteps: EventVerificationStep[] = sorted.map((ev) => {
    const recalculated = computeEventHash(
      {
        eventId: ev.eventId,
        loanId: ev.loanId,
        sequence: ev.sequence,
        eventType: ev.eventType,
        actorId: ev.actorId,
        actorRole: ev.actorRole,
        actorName: ev.actorName,
        timestamp: ev.timestamp,
        payload: ev.payload,
      },
      ev.previousHash
    );

    const previousLinkValid = ev.previousHash === expectedPrevious;
    const payloadHashValid = ev.eventHash === recalculated;
    const isValid = previousLinkValid && payloadHashValid;

    if (isValid) {
      validCount += 1;
    } else if (brokenAtSequence === null) {
      brokenAtSequence = ev.sequence;
      if (!payloadHashValid && !previousLinkValid) {
        tamperedReason = `Event #${ev.sequence} (${ev.eventType}) failed both payload hash verification and previous-hash linkage.`;
      } else if (!payloadHashValid) {
        tamperedReason = `Event #${ev.sequence} (${ev.eventType}) payload was modified after sealing: recalculated SHA-256 does not match stored eventHash.`;
      } else {
        tamperedReason = `Event #${ev.sequence} (${ev.eventType}) previousHash does not match the preceding event hash, indicating upstream chain alteration.`;
      }
    }

    expectedPrevious = ev.eventHash;

    return {
      eventId: ev.eventId,
      sequence: ev.sequence,
      eventType: ev.eventType,
      timestamp: ev.timestamp,
      storedPreviousHash: ev.previousHash,
      expectedPreviousHash: sorted[ev.sequence - 2]?.eventHash ?? GENESIS_HASH,
      storedEventHash: ev.eventHash,
      recalculatedEventHash: recalculated,
      previousLinkValid,
      payloadHashValid,
      isValid,
    };
  });

  const docChecks: DocumentVerificationCheck[] = documents.map((doc) => {
    const rawBytes = doc.base64Data
      ? Buffer.from(doc.base64Data, 'base64')
      : Buffer.from(doc.content, 'utf8');
    const { cid, contentHash } = computeIpfsCid(rawBytes);
    const isValid = cid === doc.cid && contentHash === doc.contentHash;
    if (!isValid && tamperedReason === null) {
      tamperedReason = `IPFS document ${doc.filename} content digest mismatch against stored CID ${doc.cid}.`;
    }
    return {
      documentId: doc.id,
      filename: doc.filename,
      cid: doc.cid,
      storedContentHash: doc.contentHash,
      recalculatedContentHash: contentHash,
      recalculatedCid: cid,
      isValid,
    };
  });

  const allEventsValid = eventSteps.every((s) => s.isValid);
  const allDocsValid = docChecks.every((d) => d.isValid);

  return {
    loanId,
    verifiedAt: new Date().toISOString(),
    overallStatus: allEventsValid && allDocsValid ? 'VALID' : 'TAMPERED',
    totalEvents: eventSteps.length,
    validEvents: validCount,
    brokenAtSequence,
    tamperedReason,
    events: eventSteps,
    documents: docChecks,
  };
}

export const SOLIDITY_CONTRACT_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract FinChainLoanEscrow {
    enum Status { Pending, Approved, Rejected, Disbursed, Repaying, Completed }

    struct LoanRecord {
        address borrower;
        address lender;
        uint256 approvedAmount;
        uint256 interestRateBps;
        uint256 tenureMonths;
        uint256 totalRepayable;
        uint256 amountRepaid;
        Status status;
    }

    mapping(string => LoanRecord) public loans;
    mapping(address => bool) public authorizedLenders;

    event LoanApproved(string indexed loanId, address indexed lender, uint256 amount);
    event LoanDisbursed(string indexed loanId, address indexed borrower, uint256 amount);
    event RepaymentRecorded(string indexed loanId, address indexed borrower, uint256 amount, uint256 remaining);
    event LoanCompleted(string indexed loanId);

    modifier onlyLender() {
        require(authorizedLenders[msg.sender], "RBAC: caller is not an authorized lender");
        _;
    }

    function approveLoan(string calldata loanId, uint256 amount, uint256 rateBps, uint256 tenure) external onlyLender {
        LoanRecord storage l = loans[loanId];
        require(l.status == Status.Pending, "Invalid transition: loan is not pending");
        require(amount > 0 && tenure >= 3, "Invalid loan terms");
        l.lender = msg.sender;
        l.approvedAmount = amount;
        l.interestRateBps = rateBps;
        l.tenureMonths = tenure;
        l.status = Status.Approved;
        emit LoanApproved(loanId, msg.sender, amount);
    }

    function disburseLoan(string calldata loanId) external onlyLender {
        LoanRecord storage l = loans[loanId];
        require(l.status == Status.Approved, "Invalid transition: loan must be approved first");
        l.status = Status.Disbursed;
        emit LoanDisbursed(loanId, l.borrower, l.approvedAmount);
    }

    function recordRepayment(string calldata loanId, uint256 paymentAmount) external {
        LoanRecord storage l = loans[loanId];
        require(msg.sender == l.borrower, "RBAC: caller is not the loan borrower");
        require(l.status == Status.Disbursed || l.status == Status.Repaying, "Loan not active for repayment");
        uint256 remaining = l.totalRepayable - l.amountRepaid;
        require(paymentAmount > 0 && paymentAmount <= remaining, "Repayment exceeds remaining balance");
        l.amountRepaid += paymentAmount;
        if (l.amountRepaid == l.totalRepayable) {
            l.status = Status.Completed;
            emit LoanCompleted(loanId);
        } else {
            l.status = Status.Repaying;
        }
        emit RepaymentRecorded(loanId, msg.sender, paymentAmount, l.totalRepayable - l.amountRepaid);
    }
}`;
