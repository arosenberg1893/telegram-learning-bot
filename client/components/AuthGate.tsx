import React, { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import type { AuthSession } from '../types';
import { NeonIcon } from './NeonIcon';

interface AuthGateProps {
  bootstrapRequired?: boolean;
  backendOnline: boolean;
  testingMode: boolean;
  googleClientId?: string | null;
  telegramBotUsername?: string | null;
  maintenanceMode: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onEnterPreview: (asAdmin: boolean) => void;
  onNotify: (msg: string) => void;
}

export function AuthGate({
  backendOnline,
  testingMode,
  googleClientId,
  telegramBotUsername,
  maintenanceMode,
  onAuthenticated,
  onEnterPreview,
  onNotify,
}: AuthGateProps) {
  const [mode, setMode] = useState<'google' | 'telegram' | 'student'>('google');
  const [botCode, setBotCode] = useState('');
  const [googleEmail, setGoogleEmail] = useState('kurlikChelovek@gmail.com');
  const [googleName, setGoogleName] = useState('');
  const [showManualGoogle, setShowManualGoogle] = useState(false);
  const [showManualBotCode, setShowManualBotCode] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [busy, setBusy] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const telegramContainerRef = useRef<HTMLDivElement>(null);

  // 1-клик вход через Google ID Token (GIS)
  useEffect(() => {
    if (!googleClientId) return;
    const win = window as any;

    const initGsi = () => {
      if (!win.google?.accounts?.id || !googleBtnRef.current) return;
      win.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (res: any) => {
          if (!res?.credential) return;
          setBusy(true);
          try {
            const session = await api.loginGoogle(res.credential);
            onAuthenticated(session);
            onNotify(
              session.admin
                ? 'Вход через Google: подтверждены права Администратора'
                : 'Вход через Google: профиль Ученика'
            );
          } catch (err) {
            onNotify(err instanceof ApiError ? err.message : 'Ошибка авторизации через Google');
          } finally {
            setBusy(false);
          }
        },
      });

      win.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_blue',
        size: 'large',
        shape: 'rectangular',
        text: 'signin_with',
        locale: 'ru',
        width: 320,
      });
    };

    if (win.google?.accounts?.id) {
      initGsi();
    } else {
      const existing = document.getElementById('gsi-client-script');
      if (!existing) {
        const s = document.createElement('script');
        s.id = 'gsi-client-script';
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.defer = true;
        s.onload = initGsi;
        document.head.appendChild(s);
      }
    }
  }, [googleClientId, mode, onAuthenticated, onNotify]);

  // Telegram Login Widget
  useEffect(() => {
    if (!telegramBotUsername || mode !== 'telegram' || !telegramContainerRef.current) return;
    const win = window as any;
    win.onTelegramAuth = async (user: any) => {
      if (!user?.id) return;
      setBusy(true);
      try {
        const session = await api.loginTelegram({
          id: user.id,
          first_name: user.first_name,
          username: user.username,
          auth_date: user.auth_date ? String(user.auth_date) : undefined,
          hash: user.hash,
        });
        onAuthenticated(session);
        onNotify(
          session.admin
            ? 'Вход через Telegram: подтверждены права Администратора'
            : 'Вход через Telegram: профиль Ученика'
        );
      } catch (err) {
        onNotify(err instanceof ApiError ? err.message : 'Ошибка Telegram авторизации');
      } finally {
        setBusy(false);
      }
    };

    const container = telegramContainerRef.current;
    container.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.setAttribute('data-telegram-login', telegramBotUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-userpic', 'true');
    script.setAttribute('data-radius', '8');
    script.setAttribute('data-onauth', 'onTelegramAuth(user)');
    script.setAttribute('data-request-access', 'write');
    script.async = true;
    container.appendChild(script);
  }, [telegramBotUsername, mode, onAuthenticated, onNotify]);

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

  const handleDirectGoogleLogin = async (emailToUse: string, nameToUse?: string) => {
    setBusy(true);
    try {
      const session = await api.loginGoogle(undefined, emailToUse.trim(), nameToUse?.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? `Вход через Google (${emailToUse}): права Администратора`
          : `Вход через Google (${emailToUse}): профиль Ученика`
      );
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка входа через Google');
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
              Авторизация через Google и Telegram с авто-определением прав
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
          <div className="p-3.5 rounded-xl border border-[#4fc3f7]/50 bg-[#4fc3f7]/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#4fc3f7] flex items-center gap-1.5">
                <NeonIcon name="zap" color="cyan" size={14} />
                Режим тестирования (TESTING_MODE=true)
              </span>
              <span className="text-[11px] text-[#8b94a8]">1 клик без паролей</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="lbt-btn primary text-xs"
                disabled={busy}
                onClick={handleTestAdmin}
              >
                <NeonIcon name="crown" color="amber" size={14} />
                ⚡ Войти как Админ
              </button>
              <button
                type="button"
                className="lbt-btn text-xs"
                disabled={busy}
                onClick={handleTestStudent}
              >
                <NeonIcon name="user" color="cyan" size={14} />
                ⚡ Войти как Ученик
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
                className={`lbt-btn text-xs ${mode === 'google' ? 'sel' : ''}`}
                onClick={() => setMode('google')}
              >
                <NeonIcon name="globe" color="purple" size={14} />
                Google
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'telegram' ? 'sel' : ''}`}
                onClick={() => setMode('telegram')}
              >
                <NeonIcon name="bot" color="cyan" size={14} />
                Telegram
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs ${mode === 'student' ? 'sel' : ''}`}
                onClick={() => setMode('student')}
              >
                <NeonIcon name="user" color="green" size={14} />
                Гость
              </button>
            </div>

            {/* Вход через Google */}
            {mode === 'google' && (
              <div className="space-y-3 pt-1">
                {googleClientId ? (
                  <div className="space-y-3 text-center">
                    <p className="text-xs text-[#8b94a8]">
                      Выберите ваш Google-аккаунт во всплывающем окне Google:
                    </p>
                    <div ref={googleBtnRef} className="flex justify-center my-2" />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[#8b94a8] leading-relaxed">
                      Вход в 1 клик через Google. Если email совпадает с{' '}
                      <code className="text-[#4fc3f7]">ADMIN_GOOGLE_EMAIL</code>, вы автоматически получаете права администратора:
                    </p>

                    <button
                      type="button"
                      className="lbt-btn primary w-full text-xs py-2.5 flex items-center justify-center gap-2"
                      disabled={busy}
                      onClick={() => handleDirectGoogleLogin(googleEmail, 'kurlik')}
                    >
                      <NeonIcon name="globe" color="purple" size={16} />
                      Войти как {googleEmail}
                    </button>

                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        className="text-[11px] text-[#4fc3f7] hover:underline"
                        onClick={() => setShowManualGoogle(!showManualGoogle)}
                      >
                        {showManualGoogle ? 'Скрыть выбор аккаунта' : 'Выбрать другой Google email...'}
                      </button>
                    </div>

                    {showManualGoogle && (
                      <div className="space-y-2 p-3 rounded-lg bg-[#0d0f14] border border-[#2a3040]">
                        <input
                          type="email"
                          className="lbt-input"
                          placeholder="Ваш Google email"
                          value={googleEmail}
                          onChange={(e) => setGoogleEmail(e.target.value)}
                        />
                        <button
                          type="button"
                          className="lbt-btn text-xs w-full"
                          disabled={busy || !googleEmail.trim()}
                          onClick={() => handleDirectGoogleLogin(googleEmail, googleName)}
                        >
                          Войти с указанным email
                        </button>
                      </div>
                    )}

                    <div className="p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed">
                      💡 <b>Для нативного окна Google:</b> укажите <code className="text-[#4fc3f7]">GOOGLE_CLIENT_ID</code> в файле <code className="text-[#e8ecf3]">.env</code> — тогда здесь появится официальная кнопка Google со всплывающим окном выбора аккаунтов прямо в браузере.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Вход через Telegram */}
            {mode === 'telegram' && (
              <div className="space-y-3 pt-1">
                {telegramBotUsername ? (
                  <div className="space-y-3 text-center">
                    <p className="text-xs text-[#8b94a8]">
                      Официальный вход через Telegram аккаунт:
                    </p>
                    <div ref={telegramContainerRef} className="flex justify-center my-2" />
                    <div className="text-center">
                      <a
                        href={`https://t.me/${telegramBotUsername}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[#4fc3f7] hover:underline inline-flex items-center gap-1"
                      >
                        <NeonIcon name="send" color="cyan" size={12} />
                        Открыть бота @{telegramBotUsername} в Telegram
                      </a>
                    </div>
                  </div>
                ) : null}

                <div className="pt-1">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-[#8b94a8]">Вход по одноразовому коду бота:</span>
                    <button
                      type="button"
                      className="text-[11px] text-[#4fc3f7] hover:underline"
                      onClick={() => setShowManualBotCode(!showManualBotCode)}
                    >
                      {showManualBotCode ? 'Скрыть код' : 'Ввести код /web...'}
                    </button>
                  </div>

                  {showManualBotCode && (
                    <form onSubmit={handleBotCode} className="space-y-2">
                      <input
                        className="lbt-input font-mono uppercase tracking-widest text-center text-sm"
                        placeholder="Например: X7K2M9"
                        maxLength={10}
                        value={botCode}
                        onChange={(e) => setBotCode(e.target.value)}
                      />
                      <button type="submit" className="lbt-btn primary w-full text-xs" disabled={busy || !botCode.trim()}>
                        {busy ? 'Проверка...' : 'Подтвердить код'}
                      </button>
                    </form>
                  )}
                </div>

                <div className="p-2.5 rounded-lg bg-[#0d0f14] border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed">
                  💡 Если ваш Telegram ID равен <code className="text-[#e8ecf3]">ADMIN_TELEGRAM_ID</code> или есть в базе данных, сервер <b>автоматически даёт права администратора</b>.
                </div>
              </div>
            )}

            {/* Вход для гостя / студента без привязки */}
            {mode === 'student' && (
              <form onSubmit={handleStudentQuick} className="space-y-3 pt-1">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Быстрый запуск обучения в браузере. Вы сможете привязать Telegram или Google позже в «Настройках».
                </p>
                <input
                  className="lbt-input"
                  placeholder="Имя ученика"
                  maxLength={48}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                />
                <button type="submit" className="lbt-btn primary w-full text-xs" disabled={busy}>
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
