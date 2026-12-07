import { useEffect, useState } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import Avatar from '../components/ui/Avatar';
import { PomodoroDock } from './timer/PomodoroTimer';

const navigation = [
  { title: 'Планирование', items: [
    { to: '/dashboard', label: 'Обзор', icon: '◷' },
    { to: '/tasks', label: 'Задачи', icon: '✓' },
    { to: '/eisenhower', label: 'Матрица Эйзенхауэра', icon: '⊞' },
    { to: '/kanban', label: 'Доска', icon: '▤' },
    { to: '/goals', label: 'Цели', icon: '◎' },
  ] },
  { title: 'Самоанализ', items: [
    { to: '/balance', label: 'Колесо баланса', icon: '◉' },
    { to: '/habits', label: 'Привычки', icon: '↻' },
  ] },
  { title: 'Аккаунт', items: [{ to: '/settings', label: 'Настройки', icon: '⚙' }] },
];

export default function Layout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => {
    if (!sidebarOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [sidebarOpen]);

  return (
    <div className="flex h-[100dvh] bg-bg">
      {/* Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="primary-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-border bg-surface text-white transition-transform duration-300 lg:visible lg:static lg:translate-x-0 ${
          sidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        {/* Logo */}
        <div className="flex h-16 items-center justify-between border-b border-border px-6">
          <span className="text-xl font-bold tracking-tight text-white">
            Chronos
          </span>
          <button type="button" className="px-3 text-xl lg:hidden" aria-label="Закрыть меню" onClick={() => setSidebarOpen(false)}>×</button>
        </div>

        {/* Nav links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Основная навигация">
          {navigation.map((group) => (
            <div key={group.title} className="mb-5">
              <p className="mb-2 px-3 text-xs font-medium text-text-muted">{group.title}</p>
              {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/dashboard'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-violet-400/15 text-violet-100'
                    : 'text-text-muted hover:bg-surface-hover hover:text-white'
                }`
              }
            >
              <span aria-hidden="true" className="w-5 text-center text-base text-violet-300">{item.icon}</span>
              {item.label}
            </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* User section */}
        <div className="border-t border-slate-800 px-4 py-4">
          <div className="mb-3 flex items-center gap-3">
            <Avatar url={user?.avatar_url ?? null} name={user?.name ?? ''} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">
                {user?.name ?? 'Пользователь'}
              </p>
              <p className="truncate text-xs text-slate-400">
                {user?.email}
              </p>
            </div>
          </div>
          <button
            onClick={() => logout()}
            className="w-full rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
          >
            Выйти
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header className="z-20 flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-900"
            aria-label="Открыть меню"
            aria-expanded={sidebarOpen}
            aria-controls="primary-sidebar"
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div className="flex items-center gap-3 bg-surface border border-border rounded-full px-3 py-2">
            <span className="text-sm font-medium text-white">{user?.name}</span>
            <Avatar url={user?.avatar_url ?? null} name={user?.name ?? ''} size={32} />
          </div>
        </header>
        <PomodoroDock />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-bg z-0 px-4 py-4 lg:px-6 lg:py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
