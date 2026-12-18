import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  FileText,
  LayoutDashboard,
  Loader2,
  PenTool,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import type {
  EmploymentType,
  Loan,
  LoanEvent,
  NotificationItem,
  PublicUser,
  RepaymentHistory,
  RepaymentMethod,
} from '../types.ts';
import {
  apiRequest,
  formatDateOnly,
  formatDateTime,
  formatEmploymentLabel,
  formatHistoryLabel,
  formatINR,
  formatStatusLabel,
  riskTextColor,
  shortHash,
  statusTextColor,
} from '../lib/format.ts';
import {
  AiAssessmentPanel,
  IpfsDocumentModal,
  LedgerChainPanel,
  SmartContractModal,
} from './SharedInspectors.tsx';
import { RepaymentCheckout } from './RepaymentCheckout.tsx';
import { ProfileAndDirectoryPanel } from './ProfileAndDirectoryPanel.tsx';
import { SignaturePad } from './SignaturePad.tsx';
import { type NavItem, WorkspaceShell } from './WorkspaceShell.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';

interface BorrowerDashboardProps {
  user: PublicUser;
  token: string;
  onUserUpdated: (updated: PublicUser) => void;
  onSignOut: () => void;
}

export const BorrowerDashboard: React.FC<BorrowerDashboardProps> = ({
  user,
  token,
  onUserUpdated,
  onSignOut,
}) => {
  const { t } = useI18n();

  const navItems: NavItem[] = [
    { id: 'overview', label: t('tab.overview'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'apply', label: t('tab.apply'), icon: <FilePlus2 className="w-4 h-4" /> },
    { id: 'assessment', label: t('tab.assessment'), icon: <Sparkles className="w-4 h-4" /> },
    { id: 'loans', label: t('tab.loans'), icon: <Wallet className="w-4 h-4" /> },
    { id: 'repayments', label: t('tab.repayments'), icon: <CreditCard className="w-4 h-4" /> },
    { id: 'documents', label: t('tab.documents'), icon: <FileText className="w-4 h-4" /> },
    { id: 'transactions', label: t('tab.transactions'), icon: <Activity className="w-4 h-4" /> },
    { id: 'verification', label: t('tab.verification'), icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'profile', label: t('tab.profile'), icon: <UserIcon className="w-4 h-4" /> },
  ];
  const [activeTab, setActiveTab] = useState('overview');
  const [loans, setLoans] = useState<Loan[]>([]);
  const [events, setEvents] = useState<LoanEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modals
  const [inspectCid, setInspectCid] = useState<string | null>(null);
  const [showContractForLoan, setShowContractForLoan] = useState<Loan | null>(null);

  // Apply Form State
  const [borrowerPhone, setBorrowerPhone] = useState(user.phone ?? '');
  const [borrowerAddress, setBorrowerAddress] = useState(user.address ?? '');
  const [targetLenderId, setTargetLenderId] = useState('');
  const [availableLenders, setAvailableLenders] = useState<PublicUser[]>([]);
  const [monthlyIncome, setMonthlyIncome] = useState('85000');
  const [existingDebt, setExistingDebt] = useState('8000');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('salaried');
  const [repaymentHistory, setRepaymentHistory] = useState<RepaymentHistory>('good');
  const [requestedAmount, setRequestedAmount] = useState('150000');
  const [tenureMonths, setTenureMonths] = useState('18');
  const [loanPurpose, setLoanPurpose] = useState('');
  const [uploadedDocs, setUploadedDocs] = useState<
    Array<{
      documentType: 'Identity Proof' | 'Income Proof' | 'Borrower Signature' | 'Supporting Document';
      filename: string;
      mimeType: string;
      base64Data: string;
      sizeBytes: number;
      demoSignature?: string;
      verificationToken?: string;
      verifiedLabel?: string;
    }>
  >([]);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [verifyingSlot, setVerifyingSlot] = useState<string | null>(null);
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [submittingLoan, setSubmittingLoan] = useState(false);
  const [applySuccessMsg, setApplySuccessMsg] = useState<string | null>(null);
  const [docValidationAttempted, setDocValidationAttempted] = useState(false);

  // Repayment State
  const [payingLoanId, setPayingLoanId] = useState<string | null>(null);
  const [repayFeedback, setRepayFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!borrowerPhone && user.phone) setBorrowerPhone(user.phone);
    if (!borrowerAddress && user.address) setBorrowerAddress(user.address);
  }, [user.phone, user.address]);

  const loadWorkspaceData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [loansRes, eventsRes, notifRes, lendersRes] = await Promise.all([
        apiRequest<{ loans: Loan[] }>('/api/loans', { token }),
        apiRequest<{ events: LoanEvent[] }>('/api/events', { token }),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications', { token }),
        apiRequest<{ lenders: PublicUser[] }>('/api/lenders', { token }),
      ]);
      setLoans(loansRes.loans);
      setEvents(eventsRes.events);
      setNotifications(notifRes.notifications);
      setAvailableLenders(lendersRes.lenders);
      if (loansRes.loans.length > 0 && !selectedLoanId) {
        setSelectedLoanId(loansRes.loans[0].loanId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load borrower records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspaceData();
  }, [token]);

  const handleMarkNotificationRead = async (id: string) => {
    await apiRequest('/api/notifications/' + id + '/read', { method: 'POST', token });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const selectedLoan = loans.find((l) => l.loanId === selectedLoanId) ?? loans[0] ?? null;

  // Derived metrics
  const totalApplications = loans.length;
  const pendingCount = loans.filter((l) => l.status === 'pending' || l.status === 'under_review').length;
  const approvedCount = loans.filter((l) => ['approved', 'disbursed', 'repaying', 'completed'].includes(l.status)).length;
  const rejectedCount = loans.filter((l) => l.status === 'rejected').length;
  const activeLoans = loans.filter((l) => l.status === 'disbursed' || l.status === 'repaying');
  const totalBorrowed = loans
    .filter((l) => l.smartContract)
    .reduce((sum, l) => sum + (l.smartContract?.approvedAmount ?? 0), 0);

  const nextInstallmentInfo = activeLoans
    .map((loan) => {
      const next = loan.installments.find((i) => i.status !== 'paid');
      return next ? { loan, installment: next } : null;
    })
    .filter((x): x is { loan: Loan; installment: Loan['installments'][number] } => x !== null)[0];

  const handleFileAttach = async (
    docType: 'Identity Proof' | 'Income Proof' | 'Borrower Signature' | 'Supporting Document',
    file: File | null
  ) => {
    if (!file) return;
    setError(null);
    setSlotErrors((prev) => {
      const next = { ...prev };
      delete next[docType];
      return next;
    });

    const allowed =
      docType === 'Identity Proof' || docType === 'Borrower Signature'
        ? ['application/pdf', 'image/png', 'image/jpeg']
        : ['application/pdf', 'image/png', 'image/jpeg', 'text/plain'];
    const lowerName = file.name.toLowerCase();
    const inferredMime =
      file.type ||
      (lowerName.endsWith('.pdf')
        ? 'application/pdf'
        : lowerName.endsWith('.png')
        ? 'image/png'
        : lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
        ? 'image/jpeg'
        : lowerName.endsWith('.txt')
        ? 'text/plain'
        : '');

    if (!allowed.includes(inferredMime)) {
      const msg =
        docType === 'Identity Proof'
          ? 'Identity Proof requires an Aadhaar Card PDF, PNG, or JPG image.'
          : docType === 'Borrower Signature'
          ? 'Borrower Signature requires a PDF, PNG, or JPG image (or use the Draw pad).'
          : 'Unsupported file format. Please upload PDF, PNG, JPG, or TXT.';
      setSlotErrors((prev) => ({ ...prev, [docType]: msg }));
      setError(msg);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      const msg = 'File size must be 2 MB or smaller.';
      setSlotErrors((prev) => ({ ...prev, [docType]: msg }));
      setError(msg);
      return;
    }

    let base64 = '';
    try {
      base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const encoded = result.includes(',') ? result.split(',')[1] : '';
          if (!encoded) {
            reject(new Error('Could not read file contents.'));
            return;
          }
          resolve(encoded);
        };
        reader.onerror = () => reject(new Error('Could not read file contents.'));
        reader.readAsDataURL(file);
      });
    } catch (readErr) {
      const msg = readErr instanceof Error ? readErr.message : 'Could not read file contents.';
      setSlotErrors((prev) => ({ ...prev, [docType]: msg }));
      setError(msg);
      return;
    }

    setVerifyingSlot(docType);
    try {
      const verification = await apiRequest<{
        valid: boolean;
        detectedDocumentType: string;
        confidence: string;
        reason: string;
        verificationToken?: string;
      }>('/api/documents/verify', {
        method: 'POST',
        token,
        body: {
          documentType: docType,
          filename: file.name,
          mimeType: inferredMime,
          base64Data: base64,
        },
      });

      if (!verification.valid) {
        setUploadedDocs((prev) => prev.filter((d) => d.documentType !== docType));
        const rejectMsg = `${verification.reason} (Detected: ${verification.detectedDocumentType})`;
        setSlotErrors((prev) => ({ ...prev, [docType]: rejectMsg }));
        setError(`${docType} rejected: ${rejectMsg}`);
        return;
      }

      setUploadedDocs((prev) => [
        ...prev.filter((d) => d.documentType !== docType),
        {
          documentType: docType,
          filename: file.name,
          mimeType: inferredMime,
          base64Data: base64,
          sizeBytes: file.size,
          verificationToken: verification.verificationToken,
          verifiedLabel: verification.detectedDocumentType,
        },
      ]);
      if (docType === 'Borrower Signature') {
        setShowSignaturePad(false);
      }
    } catch (err) {
      setUploadedDocs((prev) => prev.filter((d) => d.documentType !== docType));
      const msg = err instanceof Error ? err.message : 'Document verification failed.';
      setSlotErrors((prev) => ({ ...prev, [docType]: msg }));
      setError(msg);
    } finally {
      setVerifyingSlot((current) => (current === docType ? null : current));
    }
  };

  const attachSampleDemoDocs = async () => {
    setError(null);
    setSlotErrors({});
    setVerifyingSlot('demo');
    try {
      const res = await apiRequest<{
        documents: Array<{
          documentType: 'Identity Proof' | 'Income Proof' | 'Borrower Signature';
          filename: string;
          mimeType: string;
          base64Data: string;
          sizeBytes: number;
          demoSignature: string;
          verifiedLabel: string;
        }>;
      }>('/api/documents/demo-pack', {
        method: 'POST',
        token,
        body: {
          monthlyIncome: Number(monthlyIncome),
          employmentType,
        },
      });
      setUploadedDocs(res.documents);
      setShowSignaturePad(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach sample demo documents.');
    } finally {
      setVerifyingSlot(null);
    }
  };

  const hasIdentityDoc = uploadedDocs.some((d) => d.documentType === 'Identity Proof');
  const hasIncomeDoc = uploadedDocs.some((d) => d.documentType === 'Income Proof');
  const hasSignatureDoc = uploadedDocs.some((d) => d.documentType === 'Borrower Signature');
  const hasRequiredDocs = hasIdentityDoc && hasIncomeDoc && hasSignatureDoc;

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setApplySuccessMsg(null);
    setDocValidationAttempted(true);

    const digitsOnly = borrowerPhone.replace(/\D/g, '');
    if (digitsOnly.length < 10 || digitsOnly.length > 15) {
      setError('Please enter a valid 10–15 digit phone number so lenders can reach you.');
      return;
    }
    if (borrowerAddress.trim().length < 8) {
      setError('Please enter your complete residential address (at least 8 characters).');
      return;
    }
    if (!hasRequiredDocs) {
      setError(t('docUpload.missingError'));
      return;
    }

    setSubmittingLoan(true);
    try {
      const res = await apiRequest<{ loan: Loan; user?: PublicUser }>('/api/loans', {
        method: 'POST',
        token,
        body: {
          borrowerPhone: borrowerPhone.trim(),
          borrowerAddress: borrowerAddress.trim(),
          ...(targetLenderId ? { targetLenderId } : {}),
          monthlyIncome: Number(monthlyIncome),
          existingMonthlyDebt: Number(existingDebt),
          employmentType,
          repaymentHistory,
          requestedAmount: Number(requestedAmount),
          tenureMonths: Number(tenureMonths),
          loanPurpose,
          uploadedDocuments: uploadedDocs,
        },
      });
      if (res.user) {
        onUserUpdated(res.user);
      }
      setLoanPurpose('');
      setUploadedDocs([]);
      setSlotErrors({});
      setDocValidationAttempted(false);
      await loadWorkspaceData();
      setSelectedLoanId(res.loan.loanId);
      setApplySuccessMsg(
        `Application ${res.loan.loanId} submitted with ${res.loan.documents.length} IPFS document(s). AI Credit Risk Score: ${res.loan.aiAssessment.riskScore}/100 (${res.loan.aiAssessment.riskCategory} Risk).`
      );
      setActiveTab('assessment');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit loan application.');
    } finally {
      setSubmittingLoan(false);
    }
  };

  const handleDemoRepayment = async ({
    loan,
    amount,
    paymentMethod = 'wallet',
    upiId,
  }: {
    loan: Loan;
    amount?: number;
    paymentMethod?: RepaymentMethod;
    upiId?: string;
  }) => {
    setError(null);
    setRepayFeedback(null);
    setPayingLoanId(loan.loanId);
    try {
      const res = await apiRequest<{ loan: Loan; upiRef?: string }>(
        `/api/loans/${loan.loanId}/repay`,
        {
          method: 'POST',
          token,
          body: {
            ...(amount ? { amount } : {}),
            paymentMethod,
            ...(upiId ? { upiId } : {}),
          },
        }
      );
      await loadWorkspaceData();
      setSelectedLoanId(res.loan.loanId);
      const methodLabel =
        paymentMethod === 'upi_phonepe'
          ? 'PhonePe UPI'
          : paymentMethod === 'upi_gpay'
          ? 'Google Pay UPI'
          : paymentMethod === 'upi_id'
          ? 'UPI'
          : 'Smart Contract Wallet';
      setRepayFeedback(
        res.loan.status === 'completed'
          ? `Final installment confirmed via ${methodLabel}${res.upiRef ? ` (UTR ${res.upiRef})` : ''}. Loan ${res.loan.loanId} is now Completed on the smart contract.`
          : `Repayment recorded via ${methodLabel}${res.upiRef ? ` (UTR ${res.upiRef})` : ''} for ${res.loan.loanId}. Remaining balance: ${formatINR(
              res.loan.smartContract?.remainingBalance ?? 0
            )}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Repayment failed.');
    } finally {
      setPayingLoanId(null);
    }
  };

  const allDocuments = loans.flatMap((l) => l.documents);
  const filteredLoans =
    statusFilter === 'all' ? loans : loans.filter((l) => l.status === statusFilter);

  const selectedLoanEvents = selectedLoan
    ? events
        .filter((e) => e.loanId === selectedLoan.loanId)
        .sort((a, b) => a.sequence - b.sequence)
    : [];

  return (
    <WorkspaceShell
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={handleMarkNotificationRead}
      onSignOut={onSignOut}
      primaryAction={
        <button
          type="button"
          onClick={() => setActiveTab('apply')}
          className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('tab.apply')}
        </button>
      }
    >
      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {applySuccessMsg && (
        <div className="mb-6 p-4 bg-teal-50 border border-teal-200 rounded-xl text-sm text-teal-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0" />
            <span>{applySuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setApplySuccessMsg(null)}
            className="text-xs font-semibold text-teal-800 underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    {t('borrower.welcome')}, {user.name}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {t('borrower.welcomeSub')}
                  </p>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-6 bg-white border border-violet-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-violet-100 shadow-xs">
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.applications')}</p>
                  <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {totalApplications}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.pendingReview')}</p>
                  <p className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-1">
                    {pendingCount}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.approved')}</p>
                  <p className="font-display text-2xl font-bold text-teal-700 tabular-nums mt-1">
                    {approvedCount}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.rejected')}</p>
                  <p className="font-display text-2xl font-bold text-red-700 tabular-nums mt-1">
                    {rejectedCount}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.activeLoans')}</p>
                  <p className="font-display text-2xl font-bold text-violet-700 tabular-nums mt-1">
                    {activeLoans.length}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.totalBorrowed')}</p>
                  <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {formatINR(totalBorrowed)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Upcoming Repayment */}
                <div className="lg:col-span-5 bg-white border border-violet-200 rounded-xl p-6 flex flex-col justify-between space-y-5 shadow-xs">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-violet-700">{t('borrower.upcomingRepayment')}</p>
                    {nextInstallmentInfo ? (
                      <>
                        <div className="flex items-baseline justify-between">
                          <h2 className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                            {formatINR(nextInstallmentInfo.installment.amount)}
                          </h2>
                          <span className="text-xs font-mono text-slate-500">
                            {nextInstallmentInfo.loan.loanId} · Installment #
                            {nextInstallmentInfo.installment.installmentNumber}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Due {formatDateOnly(nextInstallmentInfo.installment.dueDate)} · Remaining
                          balance{' '}
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {formatINR(nextInstallmentInfo.loan.smartContract?.remainingBalance ?? 0)}
                          </span>
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-600">
                        No active installments due right now. Submit an application or inspect your
                        completed loans.
                      </p>
                    )}
                  </div>

                  {nextInstallmentInfo && (
                    <div className="flex items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLoanId(nextInstallmentInfo.loan.loanId);
                          setActiveTab('repayments');
                        }}
                        className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-gradient-to-r from-purple-700 to-teal-600 hover:from-purple-800 hover:to-teal-700 rounded-lg transition-colors cursor-pointer"
                      >
                        {t('repay.payUpi')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLoanId(nextInstallmentInfo.loan.loanId);
                          setActiveTab('repayments');
                        }}
                        className="py-2.5 px-4 text-xs font-semibold text-violet-800 border border-violet-200 bg-violet-50/50 hover:bg-violet-100/60 rounded-lg transition-colors cursor-pointer"
                      >
                        {t('borrower.schedule')}
                      </button>
                    </div>
                  )}
                </div>

                {/* Recent Activities */}
                <div className="lg:col-span-7 bg-white border border-violet-200 rounded-xl p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-slate-900">
                      {t('borrower.recentActivity')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('transactions')}
                      className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                    >
                      {t('borrower.viewAllEvents')}
                    </button>
                  </div>

                  {events.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6">
                      No blockchain events recorded yet. Submit a loan application to start.
                    </p>
                  ) : (
                    <div className="divide-y divide-violet-100">
                      {events.slice(0, 5).map((ev) => (
                        <div key={ev.eventId} className="py-3 flex items-center justify-between gap-4 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {ev.loanId} · {ev.eventType.replace(/_/g, ' ')}
                            </p>
                            <p className="text-slate-500 font-mono text-[11px] truncate">
                              Hash {shortHash(ev.eventHash, 10, 6)} · Block #{ev.blockNumber}
                            </p>
                          </div>
                          <span className="text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                            {formatDateTime(ev.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. APPLY FOR LOAN */}
          {activeTab === 'apply' && (
            <div className="max-w-4xl bg-white border border-purple-200/80 rounded-xl overflow-hidden shadow-xs">
              <div className="h-1.5 w-full bg-gradient-to-r from-teal-600 via-teal-500 to-purple-600" />
              <div className="px-8 py-6 bg-gradient-to-r from-teal-50/70 via-white to-purple-50/70 border-b border-purple-100">
                <p className="text-xs font-semibold text-purple-700">{t('borrower.applyKicker')}</p>
                <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
                  {t('borrower.applyTitle')}
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  {t('borrower.applySub')}
                </p>
              </div>

              <form onSubmit={handleApplySubmit} className="p-8 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Applicant Name
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={user.name}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Applicant Email
                    </label>
                    <input
                      type="email"
                      readOnly
                      value={user.email}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Phone Number <span className="text-violet-700">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={borrowerPhone}
                      onChange={(e) => setBorrowerPhone(e.target.value)}
                      placeholder="e.g. +91 98765 43210"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Target Lender (Optional)
                    </label>
                    <select
                      value={targetLenderId}
                      onChange={(e) => setTargetLenderId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    >
                      <option value="">Open Marketplace (Any Verified Lender)</option>
                      {availableLenders.map((lender) => (
                        <option key={lender.id} value={lender.id}>
                          {lender.name}
                          {lender.organization ? ` (${lender.organization})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Residential Address <span className="text-violet-700">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    maxLength={240}
                    value={borrowerAddress}
                    onChange={(e) => setBorrowerAddress(e.target.value)}
                    placeholder="House/Flat No., Street, Locality, City, State & PIN Code"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Monthly Income (INR)
                    </label>
                    <input
                      type="number"
                      min={5000}
                      required
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Existing Monthly Debt / EMIs (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={existingDebt}
                      onChange={(e) => setExistingDebt(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Employment Type
                    </label>
                    <select
                      value={employmentType}
                      onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    >
                      <option value="salaried">Salaried</option>
                      <option value="business_owner">Business Owner</option>
                      <option value="self_employed">Self-Employed</option>
                      <option value="freelancer">Freelancer</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Prior Repayment History
                    </label>
                    <select
                      value={repaymentHistory}
                      onChange={(e) => setRepaymentHistory(e.target.value as RepaymentHistory)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    >
                      <option value="excellent">Excellent</option>
                      <option value="good">Good</option>
                      <option value="average">Average</option>
                      <option value="no_history">No Prior History</option>
                      <option value="poor">Poor</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Requested Loan Amount (INR)
                    </label>
                    <input
                      type="number"
                      min={10000}
                      max={5000000}
                      required
                      value={requestedAmount}
                      onChange={(e) => setRequestedAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Loan Tenure (Months: 3–60)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      required
                      value={tenureMonths}
                      onChange={(e) => setTenureMonths(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Loan Purpose
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={140}
                    value={loanPurpose}
                    onChange={(e) => setLoanPurpose(e.target.value)}
                    placeholder="e.g. Small Business Inventory, Medical Expense, Technical Education"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-teal-600"
                  />
                </div>

                {/* Borrower KYC & Income Document Upload (IPFS) */}
                <div className="pt-4 border-t border-violet-100 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {t('docUpload.title')}{' '}
                        <span className="text-xs font-semibold text-violet-700">
                          ({t('docUpload.required')})
                        </span>
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 max-w-xl">{t('docUpload.subtitle')}</p>
                    </div>
                    <button
                      type="button"
                      disabled={verifyingSlot !== null}
                      onClick={() => {
                        void attachSampleDemoDocs();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t('docUpload.attachDemo')}
                    </button>
                  </div>

                  {docValidationAttempted && !hasRequiredDocs && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-800">
                      {t('docUpload.missingError')}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(
                      [
                        { type: 'Identity Proof', label: t('docUpload.idProof'), required: true },
                        { type: 'Income Proof', label: t('docUpload.incomeProof'), required: true },
                        { type: 'Borrower Signature', label: t('docUpload.signature'), required: true },
                        { type: 'Supporting Document', label: t('docUpload.extraProof'), required: false },
                      ] as const
                    ).map((slot) => {
                      const attached = uploadedDocs.find((d) => d.documentType === slot.type);
                      const slotError = slotErrors[slot.type];
                      const isVerifying = verifyingSlot === slot.type;
                      const isMissingRequired =
                        docValidationAttempted && slot.required && !attached;
                      return (
                        <div
                          key={slot.type}
                          className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                            slotError || isMissingRequired
                              ? 'border-red-400 bg-red-50/70'
                              : attached
                              ? 'border-teal-400 bg-teal-50/50'
                              : 'border-violet-200 bg-violet-50/30'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900">{slot.label}</p>
                              {slot.required && !attached && !slotError && (
                                <span className="text-[11px] font-semibold text-violet-700 shrink-0">
                                  {t('docUpload.required')}
                                </span>
                              )}
                            </div>

                            {isVerifying ? (
                              <p className="text-[11px] text-violet-700 font-semibold flex items-center gap-1.5">
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                <span>{t('docUpload.verifying')}</span>
                              </p>
                            ) : attached ? (
                              <div className="space-y-1">
                                <p className="text-[11px] text-teal-800 font-mono truncate">
                                  {attached.filename} ({Math.max(1, Math.round(attached.sizeBytes / 1024))} KB)
                                </p>
                                <p className="text-[11px] font-semibold text-teal-700 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {t('docUpload.verified')}
                                    {attached.verifiedLabel ? ` · ${attached.verifiedLabel}` : ''}
                                  </span>
                                </p>
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-500">
                                {slot.type === 'Identity Proof'
                                  ? 'Aadhaar Card PDF, PNG, or JPG only'
                                  : slot.type === 'Borrower Signature'
                                  ? 'Upload signature image/PDF or draw directly below'
                                  : 'PDF, PNG, JPG, TXT (max 2 MB)'}
                              </p>
                            )}

                            {slotError && (
                              <div className="flex items-start gap-1.5 text-[11px] font-medium text-red-700 bg-white/80 border border-red-200 rounded-lg p-2">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{slotError}</span>
                              </div>
                            )}

                            {slot.type === 'Borrower Signature' && showSignaturePad && !isVerifying && (
                              <SignaturePad
                                disabled={verifyingSlot !== null}
                                onSaveSignature={(file) => {
                                  void handleFileAttach('Borrower Signature', file);
                                }}
                              />
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <label
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-white border border-teal-300 hover:bg-teal-50 rounded-lg ${
                                  verifyingSlot !== null ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                                }`}
                              >
                                {isVerifying ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>{attached ? t('docUpload.attached') : 'Upload'}</span>
                                <input
                                  type="file"
                                  disabled={verifyingSlot !== null}
                                  accept={
                                    slot.type === 'Identity Proof' || slot.type === 'Borrower Signature'
                                      ? '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'
                                      : '.pdf,.png,.jpg,.jpeg,.txt,application/pdf,image/png,image/jpeg,text/plain'
                                  }
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] ?? null;
                                    void handleFileAttach(slot.type, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              {slot.type === 'Borrower Signature' && (
                                <button
                                  type="button"
                                  disabled={verifyingSlot !== null}
                                  onClick={() => setShowSignaturePad((prev) => !prev)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-800 bg-white border border-violet-300 hover:bg-violet-50 disabled:opacity-60 rounded-lg cursor-pointer"
                                >
                                  <PenTool className="w-3.5 h-3.5" />
                                  <span>{showSignaturePad ? 'Hide Pad' : 'Draw Signature'}</span>
                                </button>
                              )}
                            </div>

                            {attached && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUploadedDocs((prev) =>
                                    prev.filter((d) => d.documentType !== slot.type)
                                  );
                                  setSlotErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[slot.type];
                                    return next;
                                  });
                                }}
                                aria-label={t('docUpload.remove')}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-violet-100 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs text-slate-500">
                    Note: Verified Aadhaar Card, Income Proof, and Borrower Signature are required before scoring &amp; submission.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingLoan || verifyingSlot !== null}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {submittingLoan ? t('borrower.submittingApp') : t('borrower.submitApp')}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 3. AI ASSESSMENT */}
          {activeTab === 'assessment' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    AI Credit Risk Assessment
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Inspect how our trained Logistic Regression model scored each of your applications.
                  </p>
                </div>
                {loans.length > 0 && (
                  <select
                    value={selectedLoan?.loanId ?? ''}
                    onChange={(e) => setSelectedLoanId(e.target.value)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  >
                    {loans.map((l) => (
                      <option key={l.loanId} value={l.loanId}>
                        {l.loanId} — {formatINR(l.requestedAmount)} ({l.aiAssessment.riskCategory} Risk)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedLoan ? (
                <AiAssessmentPanel assessment={selectedLoan.aiAssessment} />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">You have not submitted any loan applications yet.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('apply')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg cursor-pointer"
                  >
                    Submit First Application
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 4. MY LOANS */}
          {activeTab === 'loans' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">{t('tab.loans')}</h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Full status tracking from submission to lender decision and smart-contract completion.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-violet-100/70 border border-violet-200 rounded-lg">
                  {['all', 'pending', 'approved', 'disbursed', 'repaying', 'completed', 'rejected'].map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          statusFilter === st ? 'bg-white text-violet-900 shadow-xs' : 'text-slate-600 hover:text-violet-800'
                        }`}
                      >
                        {st === 'all' ? t('common.all') : t(`status.${st}`)}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                {filteredLoans.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">
                    No loans match the selected filter.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-violet-100 bg-gradient-to-r from-teal-50/70 to-violet-50/70 text-xs font-semibold text-violet-900">
                          <th className="py-3 px-4">Loan ID</th>
                          <th className="py-3 px-4">Purpose</th>
                          <th className="py-3 px-4 text-right">Requested</th>
                          <th className="py-3 px-4 text-right">Approved</th>
                          <th className="py-3 px-4">AI Risk</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredLoans.map((loan) => (
                          <tr
                            key={loan.loanId}
                            className={`hover:bg-slate-50 ${
                              selectedLoan?.loanId === loan.loanId ? 'bg-teal-50/30' : ''
                            }`}
                          >
                            <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900">
                              {loan.loanId}
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 max-w-xs truncate">
                              {loan.loanPurpose}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-medium text-slate-900">
                              {formatINR(loan.requestedAmount)}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                              {loan.lenderDecision?.decision === 'approved'
                                ? formatINR(loan.lenderDecision.approvedAmount)
                                : '—'}
                            </td>
                            <td className={`py-3.5 px-4 text-xs font-semibold ${riskTextColor(loan.aiAssessment.riskCategory)}`}>
                              {loan.aiAssessment.riskScore}/100 · {t(`risk.${loan.aiAssessment.riskCategory}`)}
                            </td>
                            <td className={`py-3.5 px-4 text-xs font-semibold ${statusTextColor(loan.status)}`}>
                              {t(`status.${loan.status}`) || formatStatusLabel(loan.status)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedLoanId(loan.loanId)}
                                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                              >
                                {t('common.inspect')}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedLoan && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-xs font-mono text-slate-500">
                        {selectedLoan.loanId} · Applied {formatDateTime(selectedLoan.createdAt)}
                      </p>
                      <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        {selectedLoan.loanPurpose}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedLoan.smartContract && (
                        <button
                          type="button"
                          onClick={() => setShowContractForLoan(selectedLoan)}
                          className="px-3 py-1.5 text-xs font-semibold text-purple-700 border border-purple-200 bg-purple-50 hover:bg-purple-100 rounded-lg cursor-pointer"
                        >
                          View Smart Contract
                        </button>
                      )}
                      {selectedLoan.documents[0] && (
                        <button
                          type="button"
                          onClick={() => setInspectCid(selectedLoan.documents[0].cid)}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-700 border border-teal-200 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
                        >
                          View Agreement (IPFS)
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500">Monthly Income</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {formatINR(selectedLoan.monthlyIncome)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Employment</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {formatEmploymentLabel(selectedLoan.employmentType)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Repayment History</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {formatHistoryLabel(selectedLoan.repaymentHistory)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Requested Tenure</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {selectedLoan.tenureMonths} months
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Contact Phone</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {selectedLoan.borrowerPhone ?? user.phone ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Routing</p>
                      <p className="font-semibold text-violet-700 mt-0.5">
                        {selectedLoan.targetLenderName ?? 'Open Marketplace'}
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-slate-500">Residential Address</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {selectedLoan.borrowerAddress ?? user.address ?? '—'}
                      </p>
                    </div>
                  </div>

                  {selectedLoan.lenderDecision && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                      <p className="font-semibold text-slate-900">
                        Lender Decision ({selectedLoan.lenderDecision.lenderName}) ·{' '}
                        <span
                          className={
                            selectedLoan.lenderDecision.decision === 'approved'
                              ? 'text-teal-700'
                              : 'text-red-700'
                          }
                        >
                          {selectedLoan.lenderDecision.decision.toUpperCase()}
                        </span>
                      </p>
                      <p className="text-slate-600">{selectedLoan.lenderDecision.reason}</p>
                      {selectedLoan.lenderDecision.decision === 'approved' && (
                        <p className="text-slate-700 tabular-nums font-medium">
                          Terms: {formatINR(selectedLoan.lenderDecision.approvedAmount)} at{' '}
                          {selectedLoan.lenderDecision.interestRate}% APR over{' '}
                          {selectedLoan.lenderDecision.tenureMonths} months
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. REPAYMENTS */}
          {activeTab === 'repayments' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Repayment Management
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Execute simulated repayments validated by FinChainLoanEscrow smart-contract rules.
                  </p>
                </div>

                {loans.filter((l) => l.smartContract).length > 0 && (
                  <select
                    value={selectedLoan?.loanId ?? ''}
                    onChange={(e) => setSelectedLoanId(e.target.value)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  >
                    {loans
                      .filter((l) => l.smartContract)
                      .map((l) => (
                        <option key={l.loanId} value={l.loanId}>
                          {l.loanId} — {formatStatusLabel(l.status)}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              {repayFeedback && (
                <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl text-sm text-teal-900">
                  {repayFeedback}
                </div>
              )}

              {selectedLoan?.smartContract ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-4 bg-white border border-violet-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-violet-100 shadow-xs">
                    <div className="p-5">
                      <p className="text-xs text-slate-500">Total Repayable</p>
                      <p className="font-display text-xl font-bold text-slate-900 tabular-nums mt-1">
                        {formatINR(selectedLoan.smartContract.totalRepayable)}
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-slate-500">Amount Paid</p>
                      <p className="font-display text-xl font-bold text-teal-700 tabular-nums mt-1">
                        {formatINR(selectedLoan.smartContract.amountRepaid)}
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-slate-500">Remaining Balance</p>
                      <p className="font-display text-xl font-bold text-violet-700 tabular-nums mt-1">
                        {formatINR(selectedLoan.smartContract.remainingBalance)}
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-slate-500">Contract Status</p>
                      <p className="font-display text-base font-bold text-slate-900 mt-1">
                        {selectedLoan.smartContract.contractStatus}
                      </p>
                    </div>
                  </div>

                  {(selectedLoan.status === 'disbursed' || selectedLoan.status === 'repaying') && (
                    <RepaymentCheckout
                      loan={selectedLoan}
                      defaultEmail={user.email}
                      paying={payingLoanId === selectedLoan.loanId}
                      onSubmitRepayment={handleDemoRepayment}
                    />
                  )}

                  <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                    <div className="px-6 py-4 bg-gradient-to-r from-teal-50/60 to-violet-50/60 border-b border-violet-100">
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Installment Schedule ({selectedLoan.installments.length} installments)
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-violet-100 bg-violet-50/40 text-xs font-semibold text-violet-900">
                            <th className="py-3 px-4">#</th>
                            <th className="py-3 px-4">Due Date</th>
                            <th className="py-3 px-4 text-right">Amount</th>
                            <th className="py-3 px-4 text-right">Principal</th>
                            <th className="py-3 px-4 text-right">Interest</th>
                            <th className="py-3 px-4">Payment Rail / UTR</th>
                            <th className="py-3 px-4">Tx Hash</th>
                            <th className="py-3 px-4 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-violet-100/70 text-xs">
                          {selectedLoan.installments.map((inst) => (
                            <tr key={inst.installmentNumber} className="hover:bg-violet-50/30">
                              <td className="py-3 px-4 font-mono tabular-nums">{inst.installmentNumber}</td>
                              <td className="py-3 px-4 tabular-nums">{formatDateOnly(inst.dueDate)}</td>
                              <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                                {formatINR(inst.amount)}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                                {formatINR(inst.principalComponent)}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                                {formatINR(inst.interestComponent)}
                              </td>
                              <td className="py-3 px-4 text-slate-700">
                                {inst.status === 'paid' ? (
                                  inst.paymentMethod && inst.paymentMethod !== 'wallet' ? (
                                    <div>
                                      <span className="font-semibold text-purple-800">
                                        {inst.paymentMethod === 'upi_phonepe'
                                          ? 'PhonePe UPI'
                                          : inst.paymentMethod === 'upi_gpay'
                                          ? 'GPay UPI'
                                          : 'UPI'}
                                      </span>
                                      {inst.upiRef && (
                                        <p className="font-mono text-[10px] text-slate-500">
                                          {inst.upiId} · {inst.upiRef}
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-teal-800 font-medium">Contract Wallet</span>
                                  )
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-500">
                                {inst.txHash ? shortHash(inst.txHash, 8, 6) : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-semibold">
                                {inst.status === 'paid' ? (
                                  <span className="text-teal-700">Paid</span>
                                ) : (
                                  <span className="text-amber-700">Upcoming</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600">
                  Selected loan does not have an active smart contract schedule yet. Select an approved,
                  disbursed, or completed loan above.
                </div>
              )}
            </div>
          )}

          {/* 6. DOCUMENTS (IPFS) */}
          {activeTab === 'documents' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Decentralized Loan Documents (IPFS)
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Retrieve generated loan agreements by Content Identifier (CIDv1) and verify SHA-256 integrity.
                </p>
              </div>

              <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                {allDocuments.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">
                    Loan agreements are generated and pinned to IPFS once a lender approves your application.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-violet-100 bg-gradient-to-r from-teal-50/70 to-violet-50/70 text-xs font-semibold text-violet-900">
                          <th className="py-3 px-4">Loan ID</th>
                          <th className="py-3 px-4">Filename</th>
                          <th className="py-3 px-4">IPFS CID</th>
                          <th className="py-3 px-4">Uploaded</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-violet-100/70 text-xs">
                        {allDocuments.map((doc) => (
                          <tr key={doc.id} className="hover:bg-violet-50/30">
                            <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                              {doc.loanId}
                            </td>
                            <td className="py-3.5 px-4 text-slate-800 font-medium">
                              {doc.filename}{' '}
                              <span className="text-violet-700 font-normal">· {doc.documentType}</span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-violet-700">
                              {shortHash(doc.cid, 14, 8)}
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 tabular-nums">
                              {formatDateTime(doc.uploadedAt)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectCid(doc.cid)}
                                className="px-3 py-1.5 text-xs font-semibold text-teal-800 border border-teal-200 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
                              >
                                {t('common.retrieveVerify')}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. TRANSACTIONS */}
          {activeTab === 'transactions' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Blockchain Transactions
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Every recorded lifecycle event across your loan applications.
                </p>
              </div>

              <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-violet-100 bg-gradient-to-r from-teal-50/70 to-violet-50/70 text-xs font-semibold text-violet-900">
                        <th className="py-3 px-4">Event ID</th>
                        <th className="py-3 px-4">Loan</th>
                        <th className="py-3 px-4">Event Type</th>
                        <th className="py-3 px-4">Transaction Hash</th>
                        <th className="py-3 px-4">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {events.map((ev) => (
                        <tr key={ev.eventId} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono text-slate-700">{ev.eventId}</td>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">{ev.loanId}</td>
                          <td className="py-3 px-4 text-slate-800 font-medium">
                            {ev.eventType.replace(/_/g, ' ')}
                          </td>
                          <td className="py-3 px-4 font-mono text-purple-700">
                            {shortHash(ev.txHash, 12, 8)}
                          </td>
                          <td className="py-3 px-4 text-slate-500 tabular-nums">
                            {formatDateTime(ev.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 8. VERIFICATION */}
          {activeTab === 'verification' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Self-Service Chain Verification
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Independently verify that your loan events and IPFS hashes remain unaltered.
                  </p>
                </div>
                {loans.length > 0 && (
                  <select
                    value={selectedLoan?.loanId ?? ''}
                    onChange={(e) => setSelectedLoanId(e.target.value)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  >
                    {loans.map((l) => (
                      <option key={l.loanId} value={l.loanId}>
                        {l.loanId} — {l.loanPurpose}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedLoan && (
                <LedgerChainPanel
                  loanId={selectedLoan.loanId}
                  events={selectedLoanEvents}
                  token={token}
                />
              )}
            </div>
          )}

          {/* 9. PROFILE */}
          {activeTab === 'profile' && (
            <ProfileAndDirectoryPanel user={user} token={token} onUserUpdated={onUserUpdated} />
          )}
        </>
      )}

      {inspectCid && (
        <IpfsDocumentModal cid={inspectCid} token={token} onClose={() => setInspectCid(null)} />
      )}
      {showContractForLoan && (
        <SmartContractModal
          contract={showContractForLoan.smartContract}
          onClose={() => setShowContractForLoan(null)}
        />
      )}
    </WorkspaceShell>
  );
};
