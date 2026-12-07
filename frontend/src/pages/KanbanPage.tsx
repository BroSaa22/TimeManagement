import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  KeyboardSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDroppable,
  closestCenter,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import api from '../lib/api';
import EmptyState from '../components/ui/EmptyState';
import Dropdown from '../components/ui/Dropdown';
import TaskPlanField, { useTaskPlans } from '../components/TaskPlanField';
import { taskPriorityBadge, type Quadrant } from '../lib/eisenhower';

interface Task {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  eisenhower_quadrant: Quadrant | null;
  due_date: string | null;
  estimated_minutes: number | null;
  created_at: string;
}

interface Goal {
  id: string;
  title: string;
}

const columns = [
  { id: 'pending', title: 'К выполнению' },
  { id: 'in_progress', title: 'В работе' },
  { id: 'completed', title: 'Выполнено' },
];

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Введите название'),
  description: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  due_date: z.string().optional(),
  estimated_minutes: z.coerce.number().min(0).optional(),
  plan_id: z.string().optional(),
});

type TaskFormValues = z.infer<typeof taskSchema>;

function SortableTask({ task }: { task: Task }) {
  const badge = taskPriorityBadge(task);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="bg-surface rounded-lg shadow-sm border border-border p-3 cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow touch-none"
    >
      <p className="font-medium text-sm text-text-primary">{task.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <span
          className={`px-2 py-0.5 rounded-full font-medium ${
            badge.color
          }`}
        >
          {badge.label}
        </span>
        {task.due_date && <span>{task.due_date.slice(0, 10)}</span>}
      </div>
    </div>
  );
}

function Column({
  columnId,
  title,
  tasks,
  onAddClick,
}: {
  columnId: string;
  title: string;
  tasks: Task[];
  onAddClick: (status: string) => void;
}) {
  const { setNodeRef: droppableRef } = useDroppable({
    id: columnId,
    disabled: false,
  });
  const ids = useMemo(() => tasks.map((t) => t.id), [tasks]);

  return (
    <div className="flex flex-col bg-bg border border-border rounded-xl p-4 min-h-[400px]">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-text-primary">{title} <span className="text-sm text-text-muted">{tasks.length}</span></h2>
        <button type="button" className="rounded px-3 text-xl text-indigo-300 hover:bg-surface" aria-label={`Добавить задачу в «${title}»`} onClick={() => onAddClick(columnId)}>+</button>
      </div>
      <div ref={droppableRef} className="space-y-3 flex-1 min-h-[50px]">
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <SortableTask key={task.id} task={task} />
          ))}
        </SortableContext>
        {tasks.length === 0 && (
          <EmptyState
            icon="📋"
            title="Перетащите задачу сюда"
            description=""
          />
        )}
      </div>
    </div>
  );
}

