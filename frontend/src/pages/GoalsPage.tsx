import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import api from '../lib/api';
import GoalBreakdownButton from '../components/GoalBreakdownButton';
import EmptyState from '../components/ui/EmptyState';

interface Goal {
  id: string;
  title: string;
  description: string | null;
  deadline: string | null;
  status: string;
  priority: string;
  created_at: string;
}

const goalSchema = z.object({
  title: z.string().min(1, 'Название обязательно'),
  description: z.string().optional(),
  deadline: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

type GoalForm = z.infer<typeof goalSchema>;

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
  active: 'Активна',
  completed: 'Завершена',
  archived: 'Архив',
};

export default function GoalsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);

  const { data: goals = [], isLoading } = useQuery<Goal[]>({
    queryKey: ['goals'],
    queryFn: async () => {
      const res = await api.get('/goals');
      return res.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (form: GoalForm) => {
      const body: Record<string, unknown> = {
        title: form.title,
        priority: form.priority,
      };
      if (form.description) body.description = form.description;
      if (form.deadline) body.deadline = form.deadline;
      const res = await api.post('/goals', body);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['goals'] });
      setShowModal(false);
      reset();
      toast.success('Цель создана');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/goals/${id}`);
    },
    onSuccess: async (_result, goalId) => {
      queryClient.removeQueries({ queryKey: ['goal', goalId] });
      await Promise.all(['goals', 'tasks', 'plans', 'time-entries'].map(
        (key) => queryClient.invalidateQueries({ queryKey: [key] }),
      ));
      toast.success('Цель и связанные задачи удалены');
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.input<typeof goalSchema>, unknown, GoalForm>({
    resolver: zodResolver(goalSchema),
    defaultValues: { priority: 'medium' },
  });

  const onSubmit = (data: GoalForm) => createMutation.mutate(data);

  return (
    <div className="max-w-4xl mx-auto p-4 lg:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 lg:mb-6">
        <h1 className="text-xl lg:text-2xl font-bold text-text-primary">Цели</h1>
        <button
          onClick={() => setShowModal(true)}
          className="w-full sm:w-auto px-4 py-2 bg-accent text-accent-text rounded-lg hover:bg-accent-hover transition min-h-[44px]"
        >
          Новая цель
        </button>
      </div>

      {isLoading && (
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 bg-bg rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {!isLoading && goals.length === 0 && (
        <EmptyState
          icon="🎯"
          title="Пока нет целей"
          description="Создайте цель и добавьте к ней планы."
          actionLabel="Создать цель"
          onAction={() => setShowModal(true)}
        />
      )}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {goals.map((goal) => (
          <article
            key={goal.id}
            className="bg-surface rounded-xl border border-border p-5 flex flex-col gap-3 transition focus-within:border-accent"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="truncate text-lg font-semibold text-text-primary">
                <Link to={`/goals/${goal.id}`} className="hover:text-indigo-300 hover:underline">{goal.title}</Link>
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                  priorityColors[goal.priority] ?? ''
                }`}
              >
                {priorityLabels[goal.priority] ?? goal.priority}
              </span>
            </div>

            {goal.description && (
              <p className="text-sm text-text-muted line-clamp-2">{goal.description}</p>
            )}

            <div className="flex gap-3 text-sm text-text-muted">
              {goal.deadline && <span>Срок: {goal.deadline.slice(0, 10)}</span>}
              <span>{statusLabels[goal.status] ?? goal.status}</span>
            </div>

            <div className="flex flex-wrap gap-2 mt-2">
              <GoalBreakdownButton goalId={goal.id} />
              <button
                onClick={() => deleteMutation.mutate(goal.id)}
                className="px-3 py-1.5 text-sm text-red-500 border border-red-500/30 rounded hover:bg-red-500/10 transition min-h-[44px]"
              >
                Удалить
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Создание цели */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-surface border border-border rounded-xl shadow-2xl p-4 lg:p-6 w-full lg:max-w-md mx-4">
            <h2 className="text-xl font-semibold mb-4 text-text-primary">Новая цель</h2>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 text-text-primary">Название</label>
                <input
                  {...register('title')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  placeholder="Введите название"
                />
                {errors.title && (
                  <p className="text-red-500 text-sm mt-1">{errors.title.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-text-primary">Описание</label>
                <textarea
                  {...register('description')}
                  rows={3}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  placeholder="Подробности цели"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-text-primary">Срок</label>
                <input
                  type="date"
                  {...register('deadline')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-text-primary">Приоритет</label>
                <select
                  {...register('priority')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                >
                  <option value="low">Низкий</option>
                  <option value="medium">Средний</option>
                  <option value="high">Высокий</option>
                </select>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 py-2 bg-accent text-accent-text rounded-lg hover:bg-accent-hover disabled:opacity-50 transition min-h-[44px]"
                >
                  {createMutation.isPending ? 'Создаём…' : 'Создать'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    reset();
                  }}
                  className="flex-1 py-2 border border-border text-text-muted hover:bg-bg rounded-lg transition min-h-[44px]"
                >
                  Отмена
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
