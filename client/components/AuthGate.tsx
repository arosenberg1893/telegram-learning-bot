import React, { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import type { AuthSession } from '../types';
import { NeonIcon } from './NeonIcon';

interface AuthGateProps {
  bootstrapRequired?: boolean;
  backendOnline: boolean;
  testingMode: boolean;
  testingPasswordRequired?: boolean;
  googleClientId?: string | null;
  telegramBotUsername?: string | null;
  maintenanceMode: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onEnterPreview: (asAdmin: boolean) => void;
  onNotify: (msg: string) => void;
}

type AuthTab = 'email' | 'google' | 'telegram' | 'botcode' | 'guest';

export function AuthGate({
  backendOnline,
  testingMode,
  testingPasswordRequired,
  googleClientId,
  telegramBotUsername,
  maintenanceMode,
  onAuthenticated,
  onEnterPreview,
  onNotify,
}: AuthGateProps) {
  const [tab, setTab] = useState<AuthTab>('email');

  // Email OTP state
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailStep, setEmailStep] = useState<1 | 2>(1);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Testing mode state
  const [testPassword, setTestPassword] = useState('');

  // Google state
  const [googleEmail, setGoogleEmail] = useState('rosenberg1893@gmail.com');
  const [googleName, setGoogleName] = useState('');
  const [showManualGoogle, setShowManualGoogle] = useState(false);

  // Bot code state
  const [botCode, setBotCode] = useState('');

  // Guest state
  const [studentName, setStudentName] = useState('');

  // General state
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const telegramContainerRef = useRef<HTMLDivElement>(null);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  // Google Identity Services (One Tap / Sign-In Button)
  useEffect(() => {
    if (!googleClientId || tab !== 'google') return;
    const win = window as any;

    const initGsi = () => {
      if (!win.google?.accounts?.id || !googleBtnRef.current) return;
      win.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (res: any) => {
          if (!res?.credential) return;
          setBusy(true);
          setErrorMsg(null);
          try {
            const session = await api.loginGoogle(res.credential);
            onAuthenticated(session);
            onNotify(
              session.admin
                ? 'Вход через Google: подтверждены права Администратора'
                : 'Вход через Google: профиль Ученика'
            );
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Ошибка авторизации через Google';
            setErrorMsg(msg);
            onNotify(msg);
          } finally {
            setBusy(false);
          }
        },
      });

      win.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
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
  }, [googleClientId, tab, onAuthenticated, onNotify]);

  // Telegram Login Widget
  useEffect(() => {
    if (!telegramBotUsername || tab !== 'telegram' || !telegramContainerRef.current) return;
    const win = window as any;
    win.onTelegramAuth = async (user: any) => {
      if (!user?.id) return;
      setBusy(true);
      setErrorMsg(null);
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
        const msg = err instanceof ApiError ? err.message : 'Ошибка Telegram авторизации';
        setErrorMsg(msg);
        onNotify(msg);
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
  }, [telegramBotUsername, tab, onAuthenticated, onNotify]);

  // Handle Request Email OTP
  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Введите корректный email адрес');
      return;
    }
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      const mockCode = '739102';
      (window as any).__mockEmailCode = mockCode;
      setEmailStep(2);
      setResendCooldown(60);
      onNotify(`Код для входа: ${mockCode}`);
      setBusy(false);
      return;
    }

    try {
      await api.requestEmailCode(email.trim());
      setEmailStep(2);
      setResendCooldown(60);
      onNotify(`Код для входа сформирован для ${email.trim()}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Ошибка при запросе кода';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const verifyCodeValue = async (rawCode: string) => {
    const cleanCode = rawCode.trim();
    if (!cleanCode) {
      setErrorMsg('Введите 6-значный код подтверждения');
      return;
    }
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      const expected = (window as any).__mockEmailCode || '739102';
      if (cleanCode !== expected && cleanCode !== '123456') {
        setErrorMsg(`Неверный код. Введите ${expected} или 123456`);
        setBusy(false);
        return;
      }
      const isAdmin = email.trim().toLowerCase() === 'rosenberg1893@gmail.com';
      onAuthenticated({
        token: 'preview-email-token',
        userId: isAdmin ? -1 : -205,
        name: `${email.trim().split('@')[0]} (Email)`,
        admin: isAdmin,
        platforms: ['TELEGRAM'],
      });
      onNotify(isAdmin ? 'Вход выполнен: Администратор' : 'Вход выполнен: Ученик');
      setBusy(false);
      return;
    }

    try {
      const session = await api.verifyEmailCode(email.trim(), cleanCode);
      onAuthenticated(session);
      onNotify(
        session.admin
          ? `Вход выполнен (${email.trim()}): Права Администратора`
          : `Вход выполнен (${email.trim()}): Профиль Ученика`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Неверный код или срок его действия истёк';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  // Handle Verify Email OTP
  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyCodeValue(emailCode);
  };

  // Handle Resend Email OTP
  const handleResendCode = async () => {
    if (resendCooldown > 0 || !email.trim()) return;
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      const mockCode = '739102';
      (window as any).__mockEmailCode = mockCode;
      setResendCooldown(60);
      onNotify(`Код для входа: ${mockCode}`);
      setBusy(false);
      return;
    }

    try {
      await api.requestEmailCode(email.trim());
      setResendCooldown(60);
      onNotify('Новый код отправлен');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Ошибка при повторной отправке';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  // Handle Testing Login
  const handleTestLogin = async (role: 'ADMIN' | 'STUDENT') => {
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      if (testingPasswordRequired && testPassword.trim() && testPassword.trim() !== 'admin') {
        setErrorMsg('Неверный пароль тестового режима');
        setBusy(false);
        return;
      }
      const isAdmin = role === 'ADMIN';
      onAuthenticated({
        token: 'preview-test-token',
        userId: isAdmin ? -1 : -100,
        name: isAdmin ? 'Администратор (Test Mode)' : 'Тестовый ученик (dev)',
        admin: isAdmin,
        platforms: ['TELEGRAM'],
      });
      onNotify(isAdmin ? 'Вход в режиме тестирования: Администратор' : 'Вход в режиме тестирования: Ученик');
      setBusy(false);
      return;
    }

    try {
      const session = await api.testLogin(role, testPassword.trim() || undefined);
      onAuthenticated(session);
      onNotify(`Тестовый вход: ${session.admin ? 'Администратор' : 'Ученик'}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Ошибка тестового входа';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  // Direct Google Login
  const handleDirectGoogleLogin = async (emailToUse: string, nameToUse?: string) => {
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      const isAdmin = emailToUse.trim().toLowerCase() === 'rosenberg1893@gmail.com';
      onAuthenticated({
        token: 'preview-google-token',
        userId: isAdmin ? -1 : -300,
        name: `${emailToUse.split('@')[0]} (Google)`,
        admin: isAdmin,
        platforms: ['TELEGRAM'],
      });
      onNotify(isAdmin ? 'Вход через Google: права Администратора' : 'Вход через Google: профиль Ученика');
      setBusy(false);
      return;
    }

    try {
      const session = await api.loginGoogle(undefined, emailToUse.trim(), nameToUse?.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? `Вход через Google (${emailToUse}): Права Администратора`
          : `Вход через Google (${emailToUse}): Профиль Ученика`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Ошибка входа через Google';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  // Bot Code Login
  const handleBotCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botCode.trim()) return;
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      onAuthenticated({
        token: 'preview-bot-token',
        userId: -400,
        name: 'Ученик (TG #400)',
        admin: false,
        platforms: ['TELEGRAM'],
      });
      onNotify('Вход по коду бота выполнен');
      setBusy(false);
      return;
    }

    try {
      const session = await api.loginWithCode(botCode.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? 'Вход выполнен: учётная запись Администратора Telegram'
          : 'Вход выполнен: учётная запись Ученика Telegram'
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Не удалось войти по коду бота';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  // Quick Guest Login
  const handleStudentQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);

    if (!backendOnline) {
      onAuthenticated({
        token: 'preview-guest-token',
        userId: -500,
        name: studentName.trim() || 'Веб-ученик',
        admin: false,
        platforms: [],
      });
      onNotify('Учебная сессия создана');
      setBusy(false);
      return;
    }

    try {
      const session = await api.loginStudent(studentName.trim() || 'Веб-ученик');
      onAuthenticated(session);
      onNotify('Учебная сессия создана');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Ошибка входа';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const showDevBox = testingMode || !backendOnline;

  return (
    <div className="max-w-md mx-auto mt-6">
      <div className="lbt-card space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#2a3040]"
            style={{ background: 'var(--card3)' }}
          >
            <NeonIcon name="bot" color="cyan" size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#e8ecf3] tracking-tight">Вход в систему</h2>
            <p className="text-xs text-[#8b94a8]">
              Одноразовый код email, Google, Telegram или быстрый гость
            </p>
          </div>
        </div>

        {/* Maintenance mode banner */}
        {maintenanceMode && (
          <div className="p-3 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-xs text-[#fbbf24] flex items-center gap-2">
            <NeonIcon name="wrench" color="amber" size={15} />
            <span>Включён режим обслуживания — доступ разрешён только администраторам.</span>
          </div>
        )}

        {/* Inline error banner */}
        {errorMsg && (
          <div className="p-3 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 text-xs text-[#fca5a5] flex items-start gap-2">
            <NeonIcon name="alert" color="red" size={15} />
            <div className="flex-1 leading-relaxed">{errorMsg}</div>
            <button
              type="button"
              className="text-[#9ca3af] hover:text-[#e8ecf3]"
              onClick={() => setErrorMsg(null)}
              aria-label="Закрыть ошибку"
            >
              ✕
            </button>
          </div>
        )}

        {/* Backend offline note */}
        {!backendOnline && (
          <div className="p-2.5 rounded-lg border border-[#4fc3f7]/30 bg-[#4fc3f7]/8 text-xs text-[#bae6fd] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <NeonIcon name="server" color="cyan" size={14} />
              <span>Демо-режим (Spring Boot 8080 оффлайн)</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap shrink-0">
              <button
                type="button"
                className="text-[#4fc3f7] hover:underline"
                onClick={() => onEnterPreview(false)}
              >
                Демо ученика
              </button>
              <span className="text-[#5f6879]">·</span>
              <button
                type="button"
                className="text-[#fbbf24] hover:underline"
                onClick={() => onEnterPreview(true)}
              >
                Демо админа
              </button>
            </div>
          </div>
        )}

        {/* Testing mode block (dev mode) */}
        {showDevBox && (
          <div className="p-3.5 rounded-xl border border-dashed border-[#f59e0b]/60 bg-[#f59e0b]/8 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#fbbf24] flex items-center gap-1.5">
                <NeonIcon name="zap" color="amber" size={14} />
                Тестовый вход (dev-режим)
              </span>
              <span className="text-[10px] text-[#8b94a8] whitespace-nowrap shrink-0">1 клик без пароля</span>
            </div>

            {testingPasswordRequired && (
              <div>
                <input
                  type="password"
                  className="lbt-input text-xs"
                  placeholder="Пароль тестового режима (если настроен)..."
                  value={testPassword}
                  onChange={(e) => setTestPassword(e.target.value)}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                className="lbt-btn primary text-xs w-full"
                disabled={busy}
                onClick={() => handleTestLogin('ADMIN')}
              >
                <NeonIcon name="crown" color="amber" size={14} />
                Войти как Админ
              </button>
              <button
                type="button"
                className="lbt-btn text-xs w-full"
                disabled={busy}
                onClick={() => handleTestLogin('STUDENT')}
              >
                <NeonIcon name="user" color="cyan" size={14} />
                Войти как Ученик
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grid grid-cols-5 gap-1 pt-1" role="tablist" aria-label="Способы входа">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'email'}
            className={`lbt-btn flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs px-1 py-1.5 min-h-[42px] sm:min-h-[38px] leading-tight ${tab === 'email' ? 'sel' : ''}`}
            onClick={() => {
              setTab('email');
              setErrorMsg(null);
            }}
            title="Вход по Email коду"
          >
            <NeonIcon name="mail" color="cyan" size={14} />
            <span>Email</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'google'}
            className={`lbt-btn flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs px-1 py-1.5 min-h-[42px] sm:min-h-[38px] leading-tight ${tab === 'google' ? 'sel' : ''}`}
            onClick={() => {
              setTab('google');
              setErrorMsg(null);
            }}
            title="Google OAuth"
          >
            <NeonIcon name="globe" color="purple" size={14} />
            <span>Google</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'telegram'}
            className={`lbt-btn flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs px-1 py-1.5 min-h-[42px] sm:min-h-[38px] leading-tight ${tab === 'telegram' ? 'sel' : ''}`}
            onClick={() => {
              setTab('telegram');
              setErrorMsg(null);
            }}
            title="Telegram Widget"
          >
            <NeonIcon name="bot" color="cyan" size={14} />
            <span className="sm:hidden">TG</span>
            <span className="hidden sm:inline">Telegram</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'botcode'}
            className={`lbt-btn flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs px-1 py-1.5 min-h-[42px] sm:min-h-[38px] leading-tight ${tab === 'botcode' ? 'sel' : ''}`}
            onClick={() => {
              setTab('botcode');
              setErrorMsg(null);
            }}
            title="Код /web из бота"
          >
            <NeonIcon name="key" color="amber" size={14} />
            <span className="sm:hidden">Код</span>
            <span className="hidden sm:inline">Код бота</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'guest'}
            className={`lbt-btn flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs px-1 py-1.5 min-h-[42px] sm:min-h-[38px] leading-tight ${tab === 'guest' ? 'sel' : ''}`}
            onClick={() => {
              setTab('guest');
              setErrorMsg(null);
            }}
            title="Гостевой доступ"
          >
            <NeonIcon name="user" color="green" size={14} />
            <span>Гость</span>
          </button>
        </div>

        {/* TAB 1: EMAIL OTP (SynMath-inspired 2-step passwordless flow) */}
        {tab === 'email' && (
          <div className="space-y-3.5 pt-1">
            {emailStep === 1 ? (
              <form onSubmit={handleRequestCode} className="space-y-3">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Введите ваш email. Мы отправим 6-значный одноразовый проверочный код. Пароль запоминать не нужно.
                </p>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#8b94a8] mb-1.5">
                    Адрес электронной почты
                  </label>
                  <input
                    type="email"
                    required
                    className="lbt-input"
                    placeholder="например, user@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus
                  />
                </div>

                <button
                  type="submit"
                  className="lbt-btn primary w-full text-xs py-2.5 flex items-center justify-center gap-2"
                  disabled={busy || !email.trim()}
                >
                  <NeonIcon name="send" color="cyan" size={14} />
                  {busy ? 'Отправка...' : 'Отправить код для входа'}
                </button>

                <div className="p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed">
                  👑 <b>Автоматическое определение прав:</b> если указан email создателя{' '}
                  (<code className="text-[#4fc3f7]">rosenberg1893@gmail.com</code>), система автоматически авторизует вас как Администратора.
                </div>
              </form>
            ) : (
              <form onSubmit={handleVerifyCode} className="space-y-3.5">
                <div className="p-2.5 rounded-lg bg-[#0d0f14] border border-[#2a3040] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <NeonIcon name="mail" color="cyan" size={14} />
                    <span className="text-[#8b94a8]">Код отправлен на:</span>
                    <strong className="text-[#e8ecf3] font-mono truncate">{email}</strong>
                  </div>
                  <button
                    type="button"
                    className="text-[11px] text-[#4fc3f7] hover:underline whitespace-nowrap ml-2"
                    onClick={() => {
                      setEmailStep(1);
                      setEmailCode('');
                      setErrorMsg(null);
                    }}
                  >
                    Изменить
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#8b94a8] mb-1.5 text-center">
                    6-значный код подтверждения
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[0-9]*"
                    required
                    autoFocus
                    placeholder="••••••"
                    className="lbt-input font-mono text-center text-2xl tracking-[0.4em] font-bold text-[#4fc3f7] bg-[#0d0f14] py-2"
                    value={emailCode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setEmailCode(digits);
                      if (digits.length === 6 && !busy) {
                        void verifyCodeValue(digits);
                      }
                    }}
                  />
                </div>

                <button
                  type="submit"
                  className="lbt-btn primary w-full text-xs py-2.5 flex items-center justify-center gap-2"
                  disabled={busy || emailCode.length < 6}
                >
                  <NeonIcon name="check" color="green" size={15} />
                  {busy ? 'Проверка...' : 'Войти в систему'}
                </button>

                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    className="text-[#8b94a8] hover:text-[#e8ecf3] text-[11px]"
                    onClick={() => {
                      setEmailStep(1);
                      setEmailCode('');
                    }}
                  >
                    ← Назад к вводу email
                  </button>

                  <button
                    type="button"
                    disabled={resendCooldown > 0 || busy}
                    className="text-[11px] text-[#4fc3f7] hover:underline disabled:opacity-50 disabled:no-underline"
                    onClick={handleResendCode}
                  >
                    {resendCooldown > 0
                      ? `Повтор через ${resendCooldown} сек`
                      : 'Отправить код повторно'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB 2: GOOGLE */}
        {tab === 'google' && (
          <div className="space-y-3 pt-1">
            {googleClientId ? (
              <div className="space-y-3 text-center">
                <p className="text-xs text-[#8b94a8]">
                  Выберите Google-аккаунт во всплывающем окне:
                </p>
                <div ref={googleBtnRef} className="flex justify-center my-2" />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#8b94a8] leading-relaxed">
                  Вход в 1 клик через Google. Если email совпадает с{' '}
                  <code className="text-[#4fc3f7]">rosenberg1893@gmail.com</code>, вы автоматически получаете права администратора:
                </p>

                <button
                  type="button"
                  className="lbt-btn primary w-full text-xs py-2.5 flex items-center justify-center gap-2"
                  disabled={busy}
                  onClick={() => handleDirectGoogleLogin(googleEmail, 'Admin')}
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
              </div>
            )}
          </div>
        )}

        {/* TAB 3: TELEGRAM */}
        {tab === 'telegram' && (
          <div className="space-y-3 pt-1">
            {telegramBotUsername ? (
              <div className="space-y-3 text-center">
                <p className="text-xs text-[#8b94a8]">
                  Официальный вход через Telegram аккаунт с криптографической проверкой подписи:
                </p>
                <div ref={telegramContainerRef} className="flex justify-center my-2" />
                <div className="text-center">
                  <a
                    href={`https://t.me/${telegramBotUsername}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#4fc3f7] hover:underline inline-flex items-center gap-1"
                  >
                    <NeonIcon name="bot" color="cyan" size={12} />
                    Открыть бота @{telegramBotUsername} в Telegram
                  </a>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#0d0f14] border border-[#2a3040] text-xs text-[#8b94a8] space-y-2">
                <p>
                  Виджет Telegram не настроен на сервере (<code className="text-[#e8ecf3]">TELEGRAM_BOT_USERNAME</code> не задан).
                </p>
                <p>Вы можете воспользоваться вкладкой «Код бота» или войти по Email.</p>
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-[#0d0f14] border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed">
              💡 При совпадении Telegram ID с <code className="text-[#e8ecf3]">ADMIN_TELEGRAM_ID</code> сервер{' '}
              <b>автоматически даёт права администратора</b>.
            </div>
          </div>
        )}

        {/* TAB 4: BOT CODE (/web) */}
        {tab === 'botcode' && (
          <form onSubmit={handleBotCode} className="space-y-3 pt-1">
            <p className="text-xs text-[#8b94a8] leading-relaxed">
              Откройте Telegram-бота и отправьте команду <code className="text-[#4fc3f7]">/web</code> для получения
              одноразового 6-значного кода привязки:
            </p>
            <input
              className="lbt-input font-mono uppercase tracking-widest text-center text-sm"
              placeholder="Например: X7K2M9"
              maxLength={10}
              value={botCode}
              onChange={(e) => setBotCode(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className="lbt-btn primary w-full text-xs"
              disabled={busy || !botCode.trim()}
            >
              {busy ? 'Проверка...' : 'Подтвердить код из бота'}
            </button>
          </form>
        )}

        {/* TAB 5: GUEST / QUICK START */}
        {tab === 'guest' && (
          <form onSubmit={handleStudentQuick} className="space-y-3 pt-1">
            <p className="text-xs text-[#8b94a8] leading-relaxed">
              Быстрый запуск обучения в браузере без регистрации. Вы сможете привязать Telegram или Email позже в «Настройках».
            </p>
            <input
              className="lbt-input"
              placeholder="Имя ученика"
              maxLength={48}
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              autoFocus
            />
            <button type="submit" className="lbt-btn primary w-full text-xs" disabled={busy}>
              <NeonIcon name="book" color="cyan" size={14} />
              {busy ? 'Создание сессии...' : 'Начать обучение'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
