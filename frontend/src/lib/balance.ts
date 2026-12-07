import { format, parseISO } from 'date-fns';

const defaultAreas = [
  { id: 'career', label: 'Карьера', color: '#a78bfa' },
  { id: 'finances', label: 'Финансы', color: '#818cf8' },
  { id: 'health', label: 'Здоровье', color: '#60a5fa' },
  { id: 'relationships', label: 'Отношения', color: '#38bdf8' },
  { id: 'learning', label: 'Обучение', color: '#2dd4bf' },
  { id: 'rest', label: 'Отдых', color: '#4ade80' },
  { id: 'environment', label: 'Среда', color: '#fbbf24' },
  { id: 'meaning', label: 'Смысл', color: '#fb7185' },
] as const;

export type Scores = Record<string, number>;
export type AreaLabels = Record<string, string>;
export const defaultLabels = Object.fromEntries(defaultAreas.map(({ id, label }) => [id, label]));
const additionalColors = ['#e879f9', '#fb923c', '#34d399', '#f472b6'];
export const areasFrom = (labels: AreaLabels) => Object.entries(labels).map(([id, label], index) => ({
  id, label, color: defaultAreas.find((area) => area.id === id)?.color ?? additionalColors[index % additionalColors.length],
}));

export interface CheckInDraft {
  scores: Scores;
  area_labels: AreaLabels;
  reflection: string;
  next_step: string;
}

export interface CheckIn extends CheckInDraft {
  day: string;
  action_task_id: string | null;
}

export const balanceKey = ['balance'] as const;
export const average = (scores: Scores) => Object.values(scores).reduce((total, score) => total + score, 0) / Object.keys(scores).length;
export const displayDate = (day: string) => format(parseISO(day), 'dd.MM.yyyy');
