import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format } from 'date-fns';
import api from '../lib/api';
import EmptyState from '../components/ui/EmptyState';

interface Habit {
  id: string;
  title: string;
  description: string;
  frequency: string;
  streak: number;
  is_done_today: boolean;
}

const frequencyLabels: Record<string, string> = {
  daily: 'Каждый день',
  weekly: 'Каждую неделю',
  monthly: 'Каждый месяц',
};

export default function HabitsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [frequency, setFrequency] = useState('daily');
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: habits = [], isLoading } = useQuery<Habit[]>({
    queryKey: ['habits', today],
    queryFn: async () => {
      const res = await api.get('/habits', { params: { day: today } });
      return res.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async ({ title: t, description: d, frequency: f }: { title: string; description: string; frequency: string }) => {
      const res = await api.post('/habits', { title: t, description: d, frequency: f });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['habits'] });
      setShowModal(false);
      setTitle('');
      setDescription('');
      setFrequency('daily');
      toast.success('Привычка создана');
    },
  });

  const logMutation = useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      const res = await api.post(`/habits/${id}/log`, { date: today, done });
      return res.data;
    },
    onSuccess: (updated: Habit, { done }) => {
      queryClient.setQueryData<Habit[]>(['habits', today], (habits) =>
        habits?.map((habit) => habit.id === updated.id ? updated : habit),
      );
      toast.success(done ? 'Отмечено' : 'Отметка снята');
    },
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim()) createMutation.mutate({ title: title.trim(), description: description.trim(), frequency });
  };

  return (
    <div className="max-w-3xl mx-auto p-4 lg:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 lg:mb-6">
        <h1 className="text-xl lg:text-2xl font-bold text-text-primary">Привычки</h1>
        <button
          onClick={() => setShowModal(true)}
          className="w-full sm:w-auto px-4 py-2 bg-accent hover:bg-accent-hover text-accent-text rounded-lg transition min-h-[44px]"
        >
          Новая привычка
        </button>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 bg-bg rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {!isLoading && habits.length === 0 && (
        <EmptyState
          icon="🔁"
          title="Привычек пока нет"
          description="Добавьте привычку, которую хотите отслеживать."
          actionLabel="Создать привычку"
          onAction={() => setShowModal(true)}
        />
      )}

      <div className="space-y-3">
        {habits.map((habit) => (
          <div
            key={habit.id}
            className={`flex items-center justify-between rounded-xl border p-4 transition ${
              habit.is_done_today
                ? 'bg-accent/5 border-accent/30'
                : 'bg-surface border-border'
            }`}
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <input
                name="habit-done"
                type="checkbox"
                aria-label={habit.title}
                checked={habit.is_done_today}
                onChange={() => logMutation.mutate({ id: habit.id, done: !habit.is_done_today })}
                disabled={logMutation.isPending}
                className="w-5 h-5 rounded border-border accent-accent cursor-pointer disabled:opacity-50"
              />
              <div className="min-w-0">
                <p className={`font-medium truncate ${habit.is_done_today ? 'text-accent line-through' : 'text-text-primary'}`}>{habit.title}</p>
                {habit.description && (
                  <p className="text-sm text-text-muted truncate">{habit.description}</p>
                )}
                <p className="text-sm text-text-muted">
                  {frequencyLabels[habit.frequency] ?? habit.frequency}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 ml-4 shrink-0">
              <span className="text-sm font-semibold text-orange-500">
                🔥 {habit.streak}
              </span>
              {habit.is_done_today && (
                <span className="text-xs bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full">
                  Выполнено
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-surface border border-border rounded-2xl shadow-2xl p-4 lg:p-6 w-full lg:max-w-md mx-4">
            <h2 className="text-lg font-semibold mb-4 text-text-primary">Новая привычка</h2>
            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5" htmlFor="habit-title">Название</label>
                <input
                  id="habit-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                  placeholder="Например, 10 минут медитации"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5" htmlFor="habit-description">Описание</label>
                <textarea
                  id="habit-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent resize-none min-h-[44px]"
                  placeholder="Необязательно"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1.5" htmlFor="habit-frequency">Периодичность</label>
                <select
                  id="habit-frequency"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
                >
                  {Object.entries(frequencyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  disabled={createMutation.isPending || !title.trim()}
                  className="flex-1 bg-accent hover:bg-accent-hover text-accent-text rounded-lg py-2 font-medium disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px]"
                >
                  {createMutation.isPending ? 'Создаём…' : 'Создать'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setTitle('');
                    setDescription('');
                    setFrequency('daily');
                  }}
                  className="flex-1 bg-surface border border-border text-text-primary rounded-lg py-2 hover:bg-surface-hover font-medium min-h-[44px]"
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
