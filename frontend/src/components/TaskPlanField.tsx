import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { UseFormRegisterReturn } from 'react-hook-form';
import api from '../lib/api';

type PlanOption = { id: string; title: string };

export function useTaskPlans(goalId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['plans', goalId],
    enabled: enabled && Boolean(goalId),
    queryFn: async () => {
      const { data } = await api.get<PlanOption[]>('/plans', { params: { goal_id: goalId } });
      return data;
    },
  });
}

export default function TaskPlanField({
  plans, loading, registration, optional = false,
}: {
  plans: PlanOption[];
  loading: boolean;
  registration: UseFormRegisterReturn;
  optional?: boolean;
}) {
  const fieldId = useId();
  return (
    <div className="block space-y-1.5 text-sm font-medium">
      <label htmlFor={fieldId} className="block">План цели</label>
      <select id={fieldId} {...registration} className="auth-input" defaultValue="" required={!optional} disabled={loading || !plans.length}>
        <option value="" disabled={!optional}>
          {loading ? 'Загрузка планов…' : optional ? 'Без плана' : 'Выберите план'}
        </option>
        {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
      </select>
      {!optional && !loading && !plans.length && (
        <span className="block text-text-muted">У цели пока нет планов. Выберите другую цель или сбросьте фильтр.</span>
      )}
    </div>
  );
}
