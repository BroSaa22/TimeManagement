import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import api from '../../lib/api';
import { useAuthStore } from '../../stores/authStore';

type Mode = 'focus' | 'short' | 'long';

interface Entry {
  id: string;
  task_id: string | null;
  started_at: string;
  target_seconds: number | null;
}

interface Break {
  mode: Exclude<Mode, 'focus'>;
  end: number;
}

const modes = [
  { id: 'focus', label: 'Фокус' },
  { id: 'short', label: 'Перерыв · 5 мин' },
  { id: 'long', label: 'Перерыв · 15 мин' },
] as const;

const defaultMinutes: Record<Mode, number> = { focus: 25, short: 5, long: 15 };
const activeKey = ['time-entries', 'active'] as const;

function readBreak(key: string): Break | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Break | null;
    return saved && (saved.mode === 'short' || saved.mode === 'long') && Number.isFinite(saved.end) ? saved : null;
  } catch {
    return null;
  }
}

function formatTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function usePomodoro() {
  const account = useAuthStore((state) => state.user?.id);
  const scope = `chronos:timer:${account ?? 'guest'}`;
  const breakKey = `${scope}:break`;
  const soundKey = `${scope}:sound`;
  const focusKey = `${scope}:focus-minutes`;
  const cache = useQueryClient();
  const [rest, setRest] = useState<Break | null>(() => readBreak(breakKey));
  const [mode, setMode] = useState<Mode>(() => rest?.mode ?? 'focus');
  const [focusMinutes, setFocusMinutes] = useState(() => {
    const saved = Number(localStorage.getItem(focusKey));
    return [15, 25, 45, 60].includes(saved) ? saved : 25;
  });
  const [sound, setSound] = useState(() => localStorage.getItem(soundKey) !== 'off');
  const [now, setNow] = useState(Date.now);
  const audio = useRef<AudioContext | null>(null);
  const completion = useRef<string | null>(null);
  const { data: active, isPending: loading, isError } = useQuery({
    queryKey: activeKey,
    queryFn: async () => (await api.get<Entry | null>('/time-entries/active')).data,
    enabled: Boolean(account),
    refetchOnWindowFocus: true,
  });

  function unlockAudio() {
    try {
      if (!audio.current && window.AudioContext) audio.current = new AudioContext();
      if (audio.current?.state === 'suspended') void audio.current.resume().catch(() => undefined);
    } catch {
      // The visible status and countdown remain available without Web Audio.
    }
  }

  function playSound() {
    const context = audio.current;
    if (!context || context.state !== 'running') return;
    [523.25, 659.25, 783.99].forEach((frequency, index) => {
      const start = context.currentTime + 0.13 * index;
      const note = context.createOscillator();
      const gain = context.createGain();
      note.type = 'sine';
      note.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      note.connect(gain).connect(context.destination);
      note.start(start);
      note.stop(start + 0.34);
      note.onended = () => { note.disconnect(); gain.disconnect(); };
    });
  }

  async function preview() {
    unlockAudio();
    if (audio.current?.state === 'suspended') await audio.current.resume().catch(() => undefined);
    playSound();
  }

  function changeSound(enabled: boolean) {
    setSound(enabled);
    localStorage.setItem(soundKey, enabled ? 'on' : 'off');
    if (enabled) void preview();
  }

  function changeLength(minutes: number) {
    setFocusMinutes(minutes);
    localStorage.setItem(focusKey, String(minutes));
  }

  function saveBreak(interval: Break | null) {
    setRest(interval);
    if (interval) localStorage.setItem(breakKey, JSON.stringify(interval));
    else localStorage.removeItem(breakKey);
  }

  const start = useMutation({
    mutationFn: async (task: string) => (await api.post<Entry>('/time-entries/start', {
      task_id: task || null, target_seconds: focusMinutes * 60,
    })).data,
    onSuccess: (entry) => {
      setNow(Date.now());
      cache.setQueryData(activeKey, entry);
      void cache.invalidateQueries({ queryKey: ['time-entries'] });
    },
    onError: () => { void cache.invalidateQueries({ queryKey: activeKey }); },
  });

  const finish = useMutation({
    mutationFn: ({ id }: { id: string; natural: boolean }) => api.post(`/time-entries/${id}/stop`),
    onSuccess: (_result, { natural }) => {
      cache.setQueryData(activeKey, null);
      void cache.invalidateQueries({ queryKey: ['time-entries'] });
      if (natural) {
        setMode('short');
        if (sound) playSound();
      }
      toast.success(natural ? 'Фокус завершён. Время для перерыва.' : 'Время фокуса сохранено.');
    },
  });
  const finishEntry = finish.mutate;

  const effectiveMode = active ? 'focus' : rest?.mode ?? mode;
  const duration = active ? active.target_seconds ?? defaultMinutes.focus * 60
    : (effectiveMode === 'focus' ? focusMinutes : defaultMinutes[effectiveMode]) * 60;
  const deadline = active ? Date.parse(active.started_at) + duration * 1000 : rest?.end ?? null;
  const remaining = deadline === null ? duration : Math.min(duration, Math.max(0, Math.ceil((deadline - now) / 1000)));
  const running = Boolean(active || rest);

  useEffect(() => {
    if (!running) return;
    const update = () => setNow(Date.now());
    update();
    const interval = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [running]);

  useEffect(() => {
    if (!account || !sound) return;
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [account, sound]);

  useEffect(() => {
    if (remaining !== 0) return;
    if (active && completion.current !== active.id) {
      completion.current = active.id;
      finishEntry({ id: active.id, natural: true });
    } else if (!active && rest) {
      saveBreak(null);
      setMode('focus');
      if (sound) playSound();
      toast.success('Перерыв закончен');
    }
  }, [active, rest, remaining, finishEntry, sound]);

  useEffect(() => () => { if (audio.current) void audio.current.close().catch(() => undefined); }, []);

  function begin(task: string) {
    if (sound) unlockAudio();
    setNow(Date.now());
    if (mode === 'focus') start.mutate(task);
    else saveBreak({ mode, end: Date.now() + defaultMinutes[mode] * 60_000 });
  }

  function end() {
    if (active) finish.mutate({ id: active.id, natural: remaining === 0 });
    else saveBreak(null);
  }

  return {
    active, mode: effectiveMode, setMode, running, remaining, duration, sound, changeSound, preview,
    focusMinutes, changeLength, begin, end,
    loading, isError, busy: start.isPending || finish.isPending,
  };
}

const TimerContext = createContext<ReturnType<typeof usePomodoro> | null>(null);

export function PomodoroProvider({ children }: { children: ReactNode }) {
  const timer = usePomodoro();
  return <TimerContext.Provider value={timer}>{children}</TimerContext.Provider>;
}

function useTimer() {
  const timer = useContext(TimerContext);
  if (!timer) throw new Error('PomodoroProvider is required');
  return timer;
}

export function PomodoroDock() {
  const timer = useTimer();
  const { pathname } = useLocation();
  if (!timer.running || pathname === '/dashboard') return null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-violet-400/20 bg-violet-400/5 px-4 py-2 text-sm sm:px-6">
      <Link to="/dashboard" className="auth-link">{timer.mode === 'focus' ? 'Фокус' : 'Перерыв'} <span className="ml-1 font-mono">{formatTime(timer.remaining)}</span></Link>
      <button className="workspace-secondary text-xs" type="button" disabled={timer.busy} onClick={timer.end}>Остановить</button>
    </div>
  );
}

export default function PomodoroTimer() {
  const timer = useTimer();
  const location = useLocation();
  const requestedTask = (location.state as { focusTask?: string } | null)?.focusTask ?? '';
  const [task, setTask] = useState(requestedTask);
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', 'timer'],
    queryFn: async () => (await api.get<Array<{ id: string; title: string; status: string }>>('/tasks')).data,
  });
  const taskId = timer.active ? timer.active.task_id ?? '' : task;
  const options = tasks.filter((entry) => entry.status !== 'completed' || entry.id === taskId);
  const taskListed = options.some((entry) => entry.id === taskId);
  const progress = (1 - timer.remaining / timer.duration) * 100;

  return (
    <div className="grid items-center gap-5 rounded-xl border border-violet-400/15 bg-[#161522] p-4 sm:grid-cols-[minmax(130px,0.6fr)_minmax(0,1.4fr)] sm:p-5">
      <div className="grid place-items-center">
        <div className="grid aspect-square w-36 place-items-center rounded-full p-1.5 sm:w-40" style={{ background: `conic-gradient(#a78bfa ${progress}%, #343146 0)` }}>
          <div className="grid h-full w-full place-content-center rounded-full bg-[#1a1827] text-center">
            <span role="timer" aria-label="Оставшееся время" className="font-mono text-3xl font-semibold tracking-tight sm:text-4xl">{formatTime(timer.remaining)}</span>
            <span className="mt-1 text-xs text-text-muted">{timer.mode === 'focus' ? 'Фокус' : 'Перерыв'}</span>
          </div>
        </div>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Режим таймера">
          {modes.map((item) => (
            <button type="button" key={item.id} aria-pressed={timer.mode === item.id} disabled={timer.running || timer.busy}
              className={`workspace-secondary text-xs ${timer.mode === item.id ? 'border-violet-400 bg-violet-400/15 text-violet-100' : ''}`}
              onClick={() => timer.setMode(item.id)}>{item.label}</button>
          ))}
        </div>
        {timer.mode === 'focus' && (
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label className="min-w-0 space-y-1 text-xs text-text-muted">
              <span>Задача</span>
              <select name="focus-task" aria-label="Задача для фокуса" value={taskId} disabled={timer.running || timer.busy} onChange={(event) => setTask(event.target.value)} className="workspace-input w-full text-sm text-text-primary">
                <option value="">Свободный фокус</option>
                {taskId && !taskListed && <option value={taskId}>Выбранная задача</option>}
                {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-text-muted">
              <span>Длительность</span>
              <select name="focus-duration" aria-label="Длительность фокуса" value={timer.active ? timer.duration / 60 : timer.focusMinutes} onChange={(event) => timer.changeLength(Number(event.target.value))} disabled={timer.running || timer.busy} className="workspace-input w-full text-sm text-text-primary">
                {![15, 25, 45, 60].includes(timer.duration / 60) && <option value={timer.duration / 60}>{timer.duration / 60} мин</option>}
                {[15, 25, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} мин</option>)}
              </select>
            </label>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {timer.running
            ? <button className="workspace-primary" type="button" disabled={timer.busy} onClick={timer.end}>Остановить</button>
            : <button className="workspace-primary" type="button" disabled={timer.loading || timer.isError || timer.busy} onClick={() => timer.begin(taskId)}>Запустить</button>}
          <button className="workspace-secondary" type="button" aria-pressed={timer.sound} onClick={() => timer.changeSound(!timer.sound)}>{timer.sound ? 'Звук включён' : 'Звук выключен'}</button>
          {timer.sound && <button className="auth-link px-2 text-sm" type="button" onClick={() => void timer.preview()}>Проверить звук</button>}
        </div>
        {timer.isError && <p role="alert" className="text-sm text-red-300">Не удалось загрузить таймер. Обновите страницу.</p>}
      </div>
    </div>
  );
}
