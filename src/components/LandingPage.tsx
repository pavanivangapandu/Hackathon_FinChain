import React, { useState } from 'react';
import { ArrowRight, Code2, LockKeyhole, Scale, ShieldCheck } from 'lucide-react';
import type { UserRole } from '../types.ts';
import { LanguageSelector, useI18n } from '../i18n/I18nContext.tsx';
import { SmartContractModal } from './SharedInspectors.tsx';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', preselectRole?: UserRole) => void;
  onQuickDemoLogin: (role: UserRole) => void;
  demoLoadingRole: UserRole | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenAuth,
  onQuickDemoLogin,
  demoLoadingRole,
}) => {
  const { t } = useI18n();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);
  const [showContract, setShowContract] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="h-1 w-full bg-gradient-to-r from-teal-500 via-teal-600 to-violet-700" />
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-violet-200/80">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="text-teal-700">FinChain</span>{' '}
            <span className="text-violet-700">Forge</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#architecture" className="hover:text-teal-700 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              {t('nav.architecture')}
            </a>
            <a href="#roles" className="hover:text-violet-700 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              {t('nav.roles')}
            </a>
            <a href="#workflow" className="hover:text-teal-700 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              {t('nav.workflow')}
            </a>
            <button
              type="button"
              onClick={() => setShowContract(true)}
              className="hover:text-violet-700 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.smartContract')}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {t('nav.signIn')}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="bg-gradient-to-br from-teal-50/75 via-white to-violet-100/75 border-b border-violet-200/70">
          <div className="max-w-7xl mx-auto px-6 pt-12 pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between py-2">
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-xs font-semibold tracking-wide text-violet-700">
                      {t('hero.kicker')}
                    </p>
                    <LanguageSelector />
                  </div>
                  <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.15] max-w-2xl [text-wrap:balance] bg-gradient-to-r from-slate-900 via-teal-900 to-violet-900 bg-clip-text text-transparent">
                    {t('hero.title')}
                  </h1>
                  <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                    {t('hero.subtitle')}
                  </p>
                </div>

                <div className="pt-8 space-y-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register', 'borrower')}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                    >
                      {t('hero.ctaApply')}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="px-5 py-3 text-sm font-semibold text-violet-800 border border-violet-300 bg-white hover:bg-violet-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t('hero.ctaSignIn')}
                    </button>
                  </div>

                  {/* Quick Role Demo Access */}
                  <div className="pt-4 border-t border-violet-200/70">
                    <p className="text-xs font-medium text-slate-600 mb-3">
                      {t('hero.quickPreview')}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={demoLoadingRole !== null}
                        onClick={() => onQuickDemoLogin('borrower')}
                        className="px-3.5 py-2 text-xs font-semibold text-teal-800 border border-teal-300 hover:bg-teal-50 bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {demoLoadingRole === 'borrower' ? t('hero.signingIn') : t('hero.enterBorrower')}
                      </button>
                      <button
                        type="button"
                        disabled={demoLoadingRole !== null}
                        onClick={() => onQuickDemoLogin('lender')}
                        className="px-3.5 py-2 text-xs font-semibold text-violet-800 border border-violet-300 hover:bg-violet-50 bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {demoLoadingRole === 'lender' ? t('hero.signingIn') : t('hero.enterLender')}
                      </button>
                      <button
                        type="button"
                        disabled={demoLoadingRole !== null}
                        onClick={() => onQuickDemoLogin('auditor')}
                        className="px-3.5 py-2 text-xs font-semibold text-teal-800 border border-purple-200 hover:border-teal-400 hover:bg-gradient-to-r hover:from-teal-50 hover:to-violet-50 bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {demoLoadingRole === 'auditor' ? t('hero.signingIn') : t('hero.enterAuditor')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-violet-200 bg-white shadow-sm">
                  {!heroImgFailed ? (
                    <img
                      src="/src/assets/images/finchain_hero_vault_1797577901495.jpg"
                      alt="Minimalist frosted white glass slabs with teal and deep purple prisms representing transparent lending architecture"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full lg:h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-teal-50 via-white to-violet-100 flex flex-col items-center justify-center p-8 text-center">
                      <ShieldCheck className="w-12 h-12 text-violet-600 mb-3" />
                      <p className="font-display font-semibold text-slate-900">{t('brand.name')}</p>
                      <p className="text-xs text-slate-500 mt-1">{t('footer.right')}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Full-width 4-column capability strip directly below hero split */}
            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-violet-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-violet-100 bg-white shadow-xs">
              <div className="p-5 space-y-1">
                <p className="text-xs font-semibold text-violet-700">{t('cap.1.kicker')}</p>
                <p className="font-display text-lg font-bold text-slate-900 tabular-nums">{t('cap.1.title')}</p>
                <p className="text-xs text-slate-600">{t('cap.1.desc')}</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs font-semibold text-teal-700">{t('cap.2.kicker')}</p>
                <p className="font-display text-lg font-bold text-slate-900">{t('cap.2.title')}</p>
                <p className="text-xs text-slate-600">{t('cap.2.desc')}</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs font-semibold text-violet-700">{t('cap.3.kicker')}</p>
                <p className="font-display text-lg font-bold text-slate-900">{t('cap.3.title')}</p>
                <p className="text-xs text-slate-600">{t('cap.3.desc')}</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs font-semibold text-teal-700">{t('cap.4.kicker')}</p>
                <p className="font-display text-lg font-bold text-slate-900">{t('cap.4.title')}</p>
                <p className="text-xs text-slate-600">{t('cap.4.desc')}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture & Mechanism */}
        <section id="architecture" className="bg-white py-16">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-teal-200 bg-white shadow-sm">
                {!archImgFailed ? (
                  <img
                    src="/src/assets/images/finchain_ledger_nodes_1797577899466.jpg"
                    alt="Interlocking white ceramic nodes with teal and purple inlays representing cryptographic chain verification"
                    referrerPolicy="no-referrer"
                    onError={() => setArchImgFailed(true)}
                    className="w-full aspect-[4/3] object-cover"
                  />
                ) : (
                  <div className="w-full aspect-[4/3] bg-gradient-to-br from-white via-teal-50 to-violet-50 flex items-center justify-center">
                    <Code2 className="w-12 h-12 text-violet-600" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-semibold text-teal-700">{t('arch.kicker')}</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1 [text-wrap:balance]">
                  {t('arch.title')}
                </h2>
              </div>

              <div className="divide-y divide-violet-100 border-t border-b border-violet-200">
                <div className="py-4 flex items-start gap-4">
                  <span className="font-mono text-xs font-semibold text-violet-700 pt-0.5 tabular-nums">01</span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{t('arch.1.title')}</h3>
                    <p className="text-xs text-slate-600 mt-1">{t('arch.1.desc')}</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-4">
                  <span className="font-mono text-xs font-semibold text-teal-700 pt-0.5 tabular-nums">02</span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{t('arch.2.title')}</h3>
                    <p className="text-xs text-slate-600 mt-1">{t('arch.2.desc')}</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-4">
                  <span className="font-mono text-xs font-semibold text-violet-700 pt-0.5 tabular-nums">03</span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{t('arch.3.title')}</h3>
                    <p className="text-xs text-slate-600 mt-1">{t('arch.3.desc')}</p>
                  </div>
                </div>
                <div className="py-4 flex items-start gap-4">
                  <span className="font-mono text-xs font-semibold text-teal-700 pt-0.5 tabular-nums">04</span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{t('arch.4.title')}</h3>
                    <p className="text-xs text-slate-600 mt-1">{t('arch.4.desc')}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Dedicated Dashboards */}
        <section id="roles" className="border-t border-violet-200/70 bg-gradient-to-br from-violet-50/75 via-white to-teal-50/75 py-16">
          <div className="max-w-7xl mx-auto px-6 space-y-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-violet-700">{t('roles.kicker')}</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1 [text-wrap:balance]">
                {t('roles.title')}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="border border-teal-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between shadow-xs">
                <div className="h-1 bg-teal-600" />
                <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <LockKeyhole className="w-6 h-6 text-teal-600" />
                    <h3 className="font-display text-lg font-bold text-slate-900">{t('roles.borrower.title')}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{t('roles.borrower.desc')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickDemoLogin('borrower')}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-teal-800 border border-teal-200 bg-teal-50/70 hover:bg-teal-100/70 rounded-lg transition-colors cursor-pointer"
                  >
                    {t('roles.borrower.cta')}
                  </button>
                </div>
              </div>

              <div className="border border-violet-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between shadow-xs">
                <div className="h-1 bg-violet-600" />
                <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <Scale className="w-6 h-6 text-violet-600" />
                    <h3 className="font-display text-lg font-bold text-slate-900">{t('roles.lender.title')}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{t('roles.lender.desc')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickDemoLogin('lender')}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-violet-800 border border-violet-200 bg-violet-50/70 hover:bg-violet-100/70 rounded-lg transition-colors cursor-pointer"
                  >
                    {t('roles.lender.cta')}
                  </button>
                </div>
              </div>

              <div className="border border-purple-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between shadow-xs">
                <div className="h-1 bg-gradient-to-r from-teal-600 to-violet-600" />
                <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <ShieldCheck className="w-6 h-6 text-teal-700" />
                    <h3 className="font-display text-lg font-bold text-slate-900">{t('roles.auditor.title')}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{t('roles.auditor.desc')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickDemoLogin('auditor')}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg transition-colors cursor-pointer"
                  >
                    {t('roles.auditor.cta')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* End-to-End Journey */}
        <section id="workflow" className="border-t border-violet-200/70 bg-white py-14">
          <div className="max-w-7xl mx-auto px-6 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-teal-700">{t('workflow.kicker')}</p>
                <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                  {t('workflow.title')}
                </h2>
              </div>
              <p className="text-xs text-slate-500">{t('workflow.note')}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              {[
                { step: '01', title: 'Apply + KYC', desc: 'Borrower submits financials & required IPFS docs.' },
                { step: '02', title: 'AI Score', desc: 'ML model computes risk score & drivers.' },
                { step: '03', title: 'Lender Review', desc: 'Lender approves terms or records rejection.' },
                { step: '04', title: 'IPFS + Contract', desc: 'Agreement CID pinned & escrow created.' },
                { step: '05', title: 'Disburse & UPI', desc: 'Payout & PhonePe / UPI / wallet repayments.' },
                { step: '06', title: 'Audit Proof', desc: 'Auditor verifies every hash link & CID.' },
              ].map((item, idx) => (
                <div
                  key={item.step}
                  className={`bg-white border rounded-xl p-4 space-y-1.5 ${
                    idx % 2 === 0
                      ? 'border-teal-200 bg-teal-50/20'
                      : 'border-violet-200 bg-violet-50/20'
                  }`}
                >
                  <p className={`font-mono text-xs font-semibold ${idx % 2 === 0 ? 'text-teal-700' : 'text-violet-700'}`}>
                    {item.step}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-violet-200 bg-gradient-to-r from-teal-50/50 via-white to-violet-50/50 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <p className="font-semibold text-violet-900">{t('footer.left')}</p>
          <div className="flex flex-wrap items-center gap-4">
            <p>{t('footer.right')}</p>
            <LanguageSelector compact />
          </div>
        </div>
      </footer>

      {showContract && <SmartContractModal onClose={() => setShowContract(false)} />}
    </div>
  );
};
