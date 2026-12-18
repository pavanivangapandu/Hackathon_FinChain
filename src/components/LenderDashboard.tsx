import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  CreditCard,
  FileText,
  LayoutDashboard,
  MapPin,
  Phone,
  Scale,
  Send,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import type { Loan, LoanEvent, NotificationItem, PublicUser } from '../types.ts';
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
import { type NavItem, WorkspaceShell } from './WorkspaceShell.tsx';
import { ProfileAndDirectoryPanel } from './ProfileAndDirectoryPanel.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';

interface LenderDashboardProps {
  user: PublicUser;
  token: string;
  onUserUpdated: (updated: PublicUser) => void;
  onSignOut: () => void;
}

export const LenderDashboard: React.FC<LenderDashboardProps> = ({
  user,
  token,
  onUserUpdated,
  onSignOut,
}) => {
  const { t } = useI18n();

  const navItems: NavItem[] = [
    { id: 'overview', label: t('tab.overview'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'applications', label: t('tab.applications'), icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'review', label: t('tab.review'), icon: <Scale className="w-4 h-4" /> },
    { id: 'contracts', label: t('tab.contracts'), icon: <Code2 className="w-4 h-4" /> },
    { id: 'repayments', label: t('tab.repaymentMonitoring'), icon: <CreditCard className="w-4 h-4" /> },
    { id: 'transactions', label: t('tab.transactionsDocs'), icon: <Activity className="w-4 h-4" /> },
    { id: 'profile', label: t('tab.profile'), icon: <UserIcon className="w-4 h-4" /> },
  ];
  const [activeTab, setActiveTab] = useState('overview');
  const [loans, setLoans] = useState<Loan[]>([]);
  const [events, setEvents] = useState<LoanEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Decision Form
  const [decisionChoice, setDecisionChoice] = useState<'approved' | 'rejected'>('approved');
  const [approvedAmount, setApprovedAmount] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [tenureMonths, setTenureMonths] = useState('');
  const [reason, setReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [disbursingLoanId, setDisbursingLoanId] = useState<string | null>(null);

  // Modals
  const [inspectCid, setInspectCid] = useState<string | null>(null);
  const [showContractLoan, setShowContractLoan] = useState<Loan | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [loansRes, eventsRes, notifRes] = await Promise.all([
        apiRequest<{ loans: Loan[] }>('/api/loans', { token }),
        apiRequest<{ events: LoanEvent[] }>('/api/events', { token }),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications', { token }),
      ]);
      setLoans(loansRes.loans);
      setEvents(eventsRes.events);
      setNotifications(notifRes.notifications);
      const firstPending = loansRes.loans.find((l) => l.status === 'pending');
      if (!selectedLoanId && (firstPending || loansRes.loans[0])) {
        setSelectedLoanId((firstPending ?? loansRes.loans[0]).loanId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lender workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const selectedLoan = loans.find((l) => l.loanId === selectedLoanId) ?? loans[0] ?? null;

  useEffect(() => {
    if (selectedLoan) {
      setApprovedAmount(String(Math.min(selectedLoan.requestedAmount, selectedLoan.aiAssessment.recommendedMaxAmount)));
      setInterestRate(String(selectedLoan.aiAssessment.suggestedInterestRate));
      setTenureMonths(String(selectedLoan.tenureMonths));
      setReason(
        selectedLoan.aiAssessment.riskCategory === 'High'
          ? 'Elevated default probability and debt-to-income ratio exceed institutional risk ceiling.'
          : 'Borrower cashflow and model risk score satisfy underwriting guidelines.'
      );
      setDecisionChoice(selectedLoan.aiAssessment.riskCategory === 'High' ? 'rejected' : 'approved');
    }
  }, [selectedLoan?.loanId]);

  const handleMarkNotificationRead = async (id: string) => {
    await apiRequest('/api/notifications/' + id + '/read', { method: 'POST', token });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleDecisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    setError(null);
    setFeedback(null);
    setSubmittingDecision(true);
    try {
      const res = await apiRequest<{ loan: Loan }>(`/api/loans/${selectedLoan.loanId}/decision`, {
        method: 'POST',
        token,
        body: {
          decision: decisionChoice,
          approvedAmount: Number(approvedAmount),
          interestRate: Number(interestRate),
          tenureMonths: Number(tenureMonths),
          reason,
        },
      });
      await loadData();
      setSelectedLoanId(res.loan.loanId);
      if (decisionChoice === 'approved') {
        setFeedback(
          `Loan ${res.loan.loanId} approved. Smart contract initialized and loan agreement pinned to IPFS.`
        );
        setActiveTab('contracts');
      } else {
        setFeedback(`Loan ${res.loan.loanId} rejected and recorded on the immutable ledger.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit lender decision.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleDisburse = async (loan: Loan) => {
    setError(null);
    setFeedback(null);
    setDisbursingLoanId(loan.loanId);
    try {
      await apiRequest(`/api/loans/${loan.loanId}/disburse`, { method: 'POST', token });
      await loadData();
      setFeedback(
        `Simulated disbursement for ${loan.loanId} (${formatINR(
          loan.smartContract?.approvedAmount ?? 0
        )}) confirmed on FinChain Sepolia Testnet.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disbursement failed.');
    } finally {
      setDisbursingLoanId(null);
    }
  };

  // KPIs
  const pendingLoans = loans.filter((l) => l.status === 'pending' || l.status === 'under_review');
  const approvedLoans = loans.filter((l) => ['approved', 'disbursed', 'repaying', 'completed'].includes(l.status));
  const rejectedLoans = loans.filter((l) => l.status === 'rejected');
  const activeLoans = loans.filter((l) => l.status === 'disbursed' || l.status === 'repaying');
  const totalApprovedAmount = approvedLoans.reduce(
    (sum, l) => sum + (l.lenderDecision?.approvedAmount ?? 0),
    0
  );
  const totalRepaymentsReceived = loans.reduce(
    (sum, l) => sum + (l.smartContract?.amountRepaid ?? 0),
    0
  );

  const filteredLoans = statusFilter === 'all' ? loans : loans.filter((l) => l.status === statusFilter);
  const selectedLoanEvents = selectedLoan
    ? events.filter((e) => e.loanId === selectedLoan.loanId).sort((a, b) => a.sequence - b.sequence)
    : [];
  const allDocuments = loans.flatMap((l) => l.documents);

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
          onClick={() => setActiveTab('review')}
          className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-violet-700 to-teal-600 hover:from-violet-800 hover:to-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('lender.reviewPending')} ({pendingLoans.length})
        </button>
      }
    >
      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {feedback && (
        <div className="mb-6 p-4 bg-purple-50 border border-purple-200 rounded-xl text-sm text-purple-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-purple-700 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold underline shrink-0 cursor-pointer">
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
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-violet-700">
                    {user.organization || 'Lender Portfolio'} · Isolated Underwriting Account
                  </p>
                  <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                    {user.name} — {t('lender.overviewTitle')}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {t('lender.overviewSub')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-6 bg-white border border-violet-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-violet-100 shadow-xs">
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('lender.totalReceived')}</p>
                  <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">{loans.length}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('lender.awaitingReview')}</p>
                  <p className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-1">{pendingLoans.length}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('lender.approvedLoans')}</p>
                  <p className="font-display text-2xl font-bold text-teal-700 tabular-nums mt-1">{approvedLoans.length}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('kpi.rejected')}</p>
                  <p className="font-display text-2xl font-bold text-red-700 tabular-nums mt-1">{rejectedLoans.length}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('lender.totalApproved')}</p>
                  <p className="font-display text-xl font-bold text-violet-700 tabular-nums mt-1">
                    {formatINR(totalApprovedAmount)}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('lender.repaymentsIn')}</p>
                  <p className="font-display text-xl font-bold text-teal-700 tabular-nums mt-1">
                    {formatINR(totalRepaymentsReceived)}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 bg-gradient-to-r from-teal-50/70 to-violet-50/70 border-b border-violet-100 flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Applications Awaiting Decision
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('applications')}
                    className="text-xs font-semibold text-violet-700 hover:underline cursor-pointer"
                  >
                    View all applications
                  </button>
                </div>
                {pendingLoans.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">
                    All submitted applications have been reviewed.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-violet-100 bg-violet-50/40 text-xs font-semibold text-violet-900">
                          <th className="py-3 px-4">Loan ID</th>
                          <th className="py-3 px-4">Borrower</th>
                          <th className="py-3 px-4 text-right">Requested</th>
                          <th className="py-3 px-4">AI Score & Category</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {pendingLoans.map((loan) => (
                          <tr key={loan.loanId} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900">
                              {loan.loanId}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-slate-900">{loan.borrowerName}</p>
                              <p className="text-xs text-slate-500">{loan.loanPurpose}</p>
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                              {formatINR(loan.requestedAmount)}
                            </td>
                            <td className={`py-3.5 px-4 text-xs font-semibold ${riskTextColor(loan.aiAssessment.riskCategory)}`}>
                              {loan.aiAssessment.riskScore}/100 · {loan.aiAssessment.riskCategory} Risk
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLoanId(loan.loanId);
                                  setActiveTab('review');
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 rounded-lg cursor-pointer"
                              >
                                Review & Decide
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

          {/* APPLICATIONS QUEUE */}
          {activeTab === 'applications' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    All Borrower Applications
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Click any application to inspect borrower financials and AI underwriting metrics.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {['all', 'pending', 'approved', 'disbursed', 'repaying', 'completed', 'rejected'].map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {st === 'all' ? t('common.all') : t(`status.${st}`)}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">Loan ID</th>
                        <th className="py-3 px-4">Borrower</th>
                        <th className="py-3 px-4 text-right">Monthly Income</th>
                        <th className="py-3 px-4 text-right">Requested</th>
                        <th className="py-3 px-4">AI Risk</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredLoans.map((loan) => (
                        <tr key={loan.loanId} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900">
                            {loan.loanId}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-slate-900">{loan.borrowerName}</p>
                            <p className="text-xs text-slate-500">{loan.borrowerEmail}</p>
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                            {formatINR(loan.monthlyIncome)}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                            {formatINR(loan.requestedAmount)}
                          </td>
                          <td className={`py-3.5 px-4 text-xs font-semibold ${riskTextColor(loan.aiAssessment.riskCategory)}`}>
                            {loan.aiAssessment.riskScore}/100 · {loan.aiAssessment.riskCategory}
                          </td>
                          <td className={`py-3.5 px-4 text-xs font-semibold ${statusTextColor(loan.status)}`}>
                            {formatStatusLabel(loan.status)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLoanId(loan.loanId);
                                setActiveTab('review');
                              }}
                              className="text-xs font-semibold text-purple-700 hover:underline cursor-pointer"
                            >
                              Open Review
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* RISK REVIEW & DECISIONS */}
          {activeTab === 'review' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    AI Risk Review & Lending Decision
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Review borrower financial profile alongside ML risk factors before issuing your decision.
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
                        {l.loanId} — {l.borrowerName} ({formatStatusLabel(l.status)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedLoan && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 space-y-6">
                    {/* Borrower Financial Profile */}
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                        <div className="space-y-1">
                          <p className="text-xs font-mono text-slate-500">
                            {selectedLoan.loanId}
                            {selectedLoan.targetLenderName
                              ? ` · Requested Lender: ${selectedLoan.targetLenderName}`
                              : ' · Open Marketplace'}
                          </p>
                          <h2 className="font-display text-lg font-bold text-slate-900">
                            {selectedLoan.borrowerName}
                          </h2>
                          <p className="text-xs text-slate-500">{selectedLoan.borrowerEmail}</p>
                          {(selectedLoan.borrowerPhone || selectedLoan.borrowerAddress) && (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600">
                              {selectedLoan.borrowerPhone && (
                                <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                                  <Phone className="w-3.5 h-3.5" />
                                  {selectedLoan.borrowerPhone}
                                </span>
                              )}
                              {selectedLoan.borrowerAddress && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-violet-700" />
                                  {selectedLoan.borrowerAddress}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <span className={`text-xs font-semibold ${statusTextColor(selectedLoan.status)}`}>
                          {formatStatusLabel(selectedLoan.status)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                        <div>
                          <p className="text-slate-500">Requested Amount</p>
                          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                            {formatINR(selectedLoan.requestedAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Monthly Income</p>
                          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                            {formatINR(selectedLoan.monthlyIncome)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Existing Monthly Debt</p>
                          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                            {formatINR(selectedLoan.existingMonthlyDebt)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Employment Type</p>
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
                      </div>

                      <p className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                        Purpose: <span className="font-medium text-slate-900">{selectedLoan.loanPurpose}</span>
                      </p>

                      {selectedLoan.documents.length > 0 && (
                        <div className="pt-3 border-t border-purple-100 space-y-2">
                          <p className="text-xs font-semibold text-purple-700">
                            Borrower Uploaded & IPFS Documents ({selectedLoan.documents.length})
                          </p>
                          <div className="divide-y divide-slate-100 border border-purple-100 rounded-lg bg-purple-50/20">
                            {selectedLoan.documents.map((doc) => (
                              <div
                                key={doc.id}
                                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-slate-900 truncate">
                                    {doc.documentType} · {doc.filename}
                                  </p>
                                  <p className="font-mono text-[11px] text-slate-500 truncate">
                                    CID: {shortHash(doc.cid, 12, 8)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setInspectCid(doc.cid)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-teal-700 bg-white border border-teal-200 hover:bg-teal-50 rounded-md shrink-0 cursor-pointer"
                                >
                                  {t('common.retrieveVerify')}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <AiAssessmentPanel assessment={selectedLoan.aiAssessment} />
                  </div>

                  {/* Decision Panel */}
                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                    <div className="border-b border-slate-100 pb-4">
                      <p className="text-xs font-semibold text-purple-700">Underwriting Decision</p>
                      <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        Approve or Reject Application
                      </h2>
                    </div>

                    {selectedLoan.status !== 'pending' && selectedLoan.status !== 'under_review' ? (
                      <div className="space-y-4">
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                          <p className="font-semibold text-slate-900">
                            Decision Already Recorded ({formatStatusLabel(selectedLoan.status)})
                          </p>
                          {selectedLoan.lenderDecision && (
                            <>
                              <p className="text-slate-600">{selectedLoan.lenderDecision.reason}</p>
                              {selectedLoan.lenderDecision.decision === 'approved' && (
                                <p className="font-medium text-slate-800 tabular-nums">
                                  Approved: {formatINR(selectedLoan.lenderDecision.approvedAmount)} at{' '}
                                  {selectedLoan.lenderDecision.interestRate}% APR for{' '}
                                  {selectedLoan.lenderDecision.tenureMonths} months
                                </p>
                              )}
                            </>
                          )}
                        </div>
                        {selectedLoan.status === 'approved' && (
                          <button
                            type="button"
                            disabled={disbursingLoanId === selectedLoan.loanId}
                            onClick={() => handleDisburse(selectedLoan)}
                            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                          >
                            {disbursingLoanId === selectedLoan.loanId
                              ? 'Disbursing…'
                              : 'Simulate Disbursement on Smart Contract'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <form onSubmit={handleDecisionSubmit} className="space-y-4">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDecisionChoice('approved')}
                            className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                              decisionChoice === 'approved'
                                ? 'border-teal-600 bg-teal-50 text-teal-800'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {t('lender.approveLoan')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDecisionChoice('rejected')}
                            className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                              decisionChoice === 'rejected'
                                ? 'border-red-600 bg-red-50 text-red-800'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <XCircle className="w-4 h-4" />
                            {t('lender.rejectLoan')}
                          </button>
                        </div>

                        {decisionChoice === 'approved' && (
                          <>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Approved Amount (INR)
                              </label>
                              <input
                                type="number"
                                required
                                min={10000}
                                value={approvedAmount}
                                onChange={(e) => setApprovedAmount(e.target.value)}
                                className="w-full px-3.5 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                  Interest Rate (% APR)
                                </label>
                                <input
                                  type="number"
                                  step="0.1"
                                  required
                                  min={4}
                                  max={36}
                                  value={interestRate}
                                  onChange={(e) => setInterestRate(e.target.value)}
                                  className="w-full px-3.5 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                  Tenure (Months)
                                </label>
                                <input
                                  type="number"
                                  required
                                  min={3}
                                  max={60}
                                  value={tenureMonths}
                                  onChange={(e) => setTenureMonths(e.target.value)}
                                  className="w-full px-3.5 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                                />
                              </div>
                            </div>
                          </>
                        )}

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Decision Reason (Recorded Permanently)
                          </label>
                          <textarea
                            required
                            minLength={5}
                            maxLength={300}
                            rows={3}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={submittingDecision}
                          className={`w-full py-2.5 px-4 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                            decisionChoice === 'approved'
                              ? 'bg-teal-600 hover:bg-teal-700'
                              : 'bg-red-600 hover:bg-red-700'
                          }`}
                        >
                          {submittingDecision
                            ? 'Executing Smart Contract…'
                            : decisionChoice === 'approved'
                            ? 'Approve & Anchor Agreement on IPFS'
                            : 'Record Rejection on Ledger'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CONTRACTS & DISBURSEMENT */}
          {activeTab === 'contracts' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Smart Contracts & Disbursement
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Simulate testnet disbursement for approved loans and inspect on-chain escrow states.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {approvedLoans.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">
                    No approved loans yet. Approve a pending application in Risk Review.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Loan ID</th>
                          <th className="py-3 px-4">Borrower</th>
                          <th className="py-3 px-4 text-right">Approved Principal</th>
                          <th className="py-3 px-4 text-right">APR / Tenure</th>
                          <th className="py-3 px-4">Contract State</th>
                          <th className="py-3 px-4">IPFS Agreement</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {approvedLoans.map((loan) => (
                          <tr key={loan.loanId} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">{loan.loanId}</td>
                            <td className="py-3.5 px-4 text-slate-800 font-medium">{loan.borrowerName}</td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                              {formatINR(loan.smartContract?.approvedAmount ?? 0)}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                              {loan.smartContract?.interestRate}% · {loan.smartContract?.tenureMonths}m
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-purple-700">
                              {loan.smartContract?.contractStatus ?? '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              {loan.documents[0] ? (
                                <button
                                  type="button"
                                  onClick={() => setInspectCid(loan.documents[0].cid)}
                                  className="font-mono text-teal-700 hover:underline cursor-pointer"
                                >
                                  {shortHash(loan.documents[0].cid, 10, 6)}
                                </button>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setShowContractLoan(loan)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                Contract
                              </button>
                              {loan.status === 'approved' && (
                                <button
                                  type="button"
                                  disabled={disbursingLoanId === loan.loanId}
                                  onClick={() => handleDisburse(loan)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  {disbursingLoanId === loan.loanId ? 'Disbursing…' : t('lender.simulateDisbursement')}
                                </button>
                              )}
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

          {/* REPAYMENT MONITORING */}
          {activeTab === 'repayments' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Portfolio Repayment Monitoring
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Track installment collection across active and completed loans.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6">
                {loans
                  .filter((l) => l.smartContract)
                  .map((loan) => {
                    const paidInstallments = loan.installments.filter((i) => i.status === 'paid');
                    const paidCount = paidInstallments.length;
                    const latestPaid = paidInstallments[paidInstallments.length - 1];
                    const nextDue = loan.installments.find((i) => i.status !== 'paid');
                    return (
                      <div key={loan.loanId} className="bg-white border border-violet-200 rounded-xl p-6 space-y-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-violet-100 pb-4">
                          <div>
                            <p className="text-xs font-mono text-slate-500">
                              {loan.loanId} · {loan.borrowerName}
                            </p>
                            <h2 className="font-display text-base font-bold text-slate-900">
                              {loan.loanPurpose}
                            </h2>
                          </div>
                          <span className={`text-xs font-semibold ${statusTextColor(loan.status)}`}>
                            {formatStatusLabel(loan.status)} · {paidCount}/{loan.installments.length} Paid
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                          <div>
                            <p className="text-slate-500">Total Repayable</p>
                            <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                              {formatINR(loan.smartContract!.totalRepayable)}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Collected</p>
                            <p className="font-semibold text-teal-700 tabular-nums mt-0.5">
                              {formatINR(loan.smartContract!.amountRepaid)}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Outstanding</p>
                            <p className="font-semibold text-violet-700 tabular-nums mt-0.5">
                              {formatINR(loan.smartContract!.remainingBalance)}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Next Scheduled Due</p>
                            <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                              {nextDue ? formatDateOnly(nextDue.dueDate) : 'Fully Settled'}
                            </p>
                          </div>
                        </div>

                        {latestPaid && (
                          <p className="text-[11px] text-slate-600 pt-2 border-t border-violet-100">
                            Latest settlement: Installment #{latestPaid.installmentNumber} via{' '}
                            <span className="font-semibold text-purple-800">
                              {latestPaid.paymentMethod === 'upi_phonepe'
                                ? `PhonePe UPI (${latestPaid.upiId ?? ''})`
                                : latestPaid.paymentMethod === 'upi_gpay'
                                ? `Google Pay UPI (${latestPaid.upiId ?? ''})`
                                : latestPaid.paymentMethod === 'upi_id'
                                ? `UPI (${latestPaid.upiId ?? ''})`
                                : 'Smart Contract Wallet'}
                            </span>
                            {latestPaid.upiRef ? ` · UTR ${latestPaid.upiRef}` : ''}
                          </p>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* TRANSACTIONS & DOCS */}
          {activeTab === 'transactions' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Transactions & IPFS Records
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Verify event chains and inspect IPFS agreement CIDs across portfolio loans.
                </p>
              </div>

              {selectedLoan && (
                <LedgerChainPanel
                  loanId={selectedLoan.loanId}
                  events={selectedLoanEvents}
                  token={token}
                />
              )}

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-purple-700" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Pinned Loan Agreements & Documents (IPFS)
                  </h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {allDocuments.map((doc) => (
                    <div key={doc.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {doc.loanId} · {doc.filename} ({doc.documentType})
                        </p>
                        <p className="font-mono text-slate-500 mt-0.5">{doc.cid}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectCid(doc.cid)}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-700 border border-teal-200 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
                      >
                        Retrieve & Verify
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PROFILE & CONTACT DIRECTORY */}
          {activeTab === 'profile' && (
            <ProfileAndDirectoryPanel
              user={user}
              token={token}
              onUserUpdated={onUserUpdated}
            />
          )}
        </>
      )}

      {inspectCid && (
        <IpfsDocumentModal cid={inspectCid} token={token} onClose={() => setInspectCid(null)} />
      )}
      {showContractLoan && (
        <SmartContractModal
          contract={showContractLoan.smartContract}
          onClose={() => setShowContractLoan(null)}
        />
      )}
    </WorkspaceShell>
  );
};
