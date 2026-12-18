import { useEffect, useState } from 'react';
import type { PublicUser, UserRole } from './types.ts';
import { apiRequest, setSessionExpiredHandler } from './lib/format.ts';
import { I18nProvider } from './i18n/I18nContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthView } from './components/AuthView.tsx';
import { BorrowerDashboard } from './components/BorrowerDashboard.tsx';
import { LenderDashboard } from './components/LenderDashboard.tsx';
import { AuditorDashboard } from './components/AuditorDashboard.tsx';

type AppView = 'landing' | 'auth' | 'workspace';

const SESSION_STORAGE_KEY = 'finchain_session_v1';

function loadStoredSession(): { token: string; user: PublicUser } | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; user?: PublicUser };
    if (parsed?.token && parsed?.user?.id && parsed?.user?.role) {
      return { token: parsed.token, user: parsed.user };
    }
    return null;
  } catch {
    return null;
  }
}

function AppContent() {
  const initialSession = loadStoredSession();
  const [view, setView] = useState<AppView>(initialSession ? 'workspace' : 'landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authPreselectRole, setAuthPreselectRole] = useState<UserRole>('borrower');
  const [token, setToken] = useState<string | null>(initialSession?.token ?? null);
  const [user, setUser] = useState<PublicUser | null>(initialSession?.user ?? null);
  const [demoLoadingRole, setDemoLoadingRole] = useState<UserRole | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    setSessionExpiredHandler((msg) => {
      try {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
      setToken(null);
      setUser(null);
      setAuthMode('login');
      setSessionNotice(`${msg} Please sign in again to continue.`);
      setView('auth');
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  const handleOpenAuth = (mode: 'login' | 'register', preselectRole?: UserRole) => {
    setAuthMode(mode);
    if (preselectRole) setAuthPreselectRole(preselectRole);
    setGlobalError(null);
    setSessionNotice(null);
    setView('auth');
  };

  const handleAuthenticated = (newToken: string, authedUser: PublicUser) => {
    try {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ token: newToken, user: authedUser })
      );
    } catch {
      // Ignore storage restrictions
    }
    setToken(newToken);
    setUser(authedUser);
    setGlobalError(null);
    setSessionNotice(null);
    setView('workspace');
  };

  const handleQuickDemoLogin = async (role: UserRole) => {
    const emailMap: Record<UserRole, string> = {
      borrower: 'borrower@finchain.demo',
      lender: 'lender@finchain.demo',
      auditor: 'auditor@finchain.demo',
    };
    setDemoLoadingRole(role);
    setGlobalError(null);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: emailMap[role], password: 'finchain-demo' },
      });
      handleAuthenticated(res.token, res.user);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setDemoLoadingRole(null);
    }
  };

  const handleSignOut = () => {
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setToken(null);
    setUser(null);
    setSessionNotice(null);
    setView('landing');
  };

  const handleUserUpdated = (updatedUser: PublicUser) => {
    setUser(updatedUser);
    if (token) {
      try {
        window.sessionStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({ token, user: updatedUser })
        );
      } catch {
        // Ignore storage restrictions
      }
    }
  };

  if (view === 'workspace' && token && user) {
    if (user.role === 'borrower') {
      return (
        <BorrowerDashboard
          user={user}
          token={token}
          onUserUpdated={handleUserUpdated}
          onSignOut={handleSignOut}
        />
      );
    }
    if (user.role === 'lender') {
      return (
        <LenderDashboard
          user={user}
          token={token}
          onUserUpdated={handleUserUpdated}
          onSignOut={handleSignOut}
        />
      );
    }
    return (
      <AuditorDashboard
        user={user}
        token={token}
        onUserUpdated={handleUserUpdated}
        onSignOut={handleSignOut}
      />
    );
  }

  if (view === 'auth') {
    return (
      <>
        {sessionNotice && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-medium px-6 py-3 text-center">
            {sessionNotice}
          </div>
        )}
        <AuthView
          initialMode={authMode}
          initialRole={authPreselectRole}
          onAuthenticated={handleAuthenticated}
          onBackHome={() => {
            setSessionNotice(null);
            setView('landing');
          }}
        />
      </>
    );
  }

  return (
    <>
      {globalError && (
        <div className="bg-red-600 text-white text-xs font-medium px-6 py-2.5 text-center">
          {globalError}
        </div>
      )}
      <LandingPage
        onOpenAuth={handleOpenAuth}
        onQuickDemoLogin={handleQuickDemoLogin}
        demoLoadingRole={demoLoadingRole}
      />
    </>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}
