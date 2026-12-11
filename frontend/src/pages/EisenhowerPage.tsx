import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import api from '../lib/api';
import { quadrants, type Quadrant } from '../lib/eisenhower';

interface Task {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  completed_at: string | null;
  eisenhower_quadrant: Quadrant | null;
}

const matrixKey = ['tasks', 'matrix'] as const;

function quadrantOf(task: Task, urgencyCutoff: string): Quadrant {
  if (task.eisenhower_quadrant) return task.eisenhower_quadrant;
  const urgent = Boolean(task.due_date && task.due_date.slice(0, 10) <= urgencyCutoff);
  if (task.priority === 'high') return urgent ? 'do' : 'schedule';
  return urgent ? 'delegate' : 'eliminate';
}

export default function EisenhowerPage() {
  const cache = useQueryClient();
  const [newIn, setNewIn] = useState<Quadrant | null>(null);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const now = new Date();
  const today = format(now, 'yyyy-MM-dd');
  const cutoff = format(addDays(now, 1), 'yyyy-MM-dd');
  const { data: tasks = [], isPending, isError, refetch } = useQuery({
    queryKey: matrixKey,
    queryFn: async () => (await api.get<Task[]>('/tasks')).data,
  });

  function refreshTaskLists() {
    void cache.invalidateQueries({ queryKey: ['tasks'] });
    void cache.invalidateQueries({ queryKey: ['plans'] });
  }

  const change = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<Task, 'status' | 'eisenhower_quadrant'>> }) =>
      (await api.patch<Task>(`/tasks/${id}`, patch)).data,
    onSuccess: (updated) => {
      cache.setQueryData<Task[]>(matrixKey, (current) => current?.map((task) => task.id === updated.id ? updated : task));
      refreshTaskLists();
      if (updated.status === 'completed') toast.success('Задача выполнена');
    },
  });

  const add = useMutation({
    mutationFn: async () => (await api.post<Task>('/tasks', {
      title: title.trim(), due_date: dueDate || null, eisenhower_quadrant: newIn,
    })).data,
    onSuccess: () => {
      refreshTaskLists();
      setNewIn(null);
      setTitle('');
      setDueDate('');
    },
  });
  const active = tasks.filter((task) => task.status !== 'completed');
  const doneToday = tasks.filter((task) =>
    task.status === 'completed' && task.completed_at && format(new Date(`${task.completed_at.replace(/Z$/, '')}Z`), 'yyyy-MM-dd') === today,
  ).length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Матрица Эйзенхауэра</h1>
          <p className="mt-1 text-sm text-text-muted">Распределите задачи по важности и срочности.</p>
        </div>
        <div className="flex items-center gap-3 text-sm text-text-muted">
          <span><strong className="text-emerald-300">{doneToday}</strong> выполнено сегодня</span>
          <Link className="workspace-secondary" to="/tasks">Все задачи</Link>
        </div>
      </header>

      {newIn && (
        <form className="workspace-panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); if (title.trim()) add.mutate(); }}>
          <label className="block min-w-0 space-y-1.5 text-sm">
            <span>Задача в разделе «{quadrants.find((item) => item.id === newIn)?.title}»</span>
            <input name="title" autoFocus maxLength={160} required value={title} className="workspace-input w-full" onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Срок</span>
            <input name="due-date" type="date" value={dueDate} className="workspace-input w-full" onChange={(event) => setDueDate(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="workspace-primary" disabled={add.isPending || !title.trim()}>Добавить</button>
            <button type="button" className="workspace-secondary" disabled={add.isPending} onClick={() => setNewIn(null)}>Отмена</button>
          </div>
        </form>
      )}

      {isError ? <div role="alert" className="workspace-panel">Не удалось загрузить задачи. <button className="auth-link" onClick={() => void refetch()}>Повторить</button></div>
        : isPending ? <p role="status" className="text-text-muted">Загружаем задачи…</p>
        : <div className="grid gap-4 md:grid-cols-2">
          {quadrants.map((quadrant) => {
            const items = active.filter((task) => quadrantOf(task, cutoff) === quadrant.id)
              .sort((a, b) => (a.due_date ?? 'z').localeCompare(b.due_date ?? 'z'));
            return (
              <section key={quadrant.id} aria-label={quadrant.title} className={`workspace-panel min-h-44 ${quadrant.border}`}>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${quadrant.color}`} />{quadrant.title} <span className="text-xs font-normal text-text-muted">{items.length}</span></h2>
                    <p className="mt-1 text-xs text-text-muted">{quadrant.axis}</p>
                  </div>
                  <button className="workspace-secondary" type="button" aria-label={`Добавить задачу в «${quadrant.title}»`} disabled={add.isPending} onClick={() => setNewIn(quadrant.id)}>+ <span className="hidden sm:inline">Задача</span></button>
                </div>
                {items.length > 0 ? <ul className="space-y-2">{items.map((task) => (
                  <li key={task.id} className="rounded-lg border border-border bg-bg px-3 py-2.5">
                    <p className="break-words text-sm font-medium">{task.title}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs text-text-muted">
                        <span className="sr-only">{`Раздел задачи «${task.title}»`}</span>
                        <select name="eisenhower-quadrant" value={task.eisenhower_quadrant ?? ''} disabled={change.isPending} className="workspace-input max-w-full text-xs"
                          onChange={(event) => change.mutate({ id: task.id, patch: { eisenhower_quadrant: (event.target.value || null) as Quadrant | null } })}>
                          <option value="">Автоматически</option>
                          {quadrants.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
                        </select>
                      </label>
                      {task.due_date && <time className="text-xs text-text-muted" dateTime={task.due_date.slice(0, 10)}>{task.due_date.slice(0, 10).split('-').reverse().join('.')}</time>}
                      <Link className="auth-link text-xs" to="/dashboard" state={{ focusTask: task.id }}>В фокус</Link>
                      <button type="button" disabled={change.isPending} className="workspace-secondary px-2 text-xs" aria-label={`Выполнить «${task.title}»`} onClick={() => change.mutate({ id: task.id, patch: { status: 'completed' } })}>Готово</button>
                    </div>
                  </li>
                ))}</ul> : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-text-muted">Задач в этом разделе нет.</p>}
              </section>
            );
          })}
        </div>}
      <p className="text-xs leading-relaxed text-text-muted">Автоматическое распределение использует приоритет и срок. Срочные задачи просрочены или имеют срок сегодня или завтра. Раздел можно изменить вручную.</p>
    </div>
  );
}
