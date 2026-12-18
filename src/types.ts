export type UserRole = 'borrower' | 'lender' | 'auditor';

export type LoanStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'disbursed'
  | 'repaying'
  | 'completed';

export type EmploymentType =
  | 'salaried'
  | 'self_employed'
  | 'business_owner'
  | 'freelancer';

export type RepaymentHistory =
  | 'excellent'
  | 'good'
  | 'average'
  | 'poor'
  | 'no_history';

export type RiskCategory = 'Low' | 'Medium' | 'High';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  walletAddress: string;
  organization?: string;
  phone?: string;
  address?: string;
  avatarDataUrl?: string;
  createdAt: string;
}

export interface RiskFactor {
  feature: string;
  valueLabel: string;
  impact: 'positive' | 'negative' | 'neutral';
  contribution: number;
  explanation: string;
}

export interface AiRiskAssessment {
  riskScore: number;
  defaultProbability: number;
  riskCategory: RiskCategory;
  recommendedMaxAmount: number;
  suggestedInterestRate: number;
  debtToIncomeRatio: number;
  estimatedMonthlyEmi: number;
  summary: string;
  factors: RiskFactor[];
  modelMetadata: {
    algorithm: string;
    datasetSize: number;
    holdoutAccuracy: number;
    rocAuc: number;
    evaluatedAt: string;
  };
}

export interface SmartContractState {
  contractAddress: string;
  network: string;
  chainId: number;
  contractStatus: 'Created' | 'Approved' | 'Rejected' | 'Disbursed' | 'Repaying' | 'Completed';
  approvedAmount: number;
  interestRate: number;
  tenureMonths: number;
  totalRepayable: number;
  amountRepaid: number;
  remainingBalance: number;
  lastTxHash: string;
  blockNumber: number;
}

export type RepaymentMethod = 'wallet' | 'upi_phonepe' | 'upi_gpay' | 'upi_id';

export interface RepaymentInstallment {
  installmentNumber: number;
  dueDate: string;
  amount: number;
  principalComponent: number;
  interestComponent: number;
  status: 'upcoming' | 'paid' | 'overdue';
  paidAt?: string;
  txHash?: string;
  paymentMethod?: RepaymentMethod;
  upiId?: string;
  upiRef?: string;
}

export interface IpfsDocument {
  id: string;
  loanId: string;
  filename: string;
  documentType:
    | 'Identity Proof'
    | 'Income Proof'
    | 'Borrower Signature'
    | 'Supporting Document'
    | 'Loan Agreement'
    | 'Repayment Receipt'
    | 'Audit Certificate';
  mimeType?: string;
  base64Data?: string;
  cid: string;
  contentHash: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
  content: string;
}

export interface LoanEvent {
  eventId: string;
  loanId: string;
  sequence: number;
  eventType:
    | 'APPLICATION_SUBMITTED'
    | 'BORROWER_DOCUMENTS_PINNED'
    | 'AI_ASSESSMENT_COMPLETED'
    | 'LENDER_DECISION_RECORDED'
    | 'SMART_CONTRACT_CREATED'
    | 'AGREEMENT_STORED_IPFS'
    | 'LOAN_DISBURSED'
    | 'REPAYMENT_RECEIVED'
    | 'LOAN_COMPLETED';
  actorId: string;
  actorRole: UserRole | 'system';
  actorName: string;
  timestamp: string;
  payload: Record<string, unknown>;
  txHash: string;
  blockNumber: number;
  previousHash: string;
  eventHash: string;
}

export interface Loan {
  loanId: string;
  borrowerId: string;
  borrowerName: string;
  borrowerEmail: string;
  borrowerPhone?: string;
  borrowerAddress?: string;
  targetLenderId?: string;
  targetLenderName?: string;
  monthlyIncome: number;
  existingMonthlyDebt: number;
  employmentType: EmploymentType;
  repaymentHistory: RepaymentHistory;
  requestedAmount: number;
  tenureMonths: number;
  loanPurpose: string;
  status: LoanStatus;
  createdAt: string;
  updatedAt: string;
  aiAssessment: AiRiskAssessment;
  lenderDecision?: {
    lenderId: string;
    lenderName: string;
    decision: 'approved' | 'rejected';
    approvedAmount: number;
    interestRate: number;
    tenureMonths: number;
    reason: string;
    decidedAt: string;
  };
  smartContract?: SmartContractState;
  installments: RepaymentInstallment[];
  documents: IpfsDocument[];
}

export interface NotificationItem {
  id: string;
  userId: string;
  loanId?: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
}

export interface EventVerificationStep {
  eventId: string;
  sequence: number;
  eventType: string;
  timestamp: string;
  storedPreviousHash: string;
  expectedPreviousHash: string;
  storedEventHash: string;
  recalculatedEventHash: string;
  previousLinkValid: boolean;
  payloadHashValid: boolean;
  isValid: boolean;
}

export interface DocumentVerificationCheck {
  documentId: string;
  filename: string;
  cid: string;
  storedContentHash: string;
  recalculatedContentHash: string;
  recalculatedCid: string;
  isValid: boolean;
}

export interface TamperVerificationResult {
  loanId: string;
  verifiedAt: string;
  overallStatus: 'VALID' | 'TAMPERED';
  totalEvents: number;
  validEvents: number;
  brokenAtSequence: number | null;
  tamperedReason: string | null;
  events: EventVerificationStep[];
  documents: DocumentVerificationCheck[];
}

export interface AuditReport {
  reportId: string;
  loanId: string;
  auditorId: string;
  auditorName: string;
  generatedAt: string;
  overallStatus: 'VALID' | 'TAMPERED';
  totalEventsChecked: number;
  documentsVerified: number;
  inconsistencies: string[];
  summary: string;
}