function CreateTaskModal({
  status,
  goalId,
  onClose,
  onSuccess,
}: {
  status: string;
  goalId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: plans = [], isLoading: plansLoading } = useTaskPlans(goalId, true);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.input<typeof taskSchema>, unknown, TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: { priority: 'medium' },
  });

  const createMutation = useMutation({
    mutationFn: async (form: TaskFormValues) => {
      const body: Record<string, unknown> = {
        title: form.title,
        status,
        priority: form.priority,
      };
      if (form.description) body.description = form.description;
      if (form.due_date) body.due_date = form.due_date;
      if (goalId && form.plan_id) body.plan_id = form.plan_id;
      if (form.estimated_minutes) body.estimated_minutes = form.estimated_minutes;
      const res = await api.post('/tasks', body);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      reset();
      onSuccess();
    },
  });

  const onSubmit = (data: TaskFormValues) => createMutation.mutate(data);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-2xl lg:p-6">
        <h2 className="text-xl font-semibold mb-4 text-text-primary">Новая задача</h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-text-primary">Название</label>
            <input
              {...register('title')}
              className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
              placeholder="Введите название"
            />
            {errors.title && (
              <p className="text-red-500 text-sm mt-1">{errors.title.message}</p>
            )}
          </div>

          {goalId && <TaskPlanField plans={plans} loading={plansLoading} registration={register('plan_id')} />}

          <div>
            <label className="block text-sm font-medium mb-1 text-text-primary">
              Описание <span className="text-text-muted">(необязательно)</span>
            </label>
            <textarea
              {...register('description')}
              className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
              rows={2}
              placeholder="Краткое описание"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-text-primary">Приоритет</label>
            <select
              {...register('priority')}
              className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
            >
              <option value="low">Низкий</option>
              <option value="medium">Средний</option>
              <option value="high">Высокий</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1 text-text-primary">Срок</label>
              <input
                type="date"
                {...register('due_date')}
                className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-text-primary">
                Оценка (минуты)
              </label>
              <input
                type="number"
                min={0}
                {...register('estimated_minutes')}
                className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                placeholder="30"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={createMutation.isPending || (!!goalId && !plans.length)}
              className="flex-1 py-2 bg-accent text-accent-text rounded-lg hover:bg-accent-hover disabled:opacity-50 transition"
            >
              {createMutation.isPending ? 'Создаём…' : 'Создать'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 border border-border text-text-muted hover:bg-surface-hover rounded-lg transition"
            >
              Отмена
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function KanbanPage() {
  const queryClient = useQueryClient();
  const [goalId, setGoalId] = useState<string>('');
  const [optimisticMoves, setOptimisticMoves] = useState<Record<string, string>>({});
  const [modalState, setModalState] = useState<{ open: boolean; status: string }>({
    open: false,
    status: 'pending',
  });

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

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await api.patch(`/tasks/${id}`, { status });
      return res.data;
    },
    onMutate: ({ id, status }) => {
      setOptimisticMoves((previous) => ({ ...previous, [id]: status }));
    },
    onSettled: async (_data, _error, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['plans'] }),
      ]);
      setOptimisticMoves((previous) => {
        const remaining = { ...previous };
        delete remaining[id];
        return remaining;
      });
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const taskId = active.id as string;
    if (!over || optimisticMoves[taskId]) return;
    const targetId = String(over.id);
    const targetStatus = columns.find((column) => column.id === targetId)?.id
      ?? optimisticMoves[targetId]
      ?? tasks.find((task) => task.id === targetId)?.status;
    if (targetStatus && tasks.find((task) => task.id === taskId)?.status !== targetStatus) {
      statusMutation.mutate({ id: taskId, status: targetStatus });
    }
  };

  const grouped = useMemo(() => {
    const map: Record<string, Task[]> = { pending: [], in_progress: [], completed: [] };
    tasks.forEach((t) => {
      const status = optimisticMoves[t.id] ?? t.status;
      if (map[status]) map[status].push(t);
    });
    return map;
  }, [tasks, optimisticMoves]);

  const openModal = (status: string) => setModalState({ open: true, status });
  const closeModal = () => setModalState({ open: false, status: 'pending' });

  return (
    <div className="p-4 lg:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-2 gap-4">
        <h1 className="text-xl lg:text-2xl font-bold text-text-primary">Канбан</h1>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <Dropdown
            value={goalId}
            onChange={setGoalId}
            options={[{ value: '', label: 'Все цели' }, ...goals.map(g => ({ value: g.id, label: g.title }))]}
            placeholder="Все цели"
            className="w-full lg:min-w-[180px]"
          />
          <button
            onClick={() => openModal('pending')}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 py-2 font-medium text-accent-text hover:bg-accent-hover sm:w-auto"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Новая задача
          </button>
        </div>
      </div>
      <p className="text-sm text-text-muted mb-6">
        Перетащите задачу в другую колонку, чтобы поменять её статус.
      </p>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="min-h-[400px] bg-bg rounded-xl p-4">
              <div className="h-6 w-32 bg-bg border border-border rounded animate-pulse mb-4" />
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, j) => (
                  <div key={j} className="h-16 bg-bg border border-border rounded-lg animate-pulse" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <div className="flex lg:grid lg:grid-cols-3 gap-4 overflow-x-auto snap-x snap-mandatory lg:snap-none pb-4 lg:pb-0">
            {columns.map((col) => (
              <div key={col.id} className="min-w-[260px] flex-1 snap-start lg:min-w-0">
                <Column
                  columnId={col.id}
                  title={col.title}
                  tasks={grouped[col.id]}
                  onAddClick={openModal}
                />
              </div>
            ))}
          </div>
        </DndContext>
      )}

      {modalState.open && (
        <CreateTaskModal
          status={modalState.status}
          goalId={goalId}
          onClose={closeModal}
          onSuccess={closeModal}
        />
      )}
    </div>
  );
}
