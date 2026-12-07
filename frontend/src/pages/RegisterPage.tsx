import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Link } from 'react-router-dom';
import { AuthField, AuthForm, AuthSubmit, authError } from '../components/AuthForm';
import api from '../lib/api';

const schema = z.object({
  name: z.string().trim().min(2, 'Введите минимум два символа').max(100, 'До 100 символов'),
  email: z.string().trim().email('Введите корректный email'),
  password: z.string().min(8, 'Введите минимум восемь символов'),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Пароли не совпадают',
  path: ['confirmPassword'],
});

type RegisterFormData = z.infer<typeof schema>;

export default function RegisterPage() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterFormData>({
    resolver: zodResolver(schema),
  });
  const navigate = useNavigate();
  const [error, setError] = useState('');

  const onSubmit = async ({ name, email, password }: RegisterFormData) => {
    setError('');
    try {
      const { data } = await api.post('/auth/register', { name, email, password });
      navigate('/verify-email', { state: { email, purpose: 'registration', retryAfter: data.retry_after } });
    } catch (requestError) {
      setError(authError(requestError, 'Не удалось создать аккаунт.'));
    }
  };

  return (
    <AuthForm
      title="Создайте аккаунт"
      description="После регистрации подтвердите адрес кодом из письма."
      error={error}
      footer={<>Уже есть аккаунт? <Link to="/login">Войти</Link></>}
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        <AuthField label="Имя" error={errors.name?.message}>
          <input {...register('name')} autoComplete="name" className="auth-input" aria-invalid={!!errors.name} />
        </AuthField>
        <AuthField label="Email" error={errors.email?.message}>
          <input {...register('email')} type="email" autoComplete="username" className="auth-input" placeholder="name@example.com" aria-invalid={!!errors.email} />
        </AuthField>
        <AuthField label="Пароль" error={errors.password?.message}>
          <input {...register('password')} type="password" autoComplete="new-password" className="auth-input" placeholder="От 8 символов" aria-invalid={!!errors.password} />
        </AuthField>
        <AuthField label="Повторите пароль" error={errors.confirmPassword?.message}>
          <input {...register('confirmPassword')} type="password" autoComplete="new-password" className="auth-input" aria-invalid={!!errors.confirmPassword} />
        </AuthField>
        <AuthSubmit pending={isSubmitting}>Создать аккаунт</AuthSubmit>
      </form>
    </AuthForm>
  );
}
