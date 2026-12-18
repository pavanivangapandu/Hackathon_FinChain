import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import type {
  AuditReport,
  Loan,
  LoanEvent,
  NotificationItem,
  PublicUser,
  TamperVerificationResult,
} from '../types.ts';
import {
  apiRequest,
  formatDateTime,
  formatINR,
  formatStatusLabel,
  riskTextColor,
  shortHash,
  statusTextColor,
} from '../lib/format.ts';
import { IpfsDocumentModal } from './SharedInspectors.tsx';
import { type NavItem, WorkspaceShell } from './WorkspaceShell.tsx';
import { ProfileAndDirectoryPanel } from './ProfileAndDirectoryPanel.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';

interface AuditorDashboardProps {
  user: PublicUser;
  token: string;
  onUserUpdated: (updated: PublicUser) => void;
  onSignOut: () => void;
}

interface AuditOverviewPayload {
  totalLoanRecords: number;
  totalRecordedEvents: number;
  verifiedRecords: number;
  failedVerificationChecks: number;
  documentReferences: number;
  tamperedLoanIds: string[];
  verifications: TamperVerificationResult[];
}

export const AuditorDashboard: React.FC<AuditorDashboardProps> = ({
  user,
  token,
  onUserUpdated,
  onSignOut,
}) => {
  const { t } = useI18n();

  const navItems: NavItem[] = [
    { id: 'overview', label: t('tab.auditOverview'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'records', label: t('tab.loanRecords'), icon: <History className="w-4 h-4" /> },
    { id: 'verification', label: t('tab.blockchainVerify'), icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'documents', label: t('tab.docVerify'), icon: <FileCheck2 className="w-4 h-4" /> },
    { id: 'reports', label: t('tab.auditReports'), icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'profile', label: t('tab.profile'), icon: <UserIcon className="w-4 h-4" /> },
  ];
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState<AuditOverviewPayload | null>(null);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [events, setEvents] = useState<LoanEvent[]>([]);
  const [reports, setReports] = useState<AuditReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [activeVerification, setActiveVerification] = useState<TamperVerificationResult | null>(null);
  const [inspectCid, setInspectCid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAuditData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, loansRes, eventsRes, reportsRes, notifRes] = await Promise.all([
        apiRequest<AuditOverviewPayload>('/api/audit/overview', { token }),
        apiRequest<{ loans: Loan[] }>('/api/loans', { token }),
        apiRequest<{ events: LoanEvent[] }>('/api/events', { token }),
        apiRequest<{ reports: AuditReport[] }>('/api/audit/reports', { token }),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications', { token }),
      ]);
      setOverview(overviewRes);
      setLoans(loansRes.loans);
      setEvents(eventsRes.events);
      setReports(reportsRes.reports);
      setNotifications(notifRes.notifications);

      const targetId = selectedLoanId || loansRes.loans[0]?.loanId || '';
      if (targetId) {
        setSelectedLoanId(targetId);
        const matchedVerif = overviewRes.verifications.find((v) => v.loanId === targetId) ?? null;
        setActiveVerification(matchedVerif);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load auditor console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuditData();
  }, [token]);

  useEffect(() => {
    if (overview && selectedLoanId) {
      const matched = overview.verifications.find((v) => v.loanId === selectedLoanId) ?? null;
      setActiveVerification(matched);
    }
  }, [selectedLoanId, overview]);

  const handleMarkNotificationRead = async (id: string) => {
    await apiRequest('/api/notifications/' + id + '/read', { method: 'POST', token });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const runLiveVerification = async (loanId: string) => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiRequest<{ verification: TamperVerificationResult }>(
        `/api/loans/${loanId}/verify`,
        { token }
      );
      setActiveVerification(res.verification);
      setFeedback(
        res.verification.overallStatus === 'VALID'
          ? `Cryptographic audit passed for ${loanId}: all ${res.verification.totalEvents} SHA-256 links verified.`
          : `Tamper alert on ${loanId}: ${res.verification.tamperedReason}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSimulateTamper = async (loanId: string) => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiRequest<{ verification: TamperVerificationResult }>(
        '/api/audit/simulate-tamper',
        {
          method: 'POST',
          token,
          body: { loanId },
        }
      );
      await loadAuditData();
      setActiveVerification(res.verification);
      setFeedback(
        `Simulated tampering applied to ${loanId} Event #1. Recalculated SHA-256 hash immediately flagged the inconsistency.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tamper simulation failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreChain = async (loanId: string) => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiRequest<{ verification: TamperVerificationResult }>(
        '/api/audit/restore-chain',
        {
          method: 'POST',
          token,
          body: { loanId },
        }
      );
      await loadAuditData();
      setActiveVerification(res.verification);
      setFeedback(`Clean cryptographic ledger restored for ${loanId}. All hashes verified valid.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateReport = async (loanId: string) => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiRequest<{ report: AuditReport }>('/api/audit/reports', {
        method: 'POST',
        token,
        body: { loanId },
      });
      await loadAuditData();
      setFeedback(`Audit report ${res.report.reportId} generated for ${loanId} (${res.report.overallStatus}).`);
      setActiveTab('reports');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate audit report.');
    } finally {
      setBusyAction(false);
    }
  };

  const selectedLoan = loans.find((l) => l.loanId === selectedLoanId) ?? loans[0] ?? null;
  const selectedLoanEvents = selectedLoan
    ? events.filter((e) => e.loanId === selectedLoan.loanId).sort((a, b) => a.sequence - b.sequence)
    : [];
  const isSelectedTampered = Boolean(
    selectedLoan && overview?.tamperedLoanIds.includes(selectedLoan.loanId)
  );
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
        selectedLoan ? (
          <button
            type="button"
            disabled={busyAction}
            onClick={() => handleGenerateReport(selectedLoan.loanId)}
            className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('auditor.generateReport')}
          </button>
        ) : undefined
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
        <div className="mb-6 p-4 bg-slate-900 text-white rounded-xl text-sm flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold text-teal-300 underline shrink-0 cursor-pointer">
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
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    {t('auditor.overviewTitle')}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {t('auditor.overviewSub')}
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-600">
                  {t('auditor.readOnly')}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-violet-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-violet-100 shadow-xs">
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('auditor.loanRecords')}</p>
                  <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {overview.totalLoanRecords}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('auditor.recordedEvents')}</p>
                  <p className="font-display text-2xl font-bold text-violet-700 tabular-nums mt-1">
                    {overview.totalRecordedEvents}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('auditor.verifiedChains')}</p>
                  <p className="font-display text-2xl font-bold text-teal-700 tabular-nums mt-1">
                    {overview.verifiedRecords}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('auditor.failedChecks')}</p>
                  <p className={`font-display text-2xl font-bold tabular-nums mt-1 ${overview.failedVerificationChecks > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                    {overview.failedVerificationChecks}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">{t('auditor.ipfsDocs')}</p>
                  <p className="font-display text-2xl font-bold text-violet-700 tabular-nums mt-1">
                    {overview.documentReferences}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 bg-gradient-to-r from-teal-50/70 to-violet-50/70 border-b border-violet-100 flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Continuous Chain Verification Matrix
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('verification')}
                    className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    Open Tamper Inspector
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-violet-100 bg-violet-50/40 text-xs font-semibold text-violet-900">
                        <th className="py-3 px-4">Loan ID</th>
                        <th className="py-3 px-4">Events Checked</th>
                        <th className="py-3 px-4">IPFS Docs</th>
                        <th className="py-3 px-4">Chain Integrity</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {overview.verifications.map((v) => (
                        <tr key={v.loanId} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">{v.loanId}</td>
                          <td className="py-3.5 px-4 tabular-nums text-slate-700">
                            {v.validEvents} / {v.totalEvents} valid
                          </td>
                          <td className="py-3.5 px-4 tabular-nums text-slate-700">
                            {v.documents.filter((d) => d.isValid).length} / {v.documents.length} valid
                          </td>
                          <td className="py-3.5 px-4 font-semibold">
                            {v.overallStatus === 'VALID' ? (
                              <span className="text-teal-700">VALID</span>
                            ) : (
                              <span className="text-red-700">TAMPERED (Event #{v.brokenAtSequence})</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLoanId(v.loanId);
                                setActiveTab('verification');
                              }}
                              className="text-xs font-semibold text-purple-700 hover:underline cursor-pointer"
                            >
                              Inspect Hashes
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

          {/* LOAN RECORDS & HISTORY */}
          {activeTab === 'records' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Loan Records & Lifecycle History
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Inspect chronological application, AI scoring, approval, disbursement, and repayment records.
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
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500">Borrower</p>
                      <p className="font-semibold text-slate-900 mt-0.5">{selectedLoan.borrowerName}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Requested</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {formatINR(selectedLoan.requestedAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">AI Risk Score</p>
                      <p className={`font-semibold tabular-nums mt-0.5 ${riskTextColor(selectedLoan.aiAssessment.riskCategory)}`}>
                        {selectedLoan.aiAssessment.riskScore}/100 ({selectedLoan.aiAssessment.riskCategory})
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Status</p>
                      <p className={`font-semibold mt-0.5 ${statusTextColor(selectedLoan.status)}`}>
                        {formatStatusLabel(selectedLoan.status)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Lender</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {selectedLoan.lenderDecision?.lenderName ?? 'Pending Review'}
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200">
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Event Timeline ({selectedLoanEvents.length} events)
                      </h2>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {selectedLoanEvents.map((ev) => (
                        <div key={ev.eventId} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                          <div className="space-y-1">
                            <p className="font-semibold text-slate-900">
                              #{ev.sequence} · {ev.eventType.replace(/_/g, ' ')}
                            </p>
                            <p className="text-slate-600">
                              Actor: {ev.actorName} ({ev.actorRole}) · Block #{ev.blockNumber}
                            </p>
                          </div>
                          <div className="text-right font-mono text-[11px] text-slate-500">
                            <p>Event Hash: {shortHash(ev.eventHash, 10, 8)}</p>
                            <p>{formatDateTime(ev.timestamp)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BLOCKCHAIN VERIFICATION & TAMPER DETECTION */}
          {activeTab === 'verification' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Cryptographic Hash Verification & Tamper Detection
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Recalculate SHA-256(Data_i + H_i-1) across every event and test tamper detection.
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
                        {l.loanId} — {l.borrowerName}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedLoan && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-xs font-semibold text-purple-700">Tamper Verification Controls</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Simulate an unauthorized database alteration on {selectedLoan.loanId} to observe
                        immediate SHA-256 chain failure detection, then restore the valid chain.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => runLiveVerification(selectedLoan.loanId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {t('auditor.recalculateVerify')}
                      </button>

                      {!isSelectedTampered ? (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleSimulateTamper(selectedLoan.loanId)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          <ShieldAlert className="w-4 h-4" />
                          {t('auditor.simulateTamper')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleRestoreChain(selectedLoan.loanId)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-purple-700 border border-purple-200 bg-purple-50 hover:bg-purple-100 rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          <RotateCcw className="w-4 h-4" />
                          {t('auditor.restoreChain')}
                        </button>
                      )}
                    </div>
                  </div>

                  {activeVerification && (
                    <>
                      <div
                        className={`p-4 rounded-lg border text-sm flex items-start gap-3 ${
                          activeVerification.overallStatus === 'VALID'
                            ? 'bg-teal-50/70 border-teal-200 text-teal-900'
                            : 'bg-red-50 border-red-200 text-red-900'
                        }`}
                      >
                        {activeVerification.overallStatus === 'VALID' ? (
                          <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-1">
                          <p className="font-semibold">
                            Verification Result: {activeVerification.overallStatus} (
                            {activeVerification.validEvents}/{activeVerification.totalEvents} events valid)
                          </p>
                          {activeVerification.tamperedReason && (
                            <p className="text-xs text-red-800">{activeVerification.tamperedReason}</p>
                          )}
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                              <th className="py-2.5 pr-4">#</th>
                              <th className="py-2.5 pr-4">Event Type</th>
                              <th className="py-2.5 pr-4">Stored Prev Hash</th>
                              <th className="py-2.5 pr-4">Stored Hash</th>
                              <th className="py-2.5 pr-4">Recalculated SHA-256</th>
                              <th className="py-2.5 pr-4">Link</th>
                              <th className="py-2.5 text-right">Result</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs font-mono">
                            {activeVerification.events.map((step) => (
                              <tr key={step.eventId} className={step.isValid ? '' : 'bg-red-50/60'}>
                                <td className="py-3 pr-4 tabular-nums">{step.sequence}</td>
                                <td className="py-3 pr-4 font-sans font-medium text-slate-900">
                                  {step.eventType.replace(/_/g, ' ')}
                                </td>
                                <td className="py-3 pr-4 text-slate-500">
                                  {step.sequence === 1 ? 'Genesis' : shortHash(step.storedPreviousHash, 8, 6)}
                                </td>
                                <td className="py-3 pr-4 text-slate-700">
                                  {shortHash(step.storedEventHash, 8, 6)}
                                </td>
                                <td className="py-3 pr-4 text-slate-900">
                                  {shortHash(step.recalculatedEventHash, 8, 6)}
                                </td>
                                <td className="py-3 pr-4 font-sans">
                                  {step.previousLinkValid ? (
                                    <span className="text-teal-700">Linked</span>
                                  ) : (
                                    <span className="text-red-700">Broken</span>
                                  )}
                                </td>
                                <td className="py-3 text-right font-sans font-semibold">
                                  {step.isValid ? (
                                    <span className="text-teal-700">Valid</span>
                                  ) : (
                                    <span className="text-red-700">Tampered</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* DOCUMENT VERIFICATION */}
          {activeTab === 'documents' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  IPFS Document & Content Hash Verification
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Confirm that every stored agreement CID matches the recalculated SHA-256 digest of its contents.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {allDocuments.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">No IPFS documents stored yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Loan ID</th>
                          <th className="py-3 px-4">Document</th>
                          <th className="py-3 px-4">Stored CID</th>
                          <th className="py-3 px-4">Content SHA-256</th>
                          <th className="py-3 px-4 text-right">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {allDocuments.map((doc) => (
                          <tr key={doc.id} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">{doc.loanId}</td>
                            <td className="py-3.5 px-4 font-medium text-slate-800">{doc.filename}</td>
                            <td className="py-3.5 px-4 font-mono text-purple-700">{shortHash(doc.cid, 12, 8)}</td>
                            <td className="py-3.5 px-4 font-mono text-slate-600">{shortHash(doc.contentHash, 10, 8)}</td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectCid(doc.cid)}
                                className="px-3 py-1.5 text-xs font-semibold text-teal-700 border border-teal-200 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
                              >
                                Verify Document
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

          {/* AUDIT REPORTS */}
          {activeTab === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Audit Reports</h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Generate and archive formal cryptographic verification reports per loan.
                  </p>
                </div>

                {selectedLoan && (
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedLoan.loanId}
                      onChange={(e) => setSelectedLoanId(e.target.value)}
                      className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                    >
                      {loans.map((l) => (
                        <option key={l.loanId} value={l.loanId}>
                          {l.loanId} — {l.borrowerName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handleGenerateReport(selectedLoan.loanId)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Run & Save Report
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {reports.map((rep) => (
                  <div key={rep.reportId} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono text-slate-500">
                          {rep.reportId} · Loan {rep.loanId} · {formatDateTime(rep.generatedAt)}
                        </p>
                        <h2 className="font-display text-base font-bold text-slate-900 mt-0.5">
                          Auditor: {rep.auditorName}
                        </h2>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          rep.overallStatus === 'VALID' ? 'text-teal-700' : 'text-red-700'
                        }`}
                      >
                        {rep.overallStatus}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{rep.summary}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Events Checked: {rep.totalEventsChecked} · Documents Verified: {rep.documentsVerified}
                    </p>
                  </div>
                ))}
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
    </WorkspaceShell>
  );
};
