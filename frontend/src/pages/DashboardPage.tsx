import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import { useEffect, useState } from 'react';
import { addDays, format, startOfDay } from 'date-fns';
import { Link } from 'react-router-dom';
import PomodoroTimer from '../components/timer/PomodoroTimer';
import api from '../lib/api';
import EmptyState from '../components/ui/EmptyState';
import { useAuthStore } from '../stores/authStore';
import BalanceOverview from '../components/BalanceOverview';
import { taskPriorityBadge, type Quadrant } from '../lib/eisenhower';

interface Task {
  id: string;
  title: string;
  status: string;
  priority: string;
  eisenhower_quadrant: Quadrant | null;
}

interface Goal {
  id: string;
  title: string;
  status: string;
}

interface Plan {
  id: string;
  goal_id: string;
  title: string;
  total_tasks: number;
  completed_tasks: number;
}

interface TimeEntry {
  started_at: string;
  ended_at: string | null;
  duration_sec: number | null;
  target_seconds: number | null;
}

function Skeleton() {
  return <div className="animate-pulse bg-bg rounded h-4 w-3/4" />;
}

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="bg-surface rounded-xl border border-border p-4 lg:p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-lg text-text-primary">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const dayStart = startOfDay(new Date());
  const today = format(dayStart, 'yyyy-MM-dd');
  const userId = useAuthStore((state) => state.user?.id);
  const { data: todayTasks = [], isLoading: tasksLoading } = useQuery<Task[]>({
    queryKey: ['tasks', 'today', today],
    queryFn: async () => {
      const res = await api.get('/tasks/today', { params: { day: today } });
      return res.data;
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/tasks/${id}`, { status: 'completed' });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
  });

  const { data: plans = [], isLoading: plansLoading } = useQuery<Plan[]>({
    queryKey: ['plans'],
    queryFn: async () => {
      const res = await api.get('/plans');
      return res.data;
    },
  });

  const { data: activeGoals = [], isLoading: goalsLoading } = useQuery<Goal[]>({
    queryKey: ['goals', 'active'],
    queryFn: async () => {
      const res = await api.get('/goals?status=active');
      return res.data;
    },
  });

  const { data: timeEntries = [], isLoading: timeLoading } = useQuery<TimeEntry[]>({
    queryKey: ['time-entries'],
    queryFn: async () => {
      const res = await api.get('/time-entries');
      return res.data;
    },
  });

  const dailyReviewKey = `daily-review-${userId}-${today}`;
  const [cachedReview, setCachedReview] = useState<string | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem(dailyReviewKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { timestamp: number; content: string };
      const age = Date.now() - parsed.timestamp;
      if (age < 24 * 60 * 60 * 1000) {
        setCachedReview(parsed.content);
      } else {
        localStorage.removeItem(dailyReviewKey);
      }
    } catch {
      localStorage.removeItem(dailyReviewKey);
    }
  }, [dailyReviewKey]);

  const dailyReviewMutation = useMutation<{ content: string }, Error>({
    mutationFn: async () => {
      const res = await api.post('/llm/daily-review');
      return res.data;
    },
    onSuccess: (data) => {
      if (data.content) {
        localStorage.setItem(
          dailyReviewKey,
          JSON.stringify({ content: data.content, timestamp: Date.now() })
        );
        setCachedReview(data.content);
      }
    },
  });

  const goalsWithProgress = activeGoals.map((goal) => {
    const goalPlans = plans.filter((p) => p.goal_id === goal.id);
    const total = goalPlans.reduce((s, p) => s + p.total_tasks, 0);
    const completed = goalPlans.reduce((s, p) => s + p.completed_tasks, 0);
    return { ...goal, total, completed, progress: total > 0 ? (completed / total) * 100 : 0 };
  });

  const totalSec = timeEntries.reduce((sum, entry) => {
    const start = Date.parse(entry.started_at);
    const end = start + (entry.duration_sec ?? 0) * 1000;
    const overlap = Math.min(end, addDays(dayStart, 1).getTime()) - Math.max(start, dayStart.getTime());
    return sum + Math.max(0, overlap) / 1000;
  }, 0);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const focusSessions = timeEntries.filter((entry) => entry.target_seconds
    && (entry.duration_sec ?? 0) >= entry.target_seconds
    && entry.ended_at && format(new Date(entry.ended_at), 'yyyy-MM-dd') === today).length;

  return (
    <div className="max-w-5xl mx-auto p-4 lg:p-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Обзор</h1>
        <Link className="workspace-secondary" to="/eisenhower">Приоритеты дня</Link>
      </header>

      {/* Pomodoro */}
      <div className="mb-4 lg:mb-5">
        <Card title="Таймер Pomodoro">
          <PomodoroTimer />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
        {/* 1. Задачи на сегодня */}
        <Card title="Задачи на сегодня" action={<Link className="auth-link text-sm" to="/tasks">Все задачи</Link>}>
          {tasksLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} />)}
            </div>
          ) : todayTasks.length === 0 ? (
            <EmptyState
              icon="✅"
              title="На сегодня задач нет"
              description=""
            />
          ) : (
            <ul className="space-y-2">
              {todayTasks.map((task) => {
                const badge = taskPriorityBadge(task);
                return (
                  <li
                    key={task.id}
                    className="flex items-center gap-3 bg-bg rounded-lg px-3 py-2"
                  >
                    <input
                      name="complete-task"
                      type="checkbox"
                      checked={task.status === 'completed'}
                      disabled={completeMutation.isPending}
                      aria-label={`Завершить «${task.title}»`}
                      onChange={() => completeMutation.mutate(task.id)}
                      className="w-4 h-4 rounded border-border accent-accent cursor-pointer"
                    />
                    <span
                      className={`flex-1 text-sm ${
                        task.status === 'completed' ? 'line-through text-text-muted' : 'text-text-primary'
                      }`}
                    >
                      {task.title}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.color}`}>{badge.label}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* 2. Активные цели */}
        <Card title="Активные цели" action={<Link className="auth-link text-sm" to="/goals">Все цели</Link>}>
          {goalsLoading || plansLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} />)}
            </div>
          ) : goalsWithProgress.length === 0 ? (
            <EmptyState
              icon="🎯"
              title="Активных целей пока нет"
              description=""
            />
          ) : (
            <div className="space-y-3">
              {goalsWithProgress.map((goal) => (
                <div key={goal.id} className="bg-bg rounded-lg p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-sm text-text-primary truncate">{goal.title}</span>
                    <span className="text-xs text-text-muted ml-2 shrink-0">
                      {goal.completed}/{goal.total}
                    </span>
                  </div>
                  <div className="w-full bg-bg rounded-full h-2">
                    <div
                      className="bg-accent h-2 rounded-full transition-all"
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* 3. Отработано сегодня */}
        <Card title="Учтено сегодня">
          {timeLoading ? (
            <Skeleton />
          ) : (
            <p className="text-3xl font-bold text-text-primary">
              {hours} ч {minutes} мин
            </p>
          )}
          <p className="text-sm text-text-muted">Завершено фокус-сессий: {focusSessions}</p>
        </Card>

        {/* 4. AI-обзор дня */}
        <Card
          title="Разбор дня"
          action={
            <button
              onClick={() => dailyReviewMutation.mutate()}
              disabled={dailyReviewMutation.isPending}
              className="text-sm px-3 py-1.5 bg-accent text-accent-text rounded-lg hover:bg-accent-hover transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {dailyReviewMutation.isPending ? 'Готовим…' : 'Создать обзор'}
            </button>
          }
        >
          {dailyReviewMutation.isPending ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} />)}
            </div>
          ) : dailyReviewMutation.isError ? (
            <p className="text-red-500 text-center py-4">
              Не удалось сгенерировать. Попробуйте позже.
            </p>
          ) : cachedReview ? (
            <div className="prose prose-sm max-w-none text-text-primary dark:prose-invert">
              <ReactMarkdown>{cachedReview}</ReactMarkdown>
            </div>
          ) : dailyReviewMutation.isSuccess ? (
            <p className="text-text-muted text-center py-4">
              Обзор пуст. Попробуйте сгенерировать снова.
            </p>
          ) : (
            <p className="text-sm text-text-muted">Сводка по задачам и времени за день.</p>
          )}
        </Card>

        <div className="lg:col-span-2">
          <Card title="Колесо баланса" action={<Link className="auth-link text-sm" to="/balance">К оценкам</Link>}>
            <BalanceOverview />
          </Card>
        </div>
      </div>
    </div>
  );
}
