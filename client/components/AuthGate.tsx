import React, { useState } from 'react';
import { api, ApiError } from '../api';
import type { AuthSession } from '../types';
import { NeonIcon } from './NeonIcon';

interface AuthGateProps {
  bootstrapRequired: boolean;
  backendOnline: boolean;
  maintenanceMode: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onEnterPreview: (asAdmin: boolean) => void;
  onNotify: (msg: string) => void;
}

export function AuthGate({
  bootstrapRequired,
  backendOnline,
  maintenanceMode,
  onAuthenticated,
  onEnterPreview,
  onNotify,
}: AuthGateProps) {
  const [mode, setMode] = useState<'code' | 'student' | 'admin'>(bootstrapRequired ? 'admin' : 'code');
  const [botCode, setBotCode] = useState('');
  const [studentName, setStudentName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleBotCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botCode.trim()) return;
    setBusy(true);
    try {
      const session = await api.loginWithCode(botCode.trim());
      onAuthenticated(session);
      onNotify('Вход выполнен через код бота');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось войти по коду');
    } finally {
      setBusy(false);
    }
  };

  const handleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const session = await api.loginStudent(studentName.trim() || 'Веб-ученик');
      onAuthenticated(session);
      onNotify('Учебная сессия создана');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка входа');
    } finally {
      setBusy(false);
    }
  };

  const handleAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminPassword) return;
    setBusy(true);
    try {
      const session = bootstrapRequired
        ? await api.setupAdmin(adminPassword)
        : await api.loginAdmin(adminPassword);
      onAuthenticated(session);
      onNotify(bootstrapRequired ? 'Пароль администратора сохранён' : 'Вход администратора выполнен');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка входа администратора');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto mt-8">
      <div className="lbt-card">
        <div className="flex items-center gap-3 mb-4">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#2a3040]"
            style={{ background: 'var(--card3)' }}
          >
            <NeonIcon name="bot" color="cyan" size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#e8ecf3] tracking-tight">Вход в учебный портал</h2>
            <p className="text-xs text-[#8b94a8]">
              Синхронизация с Telegram / ВКонтакте и панель управления курсами
            </p>
          </div>
        </div>

        {maintenanceMode && (
          <div className="mb-4 p-3 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-xs text-[#fbbf24] flex items-center gap-2">
            <NeonIcon name="wrench" color="amber" size={15} />
            <span>Включён режим обслуживания — вход открыт только администраторам.</span>
          </div>
        )}

        {!backendOnline && (
          <div className="mb-4 p-3 rounded-lg border border-[#4fc3f7]/30 bg-[#4fc3f7]/8 text-xs text-[#bae6fd] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-[#4fc3f7]">
              <NeonIcon name="server" color="cyan" size={15} />
              <span>Spring Boot сервер на порту 8080 не обнаружен</span>
            </div>
            <p className="text-[#8b94a8] leading-relaxed">
              В текущем окружении запущен только веб-интерфейс. Запустите{' '}
              <code className="text-[#e8ecf3]">./run_local.sh</code> локально для работы с PostgreSQL или откройте
              интерактивный предпросмотр интерфейса.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className="lbt-btn primary text-xs" onClick={() => onEnterPreview(false)}>
                <NeonIcon name="user" color="cyan" size={14} />
                Предпросмотр ученика
              </button>
              <button type="button" className="lbt-btn text-xs" onClick={() => onEnterPreview(true)}>
                <NeonIcon name="crown" color="amber" size={14} />
                Предпросмотр админа
              </button>
            </div>
          </div>
        )}

        {backendOnline && (
          <>
            <div className="grid grid-cols-3 gap-1.5 mb-4">
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'code' ? 'sel' : ''}`}
                onClick={() => setMode('code')}
              >
                <NeonIcon name="key" color="cyan" size={14} />
                Код из бота
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'student' ? 'sel' : ''}`}
                onClick={() => setMode('student')}
              >
                <NeonIcon name="user" color="green" size={14} />
                Веб-ученик
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'admin' ? 'sel' : ''}`}
                onClick={() => setMode('admin')}
              >
                <NeonIcon name="shield" color="amber" size={14} />
                Админ
              </button>
            </div>

            {mode === 'code' && (
              <form onSubmit={handleBotCode} className="space-y-3">
                <p className="text-xs text-[#8b94a8]">
                  Отправьте <code className="text-[#4fc3f7]">/web</code> или <code className="text-[#4fc3f7]">/link</code>{' '}
                  боту в Telegram / ВК и введите 6-значный код:
                </p>
                <input
                  className="lbt-input font-mono uppercase tracking-widest text-center text-base"
                  placeholder="Например: X7K2M9"
                  maxLength={10}
                  value={botCode}
                  onChange={(e) => setBotCode(e.target.value)}
                />
                <button type="submit" className="lbt-btn primary w-full" disabled={busy || !botCode.trim()}>
                  <NeonIcon name="play" color="cyan" size={14} />
                  {busy ? 'Проверка кода...' : 'Войти в аккаунт бота'}
                </button>
              </form>
            )}

            {mode === 'student' && (
              <form onSubmit={handleStudent} className="space-y-3">
                <p className="text-xs text-[#8b94a8]">
                  Начните обучение сразу в браузере. Позже аккаунт можно объединить с Telegram или ВК в настройках.
                </p>
                <input
                  className="lbt-input"
                  placeholder="Ваше имя (необязательно)"
                  maxLength={48}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                />
                <button type="submit" className="lbt-btn primary w-full" disabled={busy}>
                  <NeonIcon name="book" color="cyan" size={14} />
                  {busy ? 'Создание сессии...' : 'Начать обучение'}
                </button>
              </form>
            )}

            {mode === 'admin' && (
              <form onSubmit={handleAdmin} className="space-y-3">
                <p className="text-xs text-[#8b94a8]">
                  {bootstrapRequired
                    ? 'Первичная настройка: задайте пароль веб-администратора (минимум 6 символов).'
                    : 'Введите пароль веб-администратора (WEB_ADMIN_PASSWORD или заданный при первом запуске):'}
                </p>
                <input
                  type="password"
                  className="lbt-input"
                  placeholder={bootstrapRequired ? 'Новый пароль (от 6 символов)' : 'Пароль администратора'}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
                <button type="submit" className="lbt-btn primary w-full" disabled={busy || !adminPassword}>
                  <NeonIcon name="lock" color="amber" size={14} />
                  {busy
                    ? 'Проверка...'
                    : bootstrapRequired
                      ? 'Сохранить пароль и войти'
                      : 'Войти как администратор'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
