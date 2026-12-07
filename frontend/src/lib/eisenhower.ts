export const quadrants = [
  { id: 'do', title: 'Сделать', axis: 'Важно и срочно', color: 'bg-rose-400', border: 'border-rose-400/30', badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300', urgency: 'Срочно' },
  { id: 'schedule', title: 'Запланировать', axis: 'Важно, срок не горит', color: 'bg-violet-400', border: 'border-violet-400/30', badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300', urgency: 'Не срочно' },
  { id: 'delegate', title: 'Делегировать', axis: 'Срочно, низкая важность', color: 'bg-amber-400', border: 'border-amber-400/30', badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300', urgency: 'Срочно' },
  { id: 'eliminate', title: 'Убрать из плана', axis: 'Низкая важность и срочность', color: 'bg-slate-400', border: 'border-slate-400/30', badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300', urgency: 'Не срочно' },
] as const;

export type Quadrant = typeof quadrants[number]['id'];

const priorities: Record<string, { label: string; color: string }> = {
  low: { label: 'Низкий', color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' },
  medium: { label: 'Средний', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300' },
  high: { label: 'Высокий', color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300' },
};

export function taskPriorityBadge(task: { priority: string; eisenhower_quadrant: Quadrant | null }) {
  const quadrant = quadrants.find(({ id }) => id === task.eisenhower_quadrant);
  return quadrant
    ? { label: `${quadrant.title} · ${quadrant.urgency}`, color: quadrant.badge }
    : priorities[task.priority] ?? { label: task.priority, color: 'bg-bg text-text-muted' };
}
