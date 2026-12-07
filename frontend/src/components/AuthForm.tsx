import type { ReactNode } from 'react';
import { isAxiosError } from 'axios';

export function authError(error: unknown, fallback: string) {
  if (!isAxiosError(error)) return fallback;
  const detail = error.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (error.response?.status === 429) return 'Слишком много запросов. Попробуйте позже.';
  return error.response ? fallback : 'Нет связи с сервером. Попробуйте ещё раз.';
}

export function AuthForm({
  title, description, error, status, children, footer,
}: {
  title: string;
  description: ReactNode;
  error?: string;
  status?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="mb-7 flex items-center gap-2.5 text-sm font-semibold tracking-wide text-text-primary">
          <span aria-hidden="true" className="auth-mark"><span /></span>
          Chronos
        </div>
        <h1 id="auth-title" className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 break-words text-sm leading-6 text-text-muted">{description}</p>
        {error && <p role="alert" className="auth-error">{error}</p>}
        {status && <p role="status" className="auth-status">{status}</p>}
        <div className="mt-6">{children}</div>
        {footer && <div className="auth-footer">{footer}</div>}
      </section>
    </main>
  );
}

export function AuthField({
  label, error, children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{label}</span>
      {children}
      {error && <span role="alert" className="block text-xs text-red-300">{error}</span>}
    </label>
  );
}

export function AuthSubmit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <button className="auth-submit" type="submit" disabled={pending}>{pending ? 'Подождите…' : children}</button>;
}
