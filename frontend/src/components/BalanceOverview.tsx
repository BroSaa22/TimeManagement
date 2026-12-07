import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';
import { areasFrom, average, balanceKey, displayDate, type CheckIn } from '../lib/balance';

const scoreFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const changeFormat = new Intl.NumberFormat('ru-RU', { signDisplay: 'always' });

export default function BalanceOverview() {
  const { data: history = [], isPending, isError, refetch } = useQuery({
    queryKey: balanceKey,
    queryFn: async () => (await api.get<CheckIn[]>('/balance')).data,
  });
  if (isPending) return <p role="status" className="text-sm text-text-muted">Загружаем оценки…</p>;
  if (isError) return <p role="alert" className="text-sm text-text-muted">Не удалось загрузить оценки. <button onClick={() => void refetch()} className="auth-link">Повторить</button></p>;

  const [latest, ...older] = history;
  if (!latest) return <p className="text-sm text-text-muted">Сохраните первую оценку в колесе баланса, чтобы увидеть графики по своим сферам.</p>;

  const areas = areasFrom(latest.area_labels);
  const lowest = Math.min(...Object.values(latest.scores));
  const focus = areas.filter(({ id }) => latest.scores[id] === lowest);
  const hasComparison = areas.some(({ id }) => older.some(({ scores }) => scores[id] !== undefined));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-400/20 bg-violet-400/5 px-4 py-3">
        <div>
          <p className="text-xs text-text-muted">Средняя оценка</p>
          <p className="mt-1 font-mono text-2xl font-semibold leading-none text-text-primary">
            {scoreFormat.format(average(latest.scores))}<span className="text-sm font-normal text-text-muted"> / 10</span>
          </p>
        </div>
        <time dateTime={latest.day} className="text-xs text-text-muted">{displayDate(latest.day)}</time>
      </div>
      <ul className="grid gap-2 min-[360px]:grid-cols-2 lg:grid-cols-4">
        {areas.map(({ id, label, color }) => {
          const score = latest.scores[id];
          const previous = older.find(({ scores }) => scores[id] !== undefined)?.scores[id];
          const change = previous === undefined ? undefined : score - previous;
          return (
            <li key={id} className="min-w-0 space-y-2 rounded-lg border border-border bg-bg p-3">
              <div className="flex items-start justify-between gap-2 text-sm">
                <span className="break-words [overflow-wrap:anywhere]">{label}</span>
                <span className="shrink-0 font-mono font-medium">{score}<span className="text-xs text-text-muted">/10</span></span>
              </div>
              <div aria-hidden="true" className="relative h-2 rounded-full bg-surface">
                <div className="h-full rounded-full" style={{ width: `${score * 10}%`, backgroundColor: color }} />
                {previous !== undefined && <span className="absolute inset-y-[-2px] w-0.5 -translate-x-1/2 rounded bg-text-primary" style={{ left: `${previous * 10}%` }} />}
              </div>
              {change !== undefined && (
                <p className="text-xs text-text-muted">
                  <span className="font-medium text-text-primary">{change === 0 ? 'Без изменений' : changeFormat.format(change)}</span>
                  {' · было '}{previous}/10
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {hasComparison && <p className="text-xs text-text-muted">Вертикальная отметка на шкале показывает предыдущую оценку сферы.</p>}
      {(focus.length < areas.length || latest.next_step) && (
        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
          {focus.length < areas.length && <div>
            <p className="text-xs text-text-muted">Сферы с наименьшей оценкой</p>
            <p className="mt-1 break-words text-sm font-medium">{focus.map(({ label }) => label).join(', ')} <span className="font-mono text-text-muted">· {lowest}/10</span></p>
          </div>}
          {latest.next_step && <div>
            <p className="text-xs text-text-muted">Следующий шаг</p>
            <p className="mt-1 break-words text-sm">{latest.next_step}</p>
          </div>}
        </div>
      )}
    </div>
  );
}
