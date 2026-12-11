import React, { useState } from 'react';
import { api, ApiError } from '../api';
import type { AuthSession } from '../types';
import { NeonIcon } from './NeonIcon';

interface AuthGateProps {
  bootstrapRequired?: boolean;
  backendOnline: boolean;
  testingMode: boolean;
  maintenanceMode: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onEnterPreview: (asAdmin: boolean) => void;
  onNotify: (msg: string) => void;
}

export function AuthGate({
  backendOnline,
  testingMode,
  maintenanceMode,
  onAuthenticated,
  onEnterPreview,
  onNotify,
}: AuthGateProps) {
  const [mode, setMode] = useState<'telegram' | 'google' | 'student'>('telegram');
  const [botCode, setBotCode] = useState('');
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [busy, setBusy] = useState(false);

  const handleTestAdmin = async () => {
    setBusy(true);
    try {
      const session = await api.loginTestAdmin();
      onAuthenticated(session);
      onNotify('Вход в режиме тестирования: Администратор');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка тестового входа');
    } finally {
      setBusy(false);
    }
  };

  const handleTestStudent = async () => {
    setBusy(true);
    try {
      const session = await api.loginTestStudent();
      onAuthenticated(session);
      onNotify('Вход в режиме тестирования: Ученик');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка тестового входа');
    } finally {
      setBusy(false);
    }
  };

  const handleBotCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botCode.trim()) return;
    setBusy(true);
    try {
      const session = await api.loginWithCode(botCode.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? 'Вход выполнен: учётная запись Администратора Telegram'
          : 'Вход выполнен: учётная запись Ученика Telegram'
      );
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось войти по коду бота');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleEmail.trim()) return;
    setBusy(true);
    try {
      const session = await api.loginGoogle(undefined, googleEmail.trim(), googleName.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? 'Вход через Google: подтверждены права Администратора'
          : 'Вход через Google: профиль Ученика'
      );
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка входа через Google');
    } finally {
      setBusy(false);
    }
  };

  const handleStudentQuick = async (e: React.FormEvent) => {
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

  return (
    <div className="max-w-lg mx-auto mt-6">
      <div className="lbt-card space-y-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#2a3040]"
            style={{ background: 'var(--card3)' }}
          >
            <NeonIcon name="bot" color="cyan" size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#e8ecf3] tracking-tight">Вход в учебный портал</h2>
            <p className="text-xs text-[#8b94a8]">
              Авторизация через Telegram и Google с авто-определением роли
            </p>
          </div>
        </div>

        {maintenanceMode && (
          <div className="p-3 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-xs text-[#fbbf24] flex items-center gap-2">
            <NeonIcon name="wrench" color="amber" size={15} />
            <span>Включён режим обслуживания — доступ только для администраторов.</span>
          </div>
        )}

        {/* Быстрый вход для тестирования при TESTING_MODE=true */}
        {testingMode && (
          <div className="p-3.5 rounded-xl border border-[#f59e0b]/50 bg-[#f59e0b]/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#fbbf24] flex items-center gap-1.5">
                <NeonIcon name="zap" color="amber" size={14} />
                Режим тестирования (TESTING_MODE=true)
              </span>
              <span className="text-[11px] text-[#8b94a8]">1-клик вход без ботов</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="lbt-btn primary text-xs"
                disabled={busy}
                onClick={handleTestAdmin}
              >
                <NeonIcon name="crown" color="amber" size={14} />
                Войти как Админ
              </button>
              <button
                type="button"
                className="lbt-btn text-xs"
                disabled={busy}
                onClick={handleTestStudent}
              >
                <NeonIcon name="user" color="cyan" size={14} />
                Войти как Ученик
              </button>
            </div>
          </div>
        )}

        {!backendOnline && (
          <div className="p-3 rounded-lg border border-[#4fc3f7]/30 bg-[#4fc3f7]/8 text-xs text-[#bae6fd] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-[#4fc3f7]">
              <NeonIcon name="server" color="cyan" size={15} />
              <span>Spring Boot сервер на порту 8080 не обнаружен</span>
            </div>
            <p className="text-[#8b94a8] leading-relaxed">
              Запустите <code className="text-[#e8ecf3]">./run_local.sh</code> локально или откройте интерактивный
              демо-предпросмотр:
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className="lbt-btn primary text-xs" onClick={() => onEnterPreview(false)}>
                <NeonIcon name="user" color="cyan" size={14} />
                Демо ученика
              </button>
              <button type="button" className="lbt-btn text-xs" onClick={() => onEnterPreview(true)}>
                <NeonIcon name="crown" color="amber" size={14} />
                Демо админа
              </button>
            </div>
          </div>
        )}

        {backendOnline && (
          <>
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'telegram' ? 'sel' : ''}`}
                onClick={() => setMode('telegram')}
              >
                <NeonIcon name="bot" color="cyan" size={14} />
                Telegram (/web)
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'google' ? 'sel' : ''}`}
                onClick={() => setMode('google')}
              >
                <NeonIcon name="globe" color="purple" size={14} />
                Google Аккаунт
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'student' ? 'sel' : ''}`}
                onClick={() => setMode('student')}
              >
                <NeonIcon name="user" color="green" size={14} />
                Веб-сессия
              </button>
            </div>

            {mode === 'telegram' && (
              <form onSubmit={handleBotCode} className="space-y-3 pt-1">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Отправьте боту команду <code className="text-[#4fc3f7] font-bold">/web</code> в Telegram или ВК и
                  введите 6-значный код:
                </p>
                <input
                  className="lbt-input font-mono uppercase tracking-widest text-center text-base"
                  placeholder="Например: X7K2M9"
                  maxLength={10}
                  value={botCode}
                  onChange={(e) => setBotCode(e.target.value)}
                />
                <div className="p-2.5 rounded-lg bg-[#0d0f14] border border-[#2a3040] text-[11px] text-[#8b94a8]">
                  💡 Если ваш аккаунт указан в <code className="text-[#e8ecf3]">ADMIN_TELEGRAM_ID</code> или в таблице
                  администраторов, система <b>автоматически предоставит права админа</b>.
                </div>
                <button type="submit" className="lbt-btn primary w-full" disabled={busy || !botCode.trim()}>
                  <NeonIcon name="play" color="cyan" size={14} />
                  {busy ? 'Проверка кода...' : 'Войти через бота'}
                </button>
              </form>
            )}

            {mode === 'google' && (
              <form onSubmit={handleGoogleLogin} className="space-y-3 pt-1">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Войдите под своим Google-аккаунтом. Если адрес совпадает с{' '}
                  <code className="text-[#4fc3f7]">ADMIN_GOOGLE_EMAIL</code>, вы автоматически войдёте как администратор.
                </p>
                <input
                  type="email"
                  className="lbt-input"
                  placeholder="Ваш адрес Google (user@gmail.com)"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                />
                <input
                  type="text"
                  className="lbt-input"
                  placeholder="Имя для отображения (необязательно)"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                />
                <button type="submit" className="lbt-btn primary w-full" disabled={busy || !googleEmail.trim()}>
                  <NeonIcon name="globe" color="purple" size={14} />
                  {busy ? 'Авторизация...' : 'Войти с Google'}
                </button>
              </form>
            )}

            {mode === 'student' && (
              <form onSubmit={handleStudentQuick} className="space-y-3 pt-1">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Быстрый запуск обучения в браузере. Вы сможете привязать Telegram или ВК позже в «Настройках».
                </p>
                <input
                  className="lbt-input"
                  placeholder="Имя ученика"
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
          </>
        )}
      </div>
    </div>
  );
}
