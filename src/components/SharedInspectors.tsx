import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Copy,
  FileText,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AiRiskAssessment,
  IpfsDocument,
  LoanEvent,
  SmartContractState,
  TamperVerificationResult,
} from '../types.ts';
import { apiRequest, formatDateTime, formatINR, riskTextColor, shortHash } from '../lib/format.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

export const AiAssessmentPanel: React.FC<{ assessment: AiRiskAssessment }> = ({ assessment }) => {
  const { t } = useI18n();
  const scoreBarColor =
    assessment.riskCategory === 'Low'
      ? 'bg-teal-600'
      : assessment.riskCategory === 'Medium'
      ? 'bg-amber-500'
      : 'bg-red-600';

  return (
    <div className="border border-violet-200 bg-white rounded-xl p-6 space-y-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-violet-100 pb-5">
        <div>
          <p className="text-xs font-semibold text-violet-700">AI Credit Risk Model Output</p>
          <h3 className="text-lg font-semibold text-slate-900 mt-1">
            Creditworthiness Assessment
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {assessment.modelMetadata.algorithm} · Trained on{' '}
            <span className="tabular-nums">{assessment.modelMetadata.datasetSize.toLocaleString('en-IN')}</span> records ·{' '}
            <span className="tabular-nums">{(assessment.modelMetadata.holdoutAccuracy * 100).toFixed(1)}%</span> holdout accuracy
          </p>
        </div>

        <div className="text-right">
          <div className="flex items-baseline justify-end gap-1.5">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {assessment.riskScore}
            </span>
            <span className="text-sm text-slate-400 tabular-nums">/ 100</span>
          </div>
          <p className={`text-sm font-semibold mt-0.5 ${riskTextColor(assessment.riskCategory)}`}>
            {t(`risk.${assessment.riskCategory}`)} · {(assessment.defaultProbability * 100).toFixed(1)}% default prob.
          </p>
        </div>
      </div>

      {/* Score progress bar */}
      <div className="space-y-2">
        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full ${scoreBarColor} transition-all duration-300`}
            style={{ width: `${assessment.riskScore}%` }}
          />
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">{assessment.summary}</p>
      </div>

      {/* Quantitative underwriting guidance */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
        <div>
          <p className="text-xs text-slate-500">Recommended Max Principal</p>
          <p className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {formatINR(assessment.recommendedMaxAmount)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Model Suggested APR</p>
          <p className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {assessment.suggestedInterestRate}% p.a.
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Projected Debt-to-Income</p>
          <p className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
            {Math.round(assessment.debtToIncomeRatio * 100)}% ({formatINR(assessment.estimatedMonthlyEmi)}/mo)
          </p>
        </div>
      </div>

      {/* Factor contributions */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <p className="text-xs font-semibold text-slate-700">Contributing Model Factors</p>
        <div className="divide-y divide-slate-100">
          {assessment.factors.map((factor) => (
            <div key={factor.feature} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium text-slate-900">{factor.feature}</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-600 tabular-nums">{factor.valueLabel}</span>
                </div>
                <p className="text-xs text-slate-500">{factor.explanation}</p>
              </div>
              <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                <span
                  className={
                    factor.impact === 'positive'
                      ? 'text-teal-700 font-semibold'
                      : factor.impact === 'negative'
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-600 font-medium'
                  }
                >
                  {factor.contribution >= 0 ? `+${factor.contribution.toFixed(2)}` : factor.contribution.toFixed(2)} log-odds
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const LedgerChainPanel: React.FC<{
  loanId: string;
  events: LoanEvent[];
  token: string;
  onVerificationComplete?: (result: TamperVerificationResult) => void;
}> = ({ loanId, events, token, onVerificationComplete }) => {
  const { t } = useI18n();
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<TamperVerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runVerification = async () => {
    setVerifying(true);
    setError(null);
    try {
      const data = await apiRequest<{ verification: TamperVerificationResult }>(
        `/api/loans/${loanId}/verify`,
        { token }
      );
      setVerification(data.verification);
      onVerificationComplete?.(data.verification);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="border border-violet-200 bg-white rounded-xl p-6 space-y-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-violet-100 pb-4">
        <div>
          <p className="text-xs font-semibold text-teal-700">Tamper-Evident SHA-256 Event Chain</p>
          <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
            Blockchain Ledger History ({events.length} events)
          </h3>
        </div>
        <button
          type="button"
          onClick={runVerification}
          disabled={verifying}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          {verifying ? t('common.verifying') : t('common.verifyChain')}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {verification && (
        <div
          className={`p-4 rounded-lg border text-sm flex items-start gap-3 ${
            verification.overallStatus === 'VALID'
              ? 'bg-teal-50/70 border-teal-200 text-teal-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {verification.overallStatus === 'VALID' ? (
            <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">
              {verification.overallStatus === 'VALID'
                ? `Chain Integrity Valid — ${verification.validEvents}/${verification.totalEvents} events & ${verification.documents.length} IPFS document(s) verified`
                : `Tampering Detected at Event #${verification.brokenAtSequence}`}
            </p>
            {verification.tamperedReason && (
              <p className="text-xs text-red-800">{verification.tamperedReason}</p>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
              <th className="py-2.5 pr-4">#</th>
              <th className="py-2.5 pr-4">Event</th>
              <th className="py-2.5 pr-4">Actor</th>
              <th className="py-2.5 pr-4">Previous Hash</th>
              <th className="py-2.5 pr-4">Event Hash</th>
              <th className="py-2.5 pr-4">Timestamp</th>
              <th className="py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {events.map((ev) => {
              const step = verification?.events.find((s) => s.eventId === ev.eventId);
              return (
                <tr key={ev.eventId} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">{ev.sequence}</td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{ev.eventType.replace(/_/g, ' ')}</p>
                    <p className="text-slate-500 font-mono text-[11px]">
                      Block #{ev.blockNumber} · {shortHash(ev.txHash, 8, 6)}
                    </p>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    {ev.actorName} <span className="text-slate-400">({ev.actorRole})</span>
                  </td>
                  <td className="py-3 pr-4 font-mono text-slate-500 tabular-nums">
                    {ev.sequence === 1 ? 'Genesis (0x00…)' : shortHash(ev.previousHash, 8, 6)}
                  </td>
                  <td className="py-3 pr-4 font-mono text-slate-800 tabular-nums">
                    {shortHash(ev.eventHash, 8, 6)}
                  </td>
                  <td className="py-3 pr-4 text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDateTime(ev.timestamp)}
                  </td>
                  <td className="py-3 text-right font-medium whitespace-nowrap">
                    {step ? (
                      step.isValid ? (
                        <span className="text-teal-700">Valid</span>
                      ) : (
                        <span className="text-red-700">Tampered</span>
                      )
                    ) : (
                      <span className="text-slate-500">Anchored</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const IpfsDocumentModal: React.FC<{
  cid: string;
  token: string;
  onClose: () => void;
}> = ({ cid, token, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState<IpfsDocument | null>(null);
  const [isValid, setIsValid] = useState(false);
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{
      document: IpfsDocument;
      verification: { recalculatedCid: string; recalculatedHash: string; isValid: boolean };
    }>(`/api/ipfs/${encodeURIComponent(cid)}`, { token })
      .then((res) => {
        if (!active) return;
        setDoc(res.document);
        setIsValid(res.verification.isValid);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to fetch IPFS document.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cid, token]);

  const copyCid = () => {
    navigator.clipboard?.writeText(cid);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-purple-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 truncate">
                IPFS Decentralized Document Retrieval
              </h3>
              <p className="text-xs font-mono text-slate-500 truncate">{cid}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {loading && <p className="text-sm text-slate-500">Retrieving content from IPFS node…</p>}
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
            </div>
          )}
          {doc && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-gradient-to-r from-teal-50/70 to-purple-50/70 border border-purple-200/80 rounded-lg text-xs">
                <div>
                  <p className="text-slate-500">Filename · Type</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {doc.filename} · {doc.documentType}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Integrity Verification</p>
                  <p className={`font-semibold mt-0.5 ${isValid ? 'text-teal-700' : 'text-red-700'}`}>
                    {isValid ? 'Verified — CID matches SHA-256 digest' : 'Hash Mismatch Detected'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-slate-500">Content Identifier (CIDv1)</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <code className="font-mono text-purple-800 break-all">{doc.cid}</code>
                    <button
                      type="button"
                      onClick={copyCid}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-teal-800 border border-teal-200 bg-white rounded hover:bg-teal-50 shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>

              {doc.base64Data && (doc.mimeType === 'image/png' || doc.mimeType === 'image/jpeg') && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 p-3">
                  <img
                    src={`data:${doc.mimeType};base64,${doc.base64Data}`}
                    alt={doc.filename}
                    className="max-h-72 mx-auto rounded object-contain"
                  />
                </div>
              )}

              <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap">
                {doc.content}
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const SmartContractModal: React.FC<{
  contract?: SmartContractState;
  onClose: () => void;
}> = ({ contract, onClose }) => {
  const [source, setSource] = useState<string>('');
  const [address, setAddress] = useState<string>(contract?.contractAddress ?? '');
  const [network, setNetwork] = useState<string>(contract?.network ?? '');

  React.useEffect(() => {
    apiRequest<{ contractAddress: string; network: string; source: string }>('/api/contract/source')
      .then((res) => {
        setSource(res.source);
        setAddress(res.contractAddress);
        setNetwork(res.network);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Code2 className="w-5 h-5 text-purple-700" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                FinChainLoanEscrow.sol — Smart Contract Inspector
              </h3>
              <p className="text-xs font-mono text-slate-500">
                {network} · {address}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {contract && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-purple-50/50 border border-purple-200 rounded-lg text-xs">
              <div>
                <p className="text-slate-500">Contract State</p>
                <p className="font-semibold text-purple-800 mt-0.5">{contract.contractStatus}</p>
              </div>
              <div>
                <p className="text-slate-500">Principal</p>
                <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(contract.approvedAmount)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Amount Repaid</p>
                <p className="font-semibold text-teal-700 tabular-nums mt-0.5">
                  {formatINR(contract.amountRepaid)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Remaining</p>
                <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(contract.remainingBalance)}
                </p>
              </div>
            </div>
          )}

          <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono leading-relaxed overflow-x-auto">
            {source || 'Loading Solidity source…'}
          </pre>
        </div>
      </div>
    </div>
  );
};
