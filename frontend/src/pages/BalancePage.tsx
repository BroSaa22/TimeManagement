import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import { areasFrom, average, balanceKey, defaultLabels, displayDate, type AreaLabels, type CheckIn, type CheckInDraft, type Scores } from '../lib/balance';

function withAreas(form: CheckInDraft, labels: AreaLabels): CheckInDraft {
  return {
    ...form, area_labels: labels,
    scores: Object.fromEntries(Object.keys(labels).map((id) => [id, form.scores[id] ?? 5])),
  };
}

const areaKey = ['balance-areas'] as const;
const pageSize = 90;

function BalanceWheel({ scores, labels, previous }: { scores: Scores; labels: AreaLabels; previous?: Scores }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const comparable = previous && Object.keys(labels).every((id) => previous[id] !== undefined);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const center = 260;
    const radius = 218;
    const innerRadius = 65;
    const radiusAt = (level: number) => innerRadius + (radius - innerRadius) * level / 10;
    const areas = areasFrom(labels);
    const slice = 2 * Math.PI / areas.length;
    const start = -Math.PI / 2 - slice / 2;
    context.clearRect(0, 0, center * 2, center * 2);

    areas.forEach((area, index) => {
      const angle = start + slice * index;
      for (const [level, fill] of [[10, `${area.color}18`], [scores[area.id], `${area.color}9c`]] as const) {
        const from = angle + 0.012;
        const to = angle + slice - 0.012;
        context.beginPath();
        context.arc(center, center, radiusAt(level), from, to);
        context.arc(center, center, innerRadius, to, from, true);
        context.closePath();
        context.fillStyle = fill;
        context.fill();
      }
    });

    context.strokeStyle = '#d1d5db39';
    context.lineWidth = 1;
    for (let level = 2; level <= 10; level += 2) {
      context.beginPath();
      context.arc(center, center, radiusAt(level), 0, Math.PI * 2);
      context.stroke();
    }

    if (previous && comparable && areas.length > 1) {
      context.beginPath();
      areas.forEach((area, index) => {
        const angle = start + slice * (index + 0.5);
        const length = radiusAt(previous[area.id]);
        const x = center + Math.cos(angle) * length;
        const y = center + Math.sin(angle) * length;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.closePath();
      context.strokeStyle = '#f1f5f9';
      context.lineWidth = 3;
      context.setLineDash([6, 8]);
      context.stroke();
      context.setLineDash([]);
    }
  }, [scores, labels, previous, comparable]);

  return (
    <figure className="flex flex-col items-center">
      <div className="relative mx-auto aspect-square w-full max-w-[410px]">
        <canvas aria-hidden="true" ref={canvas} width={520} height={520} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-[23%] w-[23%] place-content-center rounded-full border border-white/10 bg-[#15151d] text-center shadow-xl">
            <strong className="font-mono text-lg leading-tight sm:text-2xl">{average(scores).toFixed(1).replace('.', ',')}</strong>
            <span className="text-[11px] text-text-muted">из 10</span>
          </div>
        </div>
      </div>
      {comparable && Object.keys(labels).length > 1 && <figcaption className="text-center text-xs text-text-muted">Пунктир показывает предыдущую оценку</figcaption>}
    </figure>
  );
}

export default function BalancePage() {
  const cache = useQueryClient();
  const recordForm = useRef<HTMLFormElement>(null);
  const today = format(new Date(), 'yyyy-MM-dd');
  const [day, selectDay] = useState(today);
  const [drafts, setDrafts] = useState<Record<string, CheckInDraft>>({});
  const [areaDraft, setAreaDraft] = useState<AreaLabels | null>(null);
  const [customOptions, setCustomOptions] = useState<AreaLabels>({});
  const [newArea, setNewArea] = useState('');
  const [deletingDay, setDeletingDay] = useState<string | null>(null);
  const [olderAvailable, setOlderAvailable] = useState<boolean | null>(null);
  const { data: history = [], isPending, isError, refetch } = useQuery({
    queryKey: balanceKey,
    queryFn: async () => (await api.get<CheckIn[]>('/balance')).data,
  });
  const { data: savedAreas, isPending: areasLoading, isError: areasFailed } = useQuery({
    queryKey: areaKey,
    queryFn: async () => (await api.get<{ areas: AreaLabels }>('/balance/areas')).data.areas,
  });
  const selected = history.find((item) => item.day === day);
  const previous = history.find((item) => item.day < day);
  const previousCareer = history.find((item) => item.day < day && item.scores.career !== undefined);
  const form = drafts[day] ?? selected ?? withAreas({ scores: {}, area_labels: {}, reflection: '', next_step: '' }, savedAreas ?? defaultLabels);
  const areas = areasFrom(form.area_labels);

  function update(patch: Partial<CheckInDraft>) {
    setDrafts((value) => ({ ...value, [day]: { ...form, ...patch } }));
  }

  function viewRecord(date: string) {
    selectDay(date);
    recordForm.current?.scrollIntoView({ block: 'start' });
  }

  function cacheRecord(record: CheckIn) {
    cache.setQueryData<CheckIn[]>(balanceKey, (list = []) => [
      record, ...list.filter((item) => item.day !== record.day),
    ].sort((a, b) => b.day.localeCompare(a.day)));
  }

  function forgetDraft(date: string) {
    setDrafts((value) => {
      const edited = { ...value };
      delete edited[date];
      return edited;
    });
  }

  const save = useMutation({
    mutationFn: async () => (await api.put<CheckIn>(`/balance/${day}`, {
      scores: form.scores, area_labels: form.area_labels, next_step: form.next_step, reflection: form.reflection,
    })).data,
    onSuccess: (record) => {
      cacheRecord(record);
      forgetDraft(record.day);
      toast.success('Оценка сохранена');
    },
  });
  const saveAreas = useMutation({
    mutationFn: async ({ labels }: { labels: AreaLabels; applyTo?: string; form: CheckInDraft }) =>
      (await api.put<{ areas: AreaLabels }>('/balance/areas', { areas: labels })).data.areas,
    onSuccess: (labels, variables) => {
      cache.setQueryData(areaKey, labels);
      if (variables.applyTo) {
        const date = variables.applyTo;
        setDrafts((value) => ({ ...value, [date]: withAreas(variables.form, labels) }));
      }
      setAreaDraft(null);
      toast.success('Настройки сфер сохранены');
    },
  });
  const remove = useMutation({
    mutationFn: (date: string) => api.delete(`/balance/${date}`),
    onSuccess: (_response, date) => {
      setOlderAvailable(olderAvailable ?? history.length >= pageSize);
      cache.setQueryData<CheckIn[]>(balanceKey, (list = []) => list.filter((item) => item.day !== date));
      forgetDraft(date);
      setDeletingDay(null);
      toast.success('Оценка удалена');
    },
  });
  const loadOlder = useMutation({
    mutationFn: async (before: string) => (await api.get<CheckIn[]>('/balance', { params: { before } })).data,
    onSuccess: (older) => {
      setOlderAvailable(older.length === pageSize);
      cache.setQueryData<CheckIn[]>(balanceKey, (list = []) => {
        const dates = new Set(list.map((item) => item.day));
        return [...list, ...older.filter((item) => !dates.has(item.day))].sort((a, b) => b.day.localeCompare(a.day));
      });
    },
  });

  function editAreas() {
    const labels = savedAreas ?? defaultLabels;
    setAreaDraft({ ...labels });
    setCustomOptions(Object.fromEntries(Object.entries(labels).filter(([id]) => !(id in defaultLabels))));
    setNewArea('');
  }

  function addArea() {
    const label = newArea.trim();
    if (!areaDraft || !label || Object.keys(areaDraft).length >= 12) return;
    const names = Object.values({ ...defaultLabels, ...customOptions }).map((name) => name.toLocaleLowerCase());
    if (names.includes(label.toLocaleLowerCase())) {
      toast.error('Сфера с таким названием уже есть.');
      return;
    }
    const id = `custom-${crypto.randomUUID()}`;
    setCustomOptions((value) => ({ ...value, [id]: label }));
    setAreaDraft({ ...areaDraft, [id]: label });
    setNewArea('');
  }
  const addTask = useMutation({
    mutationFn: async () => (await api.post<CheckIn>(`/balance/${day}/task`)).data,
    onSuccess: (record) => {
      cacheRecord(record);
      void cache.invalidateQueries({ queryKey: ['tasks'] });
      toast.success('Следующий шаг добавлен в «Запланировать»');
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Колесо жизненного баланса</h1>
          <p className="mt-1 text-sm text-text-muted">Оцените выбранные сферы по шкале от 1 до 10 и выберите один следующий шаг.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="balance-day">Дата оценки</label>
          <input id="balance-day" type="date" className="workspace-input" value={day} max={today} onChange={(event) => selectDay(event.target.value || today)} />
          {day !== today && <button className="workspace-secondary" type="button" onClick={() => selectDay(today)}>Сегодня</button>}
          <button className="workspace-secondary" type="button" disabled={areasLoading || areasFailed} onClick={editAreas}>Настроить сферы</button>
        </div>
      </header>

      {isError ? <div role="alert" className="workspace-panel">Не удалось загрузить оценки. <button className="auth-link" onClick={() => void refetch()}>Повторить</button></div>
        : isPending ? <p role="status" className="text-text-muted">Загружаем оценки…</p> : (
        <>
          {areaDraft && (
            <section className="workspace-panel space-y-3" aria-label="Настройки сфер">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Сферы колеса</h2>
                <span className="text-sm text-text-muted">Выбрано {Object.keys(areaDraft).length} из 12</span>
              </div>
              <fieldset disabled={saveAreas.isPending} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries({ ...defaultLabels, ...customOptions }).map(([id, label]) => (
                  <label key={id} className="flex min-h-10 items-center gap-2 rounded-lg border border-border bg-bg px-3 text-sm">
                    <input name="balance-area" type="checkbox" className="accent-violet-500" checked={id in areaDraft} disabled={!(id in areaDraft) && Object.keys(areaDraft).length >= 12}
                      onChange={(event) => {
                        const next = { ...areaDraft };
                        if (event.target.checked) next[id] = label;
                        else delete next[id];
                        setAreaDraft(next);
                      }} />
                    {label}
                  </label>
                ))}
              </fieldset>
              <div className="flex flex-wrap items-center gap-2">
                <input name="new-balance-area" aria-label="Своя сфера" className="workspace-input" value={newArea} maxLength={40} placeholder="Своя сфера" onChange={(event) => setNewArea(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addArea(); } }} />
                <button className="workspace-secondary" type="button" disabled={saveAreas.isPending || !newArea.trim() || Object.keys(areaDraft).length >= 12} onClick={addArea}>Добавить сферу</button>
                <button className="workspace-primary" type="button" disabled={saveAreas.isPending || !Object.keys(areaDraft).length}
                  onClick={() => saveAreas.mutate({ labels: areaDraft, applyTo: !selected || day === today ? day : undefined, form })}>Сохранить сферы</button>
                <button className="workspace-secondary" type="button" disabled={saveAreas.isPending} onClick={() => setAreaDraft(null)}>Отмена</button>
              </div>
            </section>
          )}
          <form ref={recordForm} onSubmit={(event) => { event.preventDefault(); save.mutate(); }} className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <section className="workspace-panel">
              <h2 className="text-lg font-semibold">Отметка за {displayDate(day)}</h2>
              <BalanceWheel scores={form.scores} labels={form.area_labels} previous={previous?.scores} />
              {form.scores.career !== undefined && <div className="mt-4 rounded-xl border border-border bg-bg p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">Карьера</span>
                  <span className="font-mono text-violet-300">{form.scores.career}/10</span>
                </div>
                <p className="mt-1 text-sm text-text-muted">
                  {previousCareer ? `Предыдущая оценка: ${previousCareer.scores.career}/10 (${displayDate(previousCareer.day)})`
                    : 'После следующей оценки здесь появится сравнение.'}
                </p>
              </div>}
            </section>

            <section className="workspace-panel">
              <h2 className="mb-4 text-lg font-semibold">Оценки по сферам</h2>
              <fieldset disabled={save.isPending} className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                {areas.map((area) => (
                  <label key={area.id} className="block rounded-lg border border-border bg-bg px-3 py-2 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: area.color }} />{area.label}</span>
                      <span aria-hidden="true" className="font-mono" style={{ color: area.color }}>{form.scores[area.id]}</span>
                    </span>
                    <input name={`balance-score-${area.id}`} type="range" min={1} max={10} value={form.scores[area.id]} className="balance-range mt-2 w-full" style={{ accentColor: area.color }}
                      onChange={(event) => update({ scores: { ...form.scores, [area.id]: Number(event.target.value) } })} />
                  </label>
                ))}
                <label className="space-y-1.5 text-sm sm:col-span-2">
                  <span>Что повлияло на оценки?</span>
                  <textarea name="reflection" rows={2} maxLength={2000} value={form.reflection} onChange={(event) => update({ reflection: event.target.value })} className="workspace-input w-full resize-y" placeholder="Например, удалось закончить курс, но почти не было отдыха" />
                </label>
                <label className="space-y-1.5 text-sm sm:col-span-2">
                  <span>Следующий шаг</span>
                  <input name="next-step" value={form.next_step} maxLength={160} onChange={(event) => update({ next_step: event.target.value })} className="workspace-input w-full" placeholder="Например, обновить один кейс в портфолио" />
                </label>
              </fieldset>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button className="workspace-primary" type="submit" disabled={save.isPending || addTask.isPending || remove.isPending || areasLoading}>{save.isPending ? 'Сохраняем…' : 'Сохранить оценку'}</button>
                {selected?.next_step && !drafts[day] && (
                  selected.action_task_id
                    ? <Link to="/eisenhower" className="auth-link text-sm">Посмотреть в матрице</Link>
                    : <button className="workspace-secondary" type="button" disabled={addTask.isPending} onClick={() => addTask.mutate()}>Добавить шаг в задачи</button>
                )}
              </div>
            </section>
          </form>

          <section className="workspace-panel">
            <h2 className="text-lg font-semibold">История оценок</h2>
            {history.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {history.map((record) => (
                  <div key={record.day} className="flex items-center gap-1">
                    <button type="button" className={`workspace-secondary text-left ${day === record.day ? 'border-violet-400 bg-violet-400/10' : ''}`} aria-label={`Просмотреть оценку за ${displayDate(record.day)}`} aria-pressed={day === record.day} onClick={() => viewRecord(record.day)}>
                      <span className="block text-xs text-text-muted">{displayDate(record.day)}</span>
                      <span className="mt-1 block font-mono">{average(record.scores).toFixed(1).replace('.', ',')} / 10</span>
                      {record.scores.career !== undefined && <span className="mt-1 block text-xs text-violet-300">Карьера {record.scores.career}/10</span>}
                    </button>
                    <button type="button" className="workspace-secondary text-red-300" disabled={remove.isPending} aria-label={`Удалить оценку за ${displayDate(record.day)}`} onClick={() => setDeletingDay(record.day)}>×</button>
                  </div>
                ))}
              </div>
            ) : <p className="mt-2 text-sm text-text-muted">Сохраните первую оценку, чтобы начать отслеживать изменения.</p>}
            {deletingDay && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-bg p-3" role="group" aria-label="Подтверждение удаления оценки">
                <span className="text-sm">Удалить оценку за {displayDate(deletingDay)}?</span>
                <button className="workspace-secondary text-red-300" type="button" disabled={remove.isPending || save.isPending} onClick={() => remove.mutate(deletingDay)}>Удалить</button>
                <button className="workspace-secondary" type="button" disabled={remove.isPending} onClick={() => setDeletingDay(null)}>Отмена</button>
              </div>
            )}
            {history.length > 0 && (olderAvailable ?? history.length >= pageSize) && (
              <button type="button" className="workspace-secondary mt-3" disabled={loadOlder.isPending} onClick={() => loadOlder.mutate(history[history.length - 1].day)}>Показать более ранние оценки</button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
