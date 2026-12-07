import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api from '../lib/api';

interface BreakdownResult {
  plans: Array<{
    title: string;
    description?: string;
    tasks?: Array<{
      title: string;
      description?: string;
      estimated_minutes?: number;
      priority?: string;
    }>;
  }>;
}

const priorityColors: Record<string, string> = {
  low: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  high: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
};

const priorityLabels: Record<string, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
};

export default function GoalBreakdownButton({ goalId, hasPlans = false }: { goalId: string | number; hasPlans?: boolean }) {
  const queryClient = useQueryClient();
  const [result, setResult] = useState<BreakdownResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const breakdownMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/llm/goals/${goalId}/breakdown`);
      return res.data as BreakdownResult;
    },
    onSuccess: (data) => {
      setError(null);
      if (!data.plans.length) {
        toast.info('AI не предложил новых задач.');
        return;
      }
      setResult(data);
      queryClient.invalidateQueries({ queryKey: ['goals'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      toast.success(hasPlans ? 'Добавлены шаги цели' : 'Цель разбита через AI');
    },
    onError: (err: any) => {
      const status = err.response?.status;
      if (status === 500) {
        setError('AI временно недоступен, попробуйте позже');
        toast.error('AI временно недоступен');
      } else {
        setError(err.response?.data?.detail ?? 'Ошибка разбивки');
        toast.error(err.response?.data?.detail ?? 'Ошибка разбивки цели');
      }
    },
  });

  return (
    <>
      <button
        onClick={() => breakdownMutation.mutate()}
        disabled={breakdownMutation.isPending}
        className="px-3 py-1.5 text-sm bg-accent text-accent-text rounded hover:bg-accent-hover disabled:opacity-50 transition"
      >
        {breakdownMutation.isPending ? 'Разбиваю...' : hasPlans ? 'Дополнить через AI' : 'Разбить через AI'}
      </button>

      {error && <p className="text-red-500 dark:text-red-400 text-sm mt-2">{error}</p>}

      {result && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-surface rounded-xl shadow-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-text-primary">Результат разбивки</h2>
              <button
                onClick={() => setResult(null)}
                className="text-text-muted hover:text-text-primary text-2xl leading-none"
              >
                ×
              </button>
            </div>

            <div className="space-y-6">
              {result.plans.map((plan, pi) => (
                <div key={pi} className="border border-border rounded-lg p-4">
                  <h3 className="font-semibold text-lg mb-1 text-text-primary">{plan.title}</h3>
                  {plan.description && (
                    <p className="text-sm text-text-muted mb-3">{plan.description}</p>
                  )}
                  {plan.tasks && plan.tasks.length > 0 && (
                    <div className="space-y-2">
                      {plan.tasks.map((task, ti) => (
                        <div
                          key={ti}
                          className="flex items-center justify-between bg-bg rounded px-3 py-2 text-sm"
                        >
                          <span className="text-text-primary">{task.title}</span>
                          <div className="flex gap-2 text-text-muted">
                            {task.estimated_minutes && (
                              <span>~{task.estimated_minutes} мин</span>
                            )}
                            {task.priority && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs ${
                                  priorityColors[task.priority] ?? ''
                                }`}
                              >
                                {priorityLabels[task.priority] ?? task.priority}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={() => setResult(null)}
              className="mt-6 w-full py-2 bg-bg border border-border rounded-lg hover:bg-surface transition text-text-primary"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}
    </>
  );
}
