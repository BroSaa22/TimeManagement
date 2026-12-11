import { useState, useRef, useCallback, Component, type ReactNode } from 'react';
import { useAuthStore } from '../stores/authStore';
import api from '../lib/api';
import { toast } from 'sonner';
import Avatar from '../components/ui/Avatar';

/* ── Error Boundary ───────────────────────────────────── */

class SettingsErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-[640px] mx-auto p-6">
          <h1 className="text-2xl font-bold text-text-primary">Настройки</h1>
          <p className="mt-4 text-sm text-red-400">
            Не удалось загрузить настройки. Обновите страницу.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function Section({
  title,
  children,
  className = '',
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-surface rounded-xl border border-border p-4 lg:p-6 shadow-sm ${className}`}>
      <h2 className="text-lg font-semibold text-text-primary mb-4">{title}</h2>
      {children}
    </section>
  );
}

/* ── Profile ──────────────────────────────────────────── */

function ProfileSection() {
  const user = useAuthStore((s) => s.user);
  const [name, setName] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/me', { name: name.trim() });
      useAuthStore.getState().setUser(data.user);
      setName(data.user.name);
      toast.success('Профиль сохранён');
    } catch {
      toast.error('Не удалось сохранить профиль');
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post('/auth/avatar', formData);
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        useAuthStore.getState().setUser({ ...currentUser, avatar_url: res.data.avatar_url });
      }
      toast.success('Фото загружено');
    } catch {
      toast.error('Не удалось загрузить фото');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }, []);

  const handleDelete = async () => {
    try {
      await api.delete('/auth/avatar');
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        useAuthStore.getState().setUser({ ...currentUser, avatar_url: null });
      }
      toast.success('Фото удалено');
    } catch {
      toast.error('Не удалось удалить фото');
    }
  };

  return (
    <Section title="Профиль">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <Avatar url={user?.avatar_url ?? null} name={user?.name ?? ''} size={80} />
          <div className="flex flex-col sm:flex-row sm:gap-2">
            <input
              name="avatar"
              ref={fileRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-text hover:bg-accent-hover disabled:opacity-50"
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? 'Загружаем…' : 'Загрузить фото'}
            </button>
            {user?.avatar_url && (
              <button
                onClick={handleDelete}
                className="px-4 py-2 border border-border text-sm font-medium rounded-lg hover:bg-surface transition min-h-[44px]"
              >
                Удалить фото
              </button>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium">Имя</label>
          <input
            id="profile-name"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg px-3 py-2 border border-border text-white caret-white placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent transition min-h-[44px]"
            style={{ backgroundColor: 'var(--bg)' }}
            placeholder="Ваше имя"
          />
        </div>
        <div>
          <label htmlFor="profile-email" className="mb-1.5 block text-sm font-medium">Email</label>
          <input
            id="profile-email"
            value={user?.email ?? ''}
            disabled
            className="min-h-11 w-full cursor-not-allowed rounded-lg border border-border bg-surface-hover px-3 py-2 text-text-muted"
          />
        </div>
        <button
          onClick={handleSave}
          disabled={saving || name.trim().length < 2}
          className="w-full sm:w-auto px-5 py-2 bg-accent text-accent-text text-sm font-medium rounded-lg hover:bg-accent-hover disabled:opacity-50 transition min-h-[44px]"
        >
          {saving ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </div>
    </Section>
  );
}

/* ── Security ─────────────────────────────────────────── */

function SecuritySection() {
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleChangePassword = async () => {
    setError('');
    if (newPwd !== confirmPwd) {
      setError('Пароли не совпадают');
      return;
    }
    if (newPwd.length < 8) {
      setError('Новый пароль должен содержать минимум восемь символов');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/auth/change-password', {
        current_password: oldPwd,
        new_password: newPwd,
      });
      toast.success('Пароль изменён');
      useAuthStore.getState().logout();
    } catch (e: any) {
      const status = e.response?.status;
      if (status === 400) {
        toast.error('Неверный текущий пароль');
      } else if (status === 422) {
        toast.error('Проверьте поля формы');
      } else {
        toast.error('Не удалось изменить пароль');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Section title="Пароль">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-text-primary mb-1.5">Текущий пароль</label>
          <input
            name="current-password"
            type="password"
            value={oldPwd}
            onChange={(e) => setOldPwd(e.target.value)}
            className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
            autoComplete="current-password"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-text-primary mb-1.5">Новый пароль</label>
          <input
            name="new-password"
            type="password"
            value={newPwd}
            onChange={(e) => setNewPwd(e.target.value)}
            className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
            placeholder="От 8 символов"
            autoComplete="new-password"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-text-primary mb-1.5">Повторите пароль</label>
          <input
            name="confirm-new-password"
            type="password"
            value={confirmPwd}
            onChange={(e) => setConfirmPwd(e.target.value)}
            className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-text-primary caret-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
            autoComplete="new-password"
          />
        </div>
        {error && <p className="text-red-500 text-sm">{error}</p>}
        <button
          onClick={handleChangePassword}
          disabled={submitting || !oldPwd || !newPwd || !confirmPwd}
          className="w-full sm:w-auto px-5 py-2 bg-accent text-accent-text text-sm font-medium rounded-lg hover:bg-accent-hover disabled:bg-gray-600 disabled:cursor-not-allowed disabled:opacity-60 transition min-h-[44px]"
        >
          {submitting ? 'Сохраняем…' : 'Изменить пароль'}
        </button>
      </div>
    </Section>
  );
}

/* ── Danger zone ──────────────────────────────────────── */

function DangerSection() {
  const user = useAuthStore((s) => s.user);
  const [showModal, setShowModal] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleDelete = async () => {
    if (confirmEmail !== user?.email || !password) return;
    setSubmitting(true);
    try {
      await api.delete('/auth/me', { data: { password } });
      toast.success('Аккаунт удалён');
      useAuthStore.getState().logout();
    } catch (e: any) {
      const detail = e.response?.data?.detail;
      if (e.response?.status === 400 && detail) {
        toast.error(detail);
      } else {
        toast.error('Не удалось удалить аккаунт');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="rounded-xl border-2 border-red-500/30 bg-red-950/30 p-4 lg:p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-red-400 mb-2">Удаление аккаунта</h2>
        <p className="text-sm text-text-muted mb-4">
          Ваши цели, задачи, привычки и записи времени будут удалены без возможности восстановления.
        </p>
        <button
          onClick={() => setShowModal(true)}
          className="w-full sm:w-auto px-5 py-2 bg-red-500 text-white text-sm font-medium rounded-lg hover:bg-red-600 transition min-h-[44px]"
        >
          Удалить аккаунт
        </button>
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
          <div className="border border-border rounded-xl shadow-2xl p-4 lg:p-6 w-full lg:max-w-md mx-4" style={{ backgroundColor: 'var(--surface)' }}>
            <h3 className="text-lg font-semibold text-red-400 mb-2">Удалить аккаунт?</h3>
            <p className="text-sm text-text-muted mb-4">
              Введите email и пароль для подтверждения.
            </p>
            <input
              name="confirm-delete-email"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 mb-3 min-h-[44px]"
              placeholder="your@email.com"
            />
            <input
              name="confirm-delete-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-border bg-surface text-text-primary caret-text-primary rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 mb-4 min-h-[44px]"
              placeholder="Пароль"
            />
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={handleDelete}
                disabled={submitting || confirmEmail !== user?.email || !password}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm font-medium transition min-h-[44px]"
              >
                {submitting ? 'Удаляем…' : 'Удалить'}
              </button>
              <button
                onClick={() => {
                  setShowModal(false);
                  setConfirmEmail('');
                  setPassword('');
                }}
                className="flex-1 py-2 border border-border text-text-primary rounded-lg hover:bg-surface text-sm transition"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Page ─────────────────────────────────────────────── */

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);

  if (!user) {
    return (
      <div className="max-w-[640px] mx-auto p-6">
        <h1 className="text-2xl font-bold text-text-primary">Настройки</h1>
        <p className="mt-4 text-sm text-text-muted">Загрузка…</p>
      </div>
    );
  }

  return (
    <SettingsErrorBoundary>
      <div className="max-w-[640px] mx-auto p-6 space-y-6">
        <h1 className="text-2xl font-bold text-text-primary">Настройки</h1>
        <ProfileSection />
        <SecuritySection />
        <DangerSection />
      </div>
    </SettingsErrorBoundary>
  );
}
