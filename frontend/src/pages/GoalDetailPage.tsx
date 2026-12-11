import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import api from '../lib/api';
import GoalBreakdownButton from '../components/GoalBreakdownButton';
import EmptyState from '../components/ui/EmptyState';
import { taskPriorityBadge, type Quadrant } from '../lib/eisenhower';

interface Goal {
  id: string;
  title: string;
  description: string | null;
  deadline: string | null;
  status: string;
  priority: string;
  created_at: string;
}

interface Plan {
  id: string;
  goal_id: string;
  title: string;
  status: string;
  total_tasks: number;
  completed_tasks: number;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  estimated_minutes: number | null;
  plan_id: string | null;
  eisenhower_quadrant: Quadrant | null;
}

const priorityLabels: Record<string, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
};

const priorityColors: Record<string, string> = {
  low: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
  medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
  high: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
};

const statusLabels: Record<string, string> = {
  pending: 'В очереди',
  in_progress: 'В работе',
  completed: 'Выполнено',
};

type TaskEdits = Pick<Task, 'title' | 'description' | 'status' | 'due_date' | 'estimated_minutes'> & { priority?: string };

function TaskEditor({ task, pending, onSave, onCancel }: {
  task: Task;
  pending: boolean;
  onSave: (values: TaskEdits) => void;
  onCancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title')).trim();
    if (!title) return;
    const estimate = String(form.get('estimated_minutes') ?? '');
    onSave({
      title,
      description: String(form.get('description') ?? '').trim() || null,
      priority: task.eisenhower_quadrant ? undefined : String(form.get('priority')),
      status: String(form.get('status')),
      due_date: String(form.get('due_date') ?? '') || null,
      estimated_minutes: estimate ? Number(estimate) : null,
    });
  }

  return (
    <form className="space-y-3 rounded-lg border border-border bg-bg p-3" onSubmit={submit}>
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm sm:col-span-2">Название
          <input autoFocus required maxLength={200} name="title" defaultValue={task.title} className="workspace-input w-full" />
        </label>
        <div className="grid gap-1 text-sm sm:col-span-2">
          <label htmlFor="goal-task-description">Описание</label>
          <textarea id="goal-task-description" rows={2} name="description" defaultValue={task.description ?? ''} className="workspace-input w-full" />
        </div>
        <label className="grid gap-1 text-sm">Срок
          <input name="due_date" type="date" defaultValue={task.due_date?.slice(0, 10)} className="workspace-input w-full" />
        </label>
        <label className="grid gap-1 text-sm">Оценка (минуты)
          <input name="estimated_minutes" type="number" min={0} defaultValue={task.estimated_minutes ?? ''} className="workspace-input w-full" />
        </label>
        {task.eisenhower_quadrant ? (
          <div className="space-y-1 text-sm">
            <p>{taskPriorityBadge(task).label}</p>
            <Link to="/eisenhower" className="auth-link">Изменить в матрице</Link>
          </div>
        ) : <label className="grid gap-1 text-sm">Приоритет
          <select name="priority" defaultValue={task.priority} className="workspace-input w-full">
            {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        <label className="grid gap-1 text-sm">Статус
          <select name="status" defaultValue={task.status} className="workspace-input w-full">
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="workspace-primary" disabled={pending}>Сохранить</button>
        <button type="button" className="workspace-secondary" disabled={pending} onClick={onCancel}>Отмена</button>
      </div>
    </form>
  );
}

export default function GoalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [planTitle, setPlanTitle] = useState('');
  const [editingTask, setEditingTask] = useState<string | null>(null);

  const { data: goal, isLoading: goalLoading } = useQuery<Goal>({
    queryKey: ['goal', id],
    queryFn: async () => {
      const res = await api.get(`/goals/${id}`);
      return res.data;
    },
    enabled: !!id,
  });

  const { data: plans = [], isLoading: plansLoading } = useQuery<Plan[]>({
    queryKey: ['plans', id],
    queryFn: async () => {
      const res = await api.get('/plans', { params: { goal_id: id } });
      return res.data;
    },
    enabled: !!id,
  });

  const { data: tasks = [], isLoading: tasksLoading } = useQuery<Task[]>({
    queryKey: ['tasks', id],
    queryFn: async () => {
      const res = await api.get('/tasks', { params: { goal_id: id } });
      return res.data;
    },
    enabled: !!id,
  });

  const completeTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const res = await api.patch(`/tasks/${taskId}`, { status: 'completed' });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      toast.success('Задача выполнена ✓');
    },
  });

  const editTaskMutation = useMutation({
    mutationFn: ({ taskId, values }: { taskId: string; values: TaskEdits }) => api.patch(`/tasks/${taskId}`, values),
    onSuccess: async () => {
      await Promise.all(['tasks', 'plans'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      setEditingTask(null);
      toast.success('Задача обновлена');
    },
  });

  const createPlanMutation = useMutation({
    mutationFn: (title: string) => api.post('/plans', { goal_id: id, title }),
    onSuccess: () => {
      setPlanTitle('');
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
  });

  const progress = useMemo(() => {
    if (tasks.length === 0) return 0;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    return Math.round((completed / tasks.length) * 100);
  }, [tasks]);

  const tasksByPlan = useMemo(() => {
    const map: Record<string, Task[]> = {};
    plans.forEach((plan) => {
      map[plan.id] = tasks.filter((t) => t.plan_id === plan.id);
    });
    return map;
  }, [plans, tasks]);

  const tasksWithoutPlan = tasks.filter((task) => task.plan_id === null);
  const renderTask = (task: Task) => {
    const badge = taskPriorityBadge(task);
    return editingTask === task.id ? (
      <TaskEditor key={task.id} task={task} pending={editTaskMutation.isPending}
        onSave={(values) => editTaskMutation.mutate({ taskId: task.id, values })}
        onCancel={() => setEditingTask(null)} />
    ) : (
      <div
        key={task.id}
        className="flex flex-wrap items-center justify-between gap-2 p-3 bg-bg rounded-lg"
      >
        <div className="min-w-0">
          <p
            className={`font-medium truncate ${
              task.status === 'completed'
                ? 'line-through text-text-muted'
                : 'text-text-primary'
            }`}
          >
            {task.title}
          </p>
          {task.description && <p className="mt-1 break-words text-xs text-text-muted">{task.description}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-muted">
            <span
              className={`px-2 py-0.5 rounded-full font-medium ${
                badge.color
              }`}
            >
              {badge.label}
            </span>
            {task.due_date && <span>Срок: {task.due_date.slice(0, 10)}</span>}
            {task.estimated_minutes && (
              <span>~{task.estimated_minutes} мин</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="workspace-secondary text-xs" onClick={() => setEditingTask(task.id)} aria-label={`Редактировать «${task.title}»`}>Редактировать</button>
          {task.status !== 'completed' && (
            <button
              onClick={() => completeTaskMutation.mutate(task.id)}
              className="px-3 py-1.5 text-sm bg-accent text-accent-text rounded hover:bg-accent-hover transition shrink-0"
            >
              Выполнено
            </button>
          )}
        </div>
      </div>
    );
  };

  const isLoading = goalLoading || plansLoading || tasksLoading;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <button
        onClick={() => navigate('/goals')}
        className="mb-4 text-sm text-text-muted hover:text-text-primary flex items-center gap-1"
      >
        ← Назад
      </button>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-8 w-1/2 bg-bg rounded animate-pulse" />
          <div className="h-4 w-1/3 bg-bg rounded animate-pulse" />
          <div className="h-32 bg-bg rounded animate-pulse" />
        </div>
      ) : !goal ? (
        <EmptyState icon="🎯" title="Цель не найдена" description="" />
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold text-text-primary">{goal.title}</h1>
              {goal.description && (
                <p className="text-text-muted mt-1">{goal.description}</p>
              )}
              <div className="flex flex-wrap gap-2 mt-3 text-sm">
                <span
                  className={`px-2 py-0.5 rounded-full font-medium ${
                    priorityColors[goal.priority] ?? ''
                  }`}
                >
                  {priorityLabels[goal.priority] ?? goal.priority}
                </span>
                {goal.deadline && <span className="text-text-muted">Срок: {goal.deadline}</span>}
              </div>
            </div>
            <GoalBreakdownButton goalId={goal.id} hasPlans={plans.length > 0} />
          </div>

          <div className="bg-surface border border-border rounded-lg p-4 mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium text-text-primary">Прогресс цели</span>
              <span className="text-sm text-text-muted">{progress}%</span>
            </div>
            <div className="h-2 bg-bg rounded-full overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-sm text-text-muted mt-2">
              {tasks.filter((t) => t.status === 'completed').length} из {tasks.length} задач выполнено
            </p>
          </div>

          {tasksWithoutPlan.length > 0 && (
            <section className="bg-surface border border-border rounded-lg p-4 mb-6">
              <h2 className="text-lg font-semibold text-text-primary mb-3">Задачи без плана</h2>
              <div className="space-y-2">{tasksWithoutPlan.map(renderTask)}</div>
            </section>
          )}

          <h2 className="text-lg font-semibold text-text-primary mb-4">Планы</h2>
          <form
            className="mb-5 flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (planTitle.trim()) createPlanMutation.mutate(planTitle.trim());
            }}
          >
            <input name="plan-title" className="auth-input" aria-label="Название плана" placeholder="Название плана" maxLength={200} value={planTitle} onChange={(event) => setPlanTitle(event.target.value)} />
            <button type="submit" className="auth-submit sm:w-auto sm:shrink-0" disabled={createPlanMutation.isPending || !planTitle.trim()}>Добавить план</button>
          </form>

          {plans.length === 0 ? (
            <EmptyState
              icon="📋"
              title="Пока нет планов"
              description="Добавьте план, чтобы сгруппировать задачи по шагам."
            />
          ) : (
            <div className="space-y-6">
              {plans.map((plan) => {
                const planTasks = tasksByPlan[plan.id] ?? [];
                const planProgress =
                  planTasks.length === 0
                    ? 0
                    : Math.round(
                        (planTasks.filter((t) => t.status === 'completed').length /
                          planTasks.length) *
                          100,
                      );
                return (
                  <div
                    key={plan.id}
                    className="bg-surface border border-border rounded-lg p-4"
                  >
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div>
                        <h3 className="font-semibold text-text-primary">{plan.title}</h3>
                        <p className="text-sm text-text-muted">
                          {statusLabels[plan.status] ?? plan.status} · {plan.completed_tasks} из{' '}
                          {plan.total_tasks} задач
                        </p>
                      </div>
                      <span className="text-sm font-medium text-text-muted shrink-0">
                        {planProgress}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-bg rounded-full overflow-hidden mb-4">
                      <div
                        className="h-full bg-accent transition-all"
                        style={{ width: `${planProgress}%` }}
                      />
                    </div>

                    {planTasks.length === 0 ? (
                      <p className="text-sm text-text-muted">Нет задач</p>
                    ) : (
                      <div className="space-y-2">
                        {planTasks.map(renderTask)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
