import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthField, AuthForm, AuthSubmit, authError } from '../components/AuthForm';
import api from '../lib/api';
import { useAuthStore } from '../stores/authStore';

type Challenge = { email: string; purpose: 'login' | 'registration'; retryAfter: number };

export default function VerifyEmailPage() {
  const challenge = useLocation().state as Challenge | null;
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ code: string }>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [resendAt, setResendAt] = useState(() => Date.now() + (challenge?.retryAfter ?? 0) * 1000);
  const [now, setNow] = useState(Date.now);
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown, now]);

  if (!challenge) return <Navigate to="/login" replace />;
  const { email, purpose } = challenge;

  async function onSubmit({ code }: { code: string }) {
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/auth/verify-email', { email, purpose, code });
      setUser(data.user);
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(authError(requestError, 'Не удалось проверить код.'));
    }
  }

  async function resend() {
    setSending(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/auth/resend-verification', { email, purpose });
      setNotice('Отправили новый код.');
      setResendAt(Date.now() + data.retry_after * 1000);
      setNow(Date.now());
      reset();
    } catch (requestError) {
      setError(authError(requestError, 'Не удалось отправить код.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthForm
      title={purpose === 'login' ? 'Подтвердите вход' : 'Подтвердите email'}
      description={<>Введите шестизначный код из письма на <strong>{email}</strong>. Код действует 15 минут.</>}
      error={error}
      status={notice}
      footer={<Link to={purpose === 'login' ? '/login' : '/register'}>Изменить email</Link>}
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <AuthField label="Код из письма" error={errors.code?.message}>
          <input {...register('code', { required: 'Введите код', pattern: { value: /^\d{6}$/, message: 'Нужно 6 цифр' } })} className="auth-input auth-code" placeholder="000000" autoComplete="one-time-code" inputMode="numeric" maxLength={6} aria-invalid={!!errors.code} />
        </AuthField>
        <AuthSubmit pending={isSubmitting || sending}>Подтвердить</AuthSubmit>
      </form>
      <button className="auth-link mt-4 w-full text-sm" disabled={sending || isSubmitting || cooldown > 0} onClick={resend}>
        {sending ? 'Отправляем…' : cooldown ? `Повторная отправка через ${cooldown} с` : 'Отправить код ещё раз'}
      </button>
    </AuthForm>
  );
}
