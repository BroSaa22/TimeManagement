import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import EmptyState from '../components/ui/EmptyState';
import Dropdown from '../components/ui/Dropdown';
import TaskPlanField, { useTaskPlans } from '../components/TaskPlanField';
import { taskPriorityBadge, type Quadrant } from '../lib/eisenhower';

interface Goal {
  id: string;
  title: string;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskForm['status'];
  priority: TaskForm['priority'];
  eisenhower_quadrant: Quadrant | null;
  due_date: string | null;
  estimated_minutes: number | null;
}

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Название обязательно'),
  description: z.string().trim(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['pending', 'in_progress', 'completed']).default('pending'),
  due_date: z.string().optional(),
  goal_id: z.string().optional(),
  plan_id: z.string().optional(),
  estimated_minutes: z.union([z.literal(''), z.coerce.number().int().min(0)]),
});

type TaskForm = z.infer<typeof taskSchema>;

export default function TasksPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [goalId, setGoalId] = useState<string>('');
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<z.input<typeof taskSchema>, unknown, TaskForm>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: '', description: '', priority: 'medium', status: 'pending',
      goal_id: '', plan_id: '', due_date: '', estimated_minutes: '',
    },
  });

  const formGoalId = watch('goal_id') ?? '';
  const { data: plans = [], isLoading: plansLoading } = useTaskPlans(formGoalId, showModal && !editingTask);

  const { data: goals = [] } = useQuery<Goal[]>({
    queryKey: ['goals'],
    queryFn: async () => {
      const res = await api.get('/goals');
      return res.data;
    },
  });

  const { data: tasks = [], isLoading } = useQuery<Task[]>({
    queryKey: ['tasks', goalId],
    queryFn: async () => {
      const params = goalId ? { goal_id: goalId } : {};
      const res = await api.get('/tasks', { params });
      return res.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async ({ form, task }: { form: TaskForm; task: Task | null }) => {
      const body = {
        title: form.title,
        description: form.description || null,
        priority: form.priority,
        due_date: form.due_date || null,
        estimated_minutes: form.estimated_minutes === '' ? null : form.estimated_minutes,
      };
      if (task) {
        await api.patch(`/tasks/${task.id}`, {
          ...body,
          title: body.title === task.title ? undefined : body.title,
          priority: task.eisenhower_quadrant || body.priority === task.priority ? undefined : body.priority,
          due_date: body.due_date === (task.due_date?.slice(0, 10) ?? null) ? undefined : body.due_date,
          status: form.status === task.status ? undefined : form.status,
        });
        return;
      }
      await api.post('/tasks', {
        ...body,
        goal_id: form.goal_id || null,
        plan_id: form.goal_id && form.plan_id ? form.plan_id : null,
      });
    },
    onSuccess: (_response, { task }) => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      setShowModal(false);
      toast.success(task ? 'Задача обновлена' : 'Задача создана');
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Task['status'] }) =>
      (await api.patch<Task>(`/tasks/${id}`, { status })).data,
    onSuccess: (updated) => {
      queryClient.setQueryData<Task[]>(['tasks', goalId], (list) =>
        list?.map((task) => task.id === updated.id ? updated : task),
      );
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      toast.success(updated.status === 'completed' ? 'Задача выполнена' : 'Задача возвращена к выполнению');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/tasks/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      toast.success('Задача удалена');
    },
  });

  const openTaskForm = (task: Task | null = null) => {
    reset({
      title: task?.title ?? '',
      description: task?.description ?? '',
      status: task?.status ?? 'pending',
      priority: task?.priority ?? 'medium',
      due_date: task?.due_date?.slice(0, 10) ?? '',
      estimated_minutes: task?.estimated_minutes ?? '',
      goal_id: task ? '' : goalId,
      plan_id: '',
    });
    setEditingTask(task);
    setShowModal(true);
  };

  return (
    <div className="max-w-3xl mx-auto p-4 lg:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 lg:mb-6">
        <h1 className="text-xl lg:text-2xl font-bold text-text-primary">Задачи</h1>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <Dropdown
            value={goalId}
            onChange={setGoalId}
            options={[{ value: '', label: 'Все цели' }, ...goals.map((g) => ({ value: g.id, label: g.title }))]}
            placeholder="Все цели"
            className="w-full lg:min-w-[180px]"
          />
          <button
            onClick={() => openTaskForm()}
            className="w-full sm:w-auto px-4 py-2 bg-accent hover:bg-accent-hover text-accent-text rounded-lg font-medium transition min-h-[44px]"
          >
            Новая задача
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 bg-bg rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {!isLoading && tasks.length === 0 && (
        <EmptyState
          icon="✅"
          title="Задач пока нет"
          description="Добавьте первую задачу"
          actionLabel="Создать задачу"
          onAction={() => openTaskForm()}
        />
      )}

      {!isLoading && tasks.length > 0 && (
        <div className="space-y-3">
          {tasks.map((task) => {
            const badge = taskPriorityBadge(task);
            return (
              <div
                key={task.id}
                className={`flex flex-col lg:flex-row lg:items-center lg:justify-between p-4 rounded-lg border ${
                  task.status === 'completed'
                    ? 'bg-bg opacity-60'
                    : 'bg-surface border-border'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <p
                    className={`font-medium truncate ${
                      task.status === 'completed' ? 'line-through text-text-muted' : 'text-text-primary'
                    }`}
                  >
                    {task.title}
                  </p>
                  {task.description && (
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm text-text-muted">{task.description}</p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-muted">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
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
                <div className="flex flex-wrap gap-2 ml-0 mt-3 lg:ml-4 lg:mt-0 lg:shrink-0">
                  <button
                    type="button"
                    onClick={() => openTaskForm(task)}
                    aria-label={`Редактировать «${task.title}»`}
                    className="px-3 py-1.5 text-sm text-text-primary border border-border rounded hover:bg-bg transition min-h-[44px]"
                  >
                    Редактировать
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending || deleteMutation.isPending}
                    onClick={() => statusMutation.mutate({ id: task.id, status: task.status === 'completed' ? 'pending' : 'completed' })}
                    className={`min-h-[44px] rounded px-3 py-1.5 text-sm transition disabled:opacity-50 ${task.status === 'completed'
                      ? 'border border-border text-text-primary hover:bg-surface'
                      : 'bg-accent text-accent-text hover:bg-accent-hover'}`}
                  >
                    {task.status === 'completed' ? 'Вернуть к выполнению' : 'Выполнить'}
                  </button>
                  <button
                    disabled={statusMutation.isPending || deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(task.id)}
                    className="px-3 py-1.5 text-sm text-red-500 border border-red-500/30 rounded hover:bg-red-500/10 transition min-h-[44px]"
                  >
                    Удалить
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-2xl lg:p-6">
            <h2 className="text-xl font-semibold mb-4 text-text-primary">{editingTask ? 'Редактирование задачи' : 'Новая задача'}</h2>
            <form onSubmit={handleSubmit((form) => saveMutation.mutate({ form, task: editingTask }))} className="space-y-4">
              <div>
                <label htmlFor="task-title" className="block text-sm font-medium mb-1 text-text-primary">Название</label>
                <input
                  id="task-title"
                  {...register('title')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  placeholder="Введите название"
                />
                {errors.title && (
                  <p className="text-red-500 text-sm mt-1">{errors.title.message}</p>
                )}
              </div>

              {!editingTask && (
                <div>
                  <label htmlFor="task-goal" className="block text-sm font-medium text-text-primary">Цель</label>
                  <select
                    id="task-goal"
                    {...register('goal_id', { onChange: () => setValue('plan_id', '') })}
                    className="mt-1 w-full border border-border bg-bg text-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  >
                    <option value="">Без цели</option>
                    {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                  </select>
                </div>
              )}

              {!editingTask && formGoalId && (
                <TaskPlanField plans={plans} loading={plansLoading} registration={register('plan_id')} optional />
              )}

              <div>
                <label htmlFor="task-description" className="block text-sm font-medium mb-1 text-text-primary">Подробное описание</label>
                <textarea
                  id="task-description"
                  {...register('description')}
                  rows={4}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              {editingTask?.eisenhower_quadrant ? (
                <p className="text-sm text-text-muted">
                  {taskPriorityBadge(editingTask).label}
                  {' · '}
                  <Link to="/eisenhower" className="auth-link">Изменить в матрице</Link>
                </p>
              ) : <div>
                <label htmlFor="task-priority" className="block text-sm font-medium mb-1 text-text-primary">Приоритет</label>
                <select
                  id="task-priority"
                  {...register('priority')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                >
                  <option value="low">Низкий</option>
                  <option value="medium">Средний</option>
                  <option value="high">Высокий</option>
                </select>
              </div>}

              {editingTask && (
                <div>
                  <label htmlFor="task-status" className="block text-sm font-medium text-text-primary">Статус</label>
                  <select
                    id="task-status"
                    {...register('status')}
                    className="mt-1 w-full border border-border bg-bg text-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  >
                    <option value="pending">К выполнению</option>
                    <option value="in_progress">В работе</option>
                    <option value="completed">Выполнено</option>
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="task-due-date" className="block text-sm font-medium mb-1 text-text-primary">Срок</label>
                <input
                  id="task-due-date"
                  type="date"
                  {...register('due_date')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div>
                <label htmlFor="task-estimated-minutes" className="block text-sm font-medium mb-1 text-text-primary">
                  Оценка (минуты)
                </label>
                <input
                  id="task-estimated-minutes"
                  type="number"
                  min={0}
                  {...register('estimated_minutes')}
                  className="w-full border border-border bg-bg text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  placeholder="30"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="flex-1 py-2 bg-accent text-accent-text rounded-lg hover:bg-accent-hover disabled:opacity-50 transition min-h-[44px]"
                >
                  {editingTask ? 'Сохранить' : 'Создать'}
                </button>
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={() => setShowModal(false)}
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
