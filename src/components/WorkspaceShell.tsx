import React, { useState } from 'react';
import { Bell, LogOut, Menu, X } from 'lucide-react';
import type { NotificationItem, PublicUser } from '../types.ts';
import { formatDateTime, shortHash } from '../lib/format.ts';
import { LanguageSelector, useI18n } from '../i18n/I18nContext.tsx';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface WorkspaceShellProps {
  user: PublicUser;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  navItems,
  activeTab,
  onSelectTab,
  notifications,
  onMarkNotificationRead,
  onSignOut,
  primaryAction,
  children,
}) => {
  const { t } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeNav = navItems.find((n) => n.id === activeTab);

  const roleAccent =
    user.role === 'lender'
      ? 'text-violet-800 bg-violet-50 border-violet-200'
      : user.role === 'auditor'
      ? 'text-purple-800 bg-gradient-to-r from-teal-50 to-violet-50 border-purple-200'
      : 'text-teal-800 bg-teal-50 border-teal-200';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white">
      <div className="h-1.5 w-full bg-gradient-to-r from-teal-500 via-teal-600 to-violet-700" />
      <div className="px-5 py-5 border-b border-violet-100 bg-gradient-to-br from-teal-50/50 via-white to-violet-50/60">
        <p className="font-display text-base font-bold">
          <span className="text-teal-700">FinChain</span>{' '}
          <span className="text-violet-700">Forge</span>
        </p>
        <p className={`inline-block mt-2 px-2.5 py-0.5 text-[11px] font-semibold border rounded-md ${roleAccent}`}>
          {t(`role.${user.role}`)} · {t('workspace.suffix')}
        </p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-teal-50 via-white to-violet-100/80 text-violet-900 border border-violet-200 font-semibold shadow-xs'
                  : 'text-slate-600 hover:bg-violet-50/50 hover:text-violet-900'
              }`}
            >
              <span className={isActive ? 'text-teal-700' : 'text-violet-400'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-violet-100 bg-gradient-to-b from-white to-violet-50/40 space-y-3">
        <div className="flex items-center gap-3">
          {user.avatarDataUrl ? (
            <img
              src={user.avatarDataUrl}
              alt={user.name}
              className="w-10 h-10 rounded-full object-cover border border-teal-500 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-600 to-violet-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
              {user.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() ?? '')
                .join('') || 'FF'}
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
            {user.phone && <p className="text-[11px] text-teal-700 truncate">{user.phone}</p>}
            <p className="text-[11px] font-mono text-violet-600 truncate">
              {shortHash(user.walletAddress, 8, 6)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-violet-800 border border-violet-200 bg-white hover:bg-violet-50 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          {t('nav.signOut')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50/65 via-white to-violet-100/70 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-violet-200/80 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white border-r border-violet-200 h-full">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-violet-200/80 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-violet-700 hover:text-teal-700 rounded-lg hover:bg-violet-50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline text-teal-700 font-medium">{t(`role.${user.role}`)}</span>
              <span className="hidden sm:inline text-violet-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {activeNav?.label ?? t('tab.overview')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <div className="hidden sm:block">
              <LanguageSelector compact />
            </div>

            {primaryAction}

            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={t('notif.title')}
              className="relative p-2 text-violet-700 hover:text-teal-700 border border-violet-200 bg-white rounded-lg hover:bg-violet-50 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="ml-1 text-xs font-semibold text-violet-700 tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-violet-200 rounded-xl shadow-lg z-40 overflow-hidden">
                <div className="px-4 py-3 bg-gradient-to-r from-teal-50/70 to-violet-50/70 border-b border-violet-100 flex items-center justify-between">
                  <p className="text-xs font-semibold text-violet-900">{t('notif.title')}</p>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {t('notif.close')}
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-violet-100">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">{t('notif.empty')}</p>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 text-xs space-y-1 ${n.read ? 'bg-white' : 'bg-teal-50/45'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{n.title}</span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(n.id)}
                              className="text-[11px] font-medium text-teal-700 hover:underline cursor-pointer"
                            >
                              {t('notif.markRead')}
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600">{n.message}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateTime(n.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          <div className="sm:hidden mb-4">
            <LanguageSelector />
          </div>
          {children}
        </main>
      </div>
    </div>
  );
};
