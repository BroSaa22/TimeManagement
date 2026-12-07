import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Toaster } from 'sonner';
import api, { onRefreshFailed } from './lib/api';
import { useAuthStore } from './stores/authStore';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import { PomodoroProvider } from './components/timer/PomodoroTimer';

const ChatAssistant = lazy(() => import('./components/llm/ChatAssistant'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const TasksPage = lazy(() => import('./pages/TasksPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const GoalDetailPage = lazy(() => import('./pages/GoalDetailPage'));
const KanbanPage = lazy(() => import('./pages/KanbanPage'));
const HabitsPage = lazy(() => import('./pages/HabitsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const BalancePage = lazy(() => import('./pages/BalancePage'));
const EisenhowerPage = lazy(() => import('./pages/EisenhowerPage'));

function AuthRedirectHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    const unsub = onRefreshFailed(() => navigate('/login', { replace: true }));
    if (useAuthStore.getState().isAuthenticated) {
      void api.get('/auth/me').catch(() => undefined);
    }
    return () => unsub?.();
  }, [navigate]);
  return null;
}

function AuthenticatedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <Suspense fallback={<p role="status" className="p-4 text-text-muted">Загрузка…</p>}>{children}</Suspense>
    </motion.div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<AuthenticatedRoute><LoginPage /></AuthenticatedRoute>} />
        <Route path="/register" element={<AuthenticatedRoute><RegisterPage /></AuthenticatedRoute>} />
        <Route path="/verify-email" element={<AuthenticatedRoute><VerifyEmailPage /></AuthenticatedRoute>} />
        <Route path="/forgot-password" element={<AuthenticatedRoute><ForgotPasswordPage /></AuthenticatedRoute>} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<PageTransition><DashboardPage /></PageTransition>} />
            <Route path="/tasks" element={<PageTransition><TasksPage /></PageTransition>} />
            <Route path="/goals" element={<PageTransition><GoalsPage /></PageTransition>} />
            <Route path="/goals/:id" element={<PageTransition><GoalDetailPage /></PageTransition>} />
            <Route path="/kanban" element={<PageTransition><KanbanPage /></PageTransition>} />
            <Route path="/habits" element={<PageTransition><HabitsPage /></PageTransition>} />
            <Route path="/balance" element={<PageTransition><BalancePage /></PageTransition>} />
            <Route path="/eisenhower" element={<PageTransition><EisenhowerPage /></PageTransition>} />
            <Route path="/settings" element={<PageTransition><SettingsPage /></PageTransition>} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AnimatePresence>
  );
}

export default function App() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const account = useAuthStore((s) => s.user?.id);
  return (
    <BrowserRouter>
      <AuthRedirectHandler />
      <PomodoroProvider key={account ?? 'guest'}><AnimatedRoutes /></PomodoroProvider>
      {isAuthenticated && <Suspense><ChatAssistant /></Suspense>}
      <Toaster position="top-right" richColors />
    </BrowserRouter>
  );
}
