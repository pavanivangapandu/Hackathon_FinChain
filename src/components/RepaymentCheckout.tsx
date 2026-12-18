import React, { useState } from 'react';
import { CheckCircle2, QrCode, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import type { Loan, RepaymentMethod } from '../types.ts';
import { formatINR } from '../lib/format.ts';

interface RepaymentCheckoutProps {
  loan: Loan;
  defaultEmail: string;
  paying: boolean;
  onSubmitRepayment: (payload: {
    loan: Loan;
    amount: number;
    paymentMethod: RepaymentMethod;
    upiId?: string;
  }) => Promise<void>;
}

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

export const RepaymentCheckout: React.FC<RepaymentCheckoutProps> = ({
  loan,
  defaultEmail,
  paying,
  onSubmitRepayment,
}) => {
  const nextInstallment = loan.installments.find((inst) => inst.status !== 'paid');
  const remainingBalance = loan.smartContract?.remainingBalance ?? 0;

  const defaultHandle = (defaultEmail.split('@')[0] || 'borrower')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .toLowerCase();

  const [paymentMethod, setPaymentMethod] = useState<RepaymentMethod>('upi_phonepe');
  const [upiId, setUpiId] = useState(`${defaultHandle}@ybl`);
  const [amountMode, setAmountMode] = useState<'installment' | 'full' | 'custom'>('installment');
  const [customAmount, setCustomAmount] = useState(
    String(nextInstallment?.amount ?? remainingBalance)
  );
  const [localError, setLocalError] = useState<string | null>(null);

  if (!loan.smartContract || !nextInstallment || remainingBalance <= 0) {
    return null;
  }

  const effectiveAmount =
    amountMode === 'installment'
      ? Math.min(nextInstallment.amount, remainingBalance)
      : amountMode === 'full'
      ? remainingBalance
      : Number(customAmount);

  const isUpi = paymentMethod !== 'wallet';

  const selectMethod = (method: RepaymentMethod) => {
    setPaymentMethod(method);
    setLocalError(null);
    if (method === 'upi_phonepe' && (!upiId || upiId.endsWith('@okicici') || upiId.endsWith('@oksbi'))) {
      setUpiId(`${defaultHandle}@ybl`);
    } else if (method === 'upi_gpay' && (!upiId || upiId.endsWith('@ybl'))) {
      setUpiId(`${defaultHandle}@okicici`);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!Number.isFinite(effectiveAmount) || effectiveAmount <= 0) {
      setLocalError('Please enter a positive repayment amount.');
      return;
    }
    if (effectiveAmount > remainingBalance) {
      setLocalError(
        `Amount cannot exceed remaining balance (${formatINR(remainingBalance)}).`
      );
      return;
    }
    if (isUpi && !UPI_REGEX.test(upiId.trim())) {
      setLocalError('Enter a valid UPI ID such as name@ybl, mobile@ibl, or name@okicici.');
      return;
    }

    await onSubmitRepayment({
      loan,
      amount: Math.round(effectiveAmount),
      paymentMethod,
      upiId: isUpi ? upiId.trim().toLowerCase() : undefined,
    });
  };

  const upiDeepLink = `upi://pay?pa=finchain.escrow@ybl&pn=FinChainForge&am=${Math.max(
    1,
    Math.round(effectiveAmount || nextInstallment.amount)
  )}&cu=INR&tn=Loan-${loan.loanId}-Inst-${nextInstallment.installmentNumber}`;

  return (
    <form
      onSubmit={handlePay}
      className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs"
    >
      <div className="h-1 w-full bg-gradient-to-r from-teal-600 via-violet-600 to-purple-700" />
      <div className="px-6 py-4 bg-gradient-to-r from-teal-50/70 via-white to-violet-50/80 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-violet-700">
            Simulated UPI &amp; Smart-Contract Checkout
          </p>
          <h2 className="font-display text-base font-bold text-slate-900 mt-0.5">
            Pay Installment #{nextInstallment.installmentNumber} for {loan.loanId}
          </h2>
        </div>
        <span className="text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-3 py-1 rounded-lg tabular-nums">
          Next EMI: {formatINR(nextInstallment.amount)}
        </span>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Method & Amount */}
        <div className="lg:col-span-7 space-y-5">
          {localError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-800">
              {localError}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">Select Payment Method</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => selectMethod('upi_phonepe')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMethod === 'upi_phonepe'
                    ? 'border-purple-600 bg-purple-50 text-purple-900 ring-2 ring-purple-500/20'
                    : 'border-violet-200/80 bg-white text-slate-700 hover:bg-violet-50/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-purple-700 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                    पे
                  </span>
                  <span className="text-xs font-bold truncate">PhonePe UPI</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">@ybl / @ibl</p>
              </button>

              <button
                type="button"
                onClick={() => selectMethod('upi_gpay')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMethod === 'upi_gpay'
                    ? 'border-teal-600 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                    : 'border-violet-200/80 bg-white text-slate-700 hover:bg-teal-50/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-bold truncate">GPay / Paytm</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">UPI Apps</p>
              </button>

              <button
                type="button"
                onClick={() => selectMethod('upi_id')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMethod === 'upi_id'
                    ? 'border-violet-600 bg-violet-50 text-violet-900 ring-2 ring-violet-500/20'
                    : 'border-violet-200/80 bg-white text-slate-700 hover:bg-violet-50/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-violet-700 shrink-0" />
                  <span className="text-xs font-bold truncate">Any UPI ID</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">BHIM / Bank VPA</p>
              </button>

              <button
                type="button"
                onClick={() => selectMethod('wallet')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  paymentMethod === 'wallet'
                    ? 'border-teal-600 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                    : 'border-violet-200/80 bg-white text-slate-700 hover:bg-teal-50/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-bold truncate">Testnet Wallet</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">On-chain Escrow</p>
              </button>
            </div>
          </div>

          {isUpi && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                {paymentMethod === 'upi_phonepe'
                  ? 'PhonePe UPI ID (VPA)'
                  : paymentMethod === 'upi_gpay'
                  ? 'GPay / Paytm UPI ID'
                  : 'Enter UPI ID'}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. yourname@ybl"
                  className="flex-1 min-w-[200px] px-3.5 py-2 text-sm font-mono border border-violet-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/25 focus:border-purple-600"
                />
                {paymentMethod === 'upi_phonepe' && (
                  <div className="flex items-center gap-1.5">
                    {['@ybl', '@ibl', '@axl'].map((suffix) => (
                      <button
                        key={suffix}
                        type="button"
                        onClick={() => setUpiId(`${defaultHandle}${suffix}`)}
                        className="px-2.5 py-1.5 text-xs font-mono font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded-lg cursor-pointer"
                      >
                        {suffix}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Simulated PhonePe / NPCI UPI collect request—generates a UPI Reference (UTR) and anchors repayment on the SHA-256 ledger.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Repayment Amount</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAmountMode('installment')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer tabular-nums ${
                  amountMode === 'installment'
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                Next EMI ({formatINR(Math.min(nextInstallment.amount, remainingBalance))})
              </button>
              <button
                type="button"
                onClick={() => setAmountMode('full')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer tabular-nums ${
                  amountMode === 'full'
                    ? 'border-purple-600 bg-purple-50 text-purple-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                Full Balance ({formatINR(remainingBalance)})
              </button>
              <button
                type="button"
                onClick={() => setAmountMode('custom')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                  amountMode === 'custom'
                    ? 'border-violet-600 bg-violet-50 text-violet-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                Custom Amount
              </button>
            </div>

            {amountMode === 'custom' && (
              <input
                type="number"
                min={1}
                max={remainingBalance}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="w-full sm:w-64 px-3.5 py-2 text-sm tabular-nums border border-violet-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={paying}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              paymentMethod === 'upi_phonepe'
                ? 'bg-gradient-to-r from-purple-700 to-violet-700 hover:from-purple-800 hover:to-violet-800'
                : 'bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {paying
              ? 'Verifying & Recording on Chain…'
              : paymentMethod === 'upi_phonepe'
              ? `Pay ${formatINR(effectiveAmount || 0)} via PhonePe UPI`
              : isUpi
              ? `Pay ${formatINR(effectiveAmount || 0)} via UPI`
              : `Pay ${formatINR(effectiveAmount || 0)} via Smart Contract`}
          </button>
        </div>

        {/* Right: Simulated PhonePe / UPI QR Preview Card */}
        <div className="lg:col-span-5 p-5 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50/70 via-white to-teal-50/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-800">
              {isUpi ? 'Scan & Pay (Simulated UPI QR)' : 'Smart Contract Escrow Call'}
            </span>
            <span className="text-[11px] font-mono text-teal-700 font-semibold">
              {isUpi ? 'NPCI · Demo' : 'Sepolia Testnet'}
            </span>
          </div>

          {isUpi ? (
            <div className="flex items-center gap-4">
              {/* Crisp deterministic geometric QR SVG for demo scanning */}
              <div className="p-2.5 bg-white border border-purple-200 rounded-xl shrink-0">
                <svg
                  viewBox="0 0 84 84"
                  className="w-24 h-24 text-slate-900"
                  aria-label="Simulated UPI QR code"
                >
                  <rect x="0" y="0" width="84" height="84" fill="#ffffff" />
                  {/* Top-left finder */}
                  <rect x="4" y="4" width="22" height="22" fill="#5b21b6" />
                  <rect x="8" y="8" width="14" height="14" fill="#ffffff" />
                  <rect x="11" y="11" width="8" height="8" fill="#0d9488" />
                  {/* Top-right finder */}
                  <rect x="58" y="4" width="22" height="22" fill="#5b21b6" />
                  <rect x="62" y="8" width="14" height="14" fill="#ffffff" />
                  <rect x="65" y="11" width="8" height="8" fill="#0d9488" />
                  {/* Bottom-left finder */}
                  <rect x="4" y="58" width="22" height="22" fill="#5b21b6" />
                  <rect x="8" y="62" width="14" height="14" fill="#ffffff" />
                  <rect x="11" y="65" width="8" height="8" fill="#0d9488" />
                  {/* Matrix modules */}
                  <rect x="32" y="8" width="5" height="5" fill="#0f172a" />
                  <rect x="42" y="8" width="5" height="5" fill="#5b21b6" />
                  <rect x="32" y="18" width="5" height="5" fill="#0d9488" />
                  <rect x="47" y="18" width="5" height="5" fill="#0f172a" />
                  <rect x="8" y="34" width="5" height="5" fill="#0f172a" />
                  <rect x="18" y="34" width="5" height="5" fill="#5b21b6" />
                  <rect x="32" y="34" width="8" height="8" fill="#0d9488" />
                  <rect x="46" y="34" width="5" height="5" fill="#0f172a" />
                  <rect x="58" y="34" width="5" height="5" fill="#5b21b6" />
                  <rect x="70" y="34" width="8" height="5" fill="#0f172a" />
                  <rect x="12" y="45" width="8" height="5" fill="#0d9488" />
                  <rect x="32" y="47" width="5" height="5" fill="#5b21b6" />
                  <rect x="44" y="47" width="8" height="5" fill="#0f172a" />
                  <rect x="60" y="47" width="5" height="5" fill="#0d9488" />
                  <rect x="72" y="47" width="6" height="5" fill="#0f172a" />
                  <rect x="34" y="60" width="5" height="5" fill="#0f172a" />
                  <rect x="44" y="60" width="8" height="5" fill="#5b21b6" />
                  <rect x="58" y="60" width="6" height="6" fill="#0d9488" />
                  <rect x="70" y="60" width="8" height="5" fill="#0f172a" />
                  <rect x="34" y="72" width="10" height="5" fill="#5b21b6" />
                  <rect x="52" y="72" width="6" height="5" fill="#0f172a" />
                  <rect x="66" y="72" width="12" height="5" fill="#0d9488" />
                </svg>
              </div>
              <div className="min-w-0 space-y-1 text-xs">
                <p className="font-semibold text-slate-900">FinChain Escrow Merchant</p>
                <p className="font-mono text-[11px] text-purple-800 truncate">
                  Payee: finchain.escrow@ybl
                </p>
                <p className="font-mono text-[11px] text-teal-800 truncate">
                  Payer: {upiId || '—'}
                </p>
                <p className="font-bold text-slate-900 tabular-nums pt-1">
                  Payable: {formatINR(effectiveAmount || 0)}
                </p>
                <p className="text-[10px] font-mono text-slate-400 truncate" title={upiDeepLink}>
                  {upiDeepLink}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2 text-teal-800 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Direct recordRepayment() Execution</span>
              </div>
              <p>
                Calls <code className="font-mono text-purple-800">FinChainLoanEscrow</code> directly
                from your borrower testnet wallet and updates remaining balance atomically.
              </p>
            </div>
          )}
        </div>
      </div>
    </form>
  );
};
