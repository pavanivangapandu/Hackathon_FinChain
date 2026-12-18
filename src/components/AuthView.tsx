import React, { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import type { PublicUser, UserRole } from '../types.ts';
import { apiRequest } from '../lib/format.ts';
import { LanguageSelector, useI18n } from '../i18n/I18nContext.tsx';

interface AuthViewProps {
  initialMode: 'login' | 'register';
  initialRole?: UserRole;
  onAuthenticated: (token: string, user: PublicUser) => void;
  onBackHome: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode,
  initialRole = 'borrower',
  onAuthenticated,
  onBackHome,
}) => {
  const { t } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(initialRole);
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: { name, email, password, role, organization, phone, address },
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: demoEmail, password: 'finchain-demo' },
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50/75 via-white to-violet-100/75 flex flex-col">
      <div className="h-1 w-full bg-gradient-to-r from-teal-500 via-teal-600 to-violet-700" />
      <header className="bg-white/95 backdrop-blur-sm border-b border-violet-200/80 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-sm font-medium text-violet-700 hover:text-teal-700 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('nav.backHome')}
          </button>
          <div className="flex items-center gap-4">
            <LanguageSelector compact />
            <span className="font-display text-base font-bold hidden sm:inline">
              <span className="text-teal-700">FinChain</span>{' '}
              <span className="text-violet-700">Forge</span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Form */}
          <div className="lg:col-span-7 bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
            <div className="h-1.5 bg-gradient-to-r from-teal-600 to-violet-700" />
            <div className="p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-violet-100 pb-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    {mode === 'login' ? t('auth.signInTitle') : t('auth.registerTitle')}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">{t('auth.subtitle')}</p>
                </div>
                <div className="flex items-center p-1 bg-violet-50 border border-violet-200 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'login' ? 'bg-white text-violet-800 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {t('auth.signInTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'register' ? 'bg-white text-violet-800 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {t('auth.registerTab')}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('auth.fullName')}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Meera Krishnan"
                        className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('auth.role')}
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['borrower', 'lender', 'auditor'] as UserRole[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRole(r)}
                            className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                              role === r
                                ? 'border-violet-600 bg-violet-50 text-violet-800'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-violet-50/40'
                            }`}
                          >
                            {t(`role.${r}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('auth.email')}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('auth.password')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                  />
                </div>

                {mode === 'register' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          Phone Number (Optional)
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          {t('auth.org')}
                        </label>
                        <input
                          type="text"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder="e.g. Horizon Credit Pool"
                          className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Address (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="City, Street / Office Address"
                        className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {mode === 'login' ? <KeyRound className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  {loading
                    ? t('auth.authenticating')
                    : mode === 'login'
                    ? t('auth.signInTab')
                    : t('auth.createAccount')}
                </button>
              </form>
            </div>
          </div>

          {/* Right Demo Identities */}
          <div className="lg:col-span-5 bg-white border border-violet-200 rounded-xl p-6 space-y-5 shadow-xs">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-violet-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {t('auth.demoTitle')}
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{t('auth.demoDesc')}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="p-4 border border-teal-200 bg-teal-50/25 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    Aarav Mehta · {t('role.borrower')}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500">borrower@finchain.demo</p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => quickLogin('borrower@finchain.demo')}
                  className="w-full py-2 px-3 text-xs font-semibold text-teal-800 border border-teal-300 bg-white hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                >
                  {t('auth.demoBorrowerBtn')}
                </button>
              </div>

              <div className="p-4 border border-violet-200 bg-violet-50/25 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    Ananya Verma · {t('role.lender')}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500">lender@finchain.demo</p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => quickLogin('lender@finchain.demo')}
                  className="w-full py-2 px-3 text-xs font-semibold text-violet-800 border border-violet-300 bg-white hover:bg-violet-50 rounded-lg transition-colors cursor-pointer"
                >
                  {t('auth.demoLenderBtn')}
                </button>
              </div>

              <div className="p-4 border border-purple-200 bg-gradient-to-r from-teal-50/20 to-violet-50/30 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    Vikram Deshmukh · {t('role.auditor')}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500">auditor@finchain.demo</p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => quickLogin('auditor@finchain.demo')}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg transition-colors cursor-pointer"
                >
                  {t('auth.demoAuditorBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
