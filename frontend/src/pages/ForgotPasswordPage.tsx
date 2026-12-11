import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthField, AuthForm, AuthSubmit, authError } from '../components/AuthForm';
import api from '../lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [requested, setRequested] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      if (!requested) {
        await api.post('/auth/forgot-password', { email });
        setRequested(true);
      } else {
        const newPassword = form.get('password');
        if (newPassword !== form.get('confirmPassword')) {
          setError('Пароли не совпадают.');
          return;
        }
        await api.post('/auth/reset-password', { email, code: form.get('code'), new_password: newPassword });
        navigate('/login', { replace: true });
      }
    } catch (requestError) {
      setError(authError(requestError, 'Не удалось восстановить пароль.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthForm
      title={requested ? 'Новый пароль' : 'Восстановление пароля'}
      description={requested ? `Если ${email} зарегистрирован, мы отправили на него код для сброса пароля.` : 'Укажите email от вашего аккаунта.'}
      error={error}
      footer={<Link to="/login">Вернуться ко входу</Link>}
    >
      <form className="space-y-4" onSubmit={submit}>
        {requested ? <>
          <AuthField label="Код из письма">
            <input name="code" className="auth-input auth-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required />
          </AuthField>
          <AuthField label="Новый пароль">
            <input name="password" className="auth-input" type="password" autoComplete="new-password" minLength={8} required />
          </AuthField>
          <AuthField label="Повторите пароль">
            <input name="confirmPassword" className="auth-input" type="password" autoComplete="new-password" minLength={8} required />
          </AuthField>
        </> : (
          <AuthField label="Email">
            <input name="email" className="auth-input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </AuthField>
        )}
        <AuthSubmit pending={pending}>{requested ? 'Сохранить пароль' : 'Получить код'}</AuthSubmit>
      </form>
      {requested && <button className="auth-link mt-4 w-full text-sm" disabled={pending} onClick={() => { setRequested(false); setError(''); }}>Запросить другой код</button>}
    </AuthForm>
  );
}
