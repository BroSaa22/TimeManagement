import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Link } from 'react-router-dom';
import { AuthField, AuthForm, AuthSubmit, authError } from '../components/AuthForm';
import api from '../lib/api';

const schema = z.object({
  email: z.string().trim().email('Введите корректный email'),
  password: z.string().min(1, 'Введите пароль'),
});

type LoginFormData = z.infer<typeof schema>;

export default function LoginPage() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginFormData>({
    resolver: zodResolver(schema),
  });
  const navigate = useNavigate();
  const [error, setError] = useState('');

  const onSubmit = async (data: LoginFormData) => {
    setError('');
    try {
      const { data: result } = await api.post('/auth/login', data);
      navigate('/verify-email', { state: { email: data.email, purpose: result.purpose, retryAfter: result.retry_after } });
    } catch (requestError) {
      setError(authError(requestError, 'Не удалось войти.'));
    }
  };

  return (
    <AuthForm
      title="Вход"
      description="Введите email и пароль. Мы отправим код подтверждения на вашу почту."
      error={error}
      footer={<>Первый раз в Chronos? <Link to="/register">Создать аккаунт</Link></>}
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        <AuthField label="Email" error={errors.email?.message}>
          <input {...register('email')} type="email" autoComplete="username" className="auth-input" placeholder="name@example.com" aria-invalid={!!errors.email} />
        </AuthField>
        <AuthField label="Пароль" error={errors.password?.message}>
          <input {...register('password')} type="password" autoComplete="current-password" className="auth-input" aria-invalid={!!errors.password} />
        </AuthField>
        <div className="text-right text-sm"><Link className="auth-link" to="/forgot-password">Забыли пароль?</Link></div>
        <AuthSubmit pending={isSubmitting}>Получить код</AuthSubmit>
      </form>
    </AuthForm>
  );
}
