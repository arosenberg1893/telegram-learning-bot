import React, { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import type { AuthSession } from '../types';
import { NeonIcon } from './NeonIcon';

interface AuthGateProps {
  bootstrapRequired?: boolean;
  backendOnline: boolean;
  testingMode: boolean;
  testingPasswordRequired?: boolean;
  telegramBotUsername?: string | null;
  maintenanceMode: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onEnterPreview: (asAdmin: boolean) => void;
  onNotify: (msg: string) => void;
}

type AuthTab = 'telegram' | 'vk';

export function AuthGate({
  backendOnline,
  testingMode,
  testingPasswordRequired,
  telegramBotUsername,
  maintenanceMode,
  onAuthenticated,
  onEnterPreview,
  onNotify,
}: AuthGateProps) {
  const [tab, setTab] = useState<AuthTab>('telegram');
  const [testPassword, setTestPassword] = useState('');
  const [botCode, setBotCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const telegramContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!telegramBotUsername || tab !== 'telegram' || !telegramContainerRef.current) return;
    const win = window as unknown as {
      onTelegramAuth?: (user: {
        id?: number;
        first_name?: string;
        username?: string;
        auth_date?: number | string;
        hash?: string;
      }) => void;
    };
    win.onTelegramAuth = async (user) => {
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

  const handleBotCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botCode.trim()) return;
    setBusy(true);
    setErrorMsg(null);

    const isVkTab = tab === 'vk';
    if (!backendOnline) {
      onAuthenticated({
        token: 'preview-bot-token',
        userId: -400,
        name: isVkTab ? 'Ученик (VK #400)' : 'Ученик (TG #400)',
        admin: false,
        platforms: [isVkTab ? 'VK' : 'TELEGRAM'],
      });
      onNotify(isVkTab ? 'Вход через бота ВКонтакте выполнен' : 'Вход через Telegram-бота выполнен');
      setBusy(false);
      return;
    }

    try {
      const session = await api.loginWithCode(botCode.trim());
      onAuthenticated(session);
      onNotify(
        session.admin
          ? 'Вход выполнен: учётная запись Администратора'
          : 'Вход выполнен: учётная запись Ученика'
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Не удалось войти по коду из бота';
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
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#2a3040]"
            style={{ background: 'var(--card3)' }}
          >
            <NeonIcon name="bot" color="cyan" size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#e8ecf3] tracking-tight">Вход в систему</h2>
            <p className="text-xs text-[#8b94a8]">Через официального бота Telegram или ВКонтакте</p>
          </div>
        </div>

        {maintenanceMode && (
          <div className="p-3 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-xs text-[#fbbf24] flex items-center gap-2">
            <NeonIcon name="wrench" color="amber" size={15} />
            <span>Включён режим обслуживания — доступ разрешён только администраторам.</span>
          </div>
        )}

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

        {/* Два способа входа: Telegram или ВКонтакте */}
        <div className="grid grid-cols-2 gap-2 pt-1" role="tablist" aria-label="Способы входа">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'telegram'}
            className={`lbt-btn text-xs px-3 py-2 min-h-[40px] ${tab === 'telegram' ? 'sel' : ''}`}
            onClick={() => {
              setTab('telegram');
              setErrorMsg(null);
            }}
          >
            <NeonIcon name="bot" color="cyan" size={15} />
            <span>Telegram</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vk'}
            className={`lbt-btn text-xs px-3 py-2 min-h-[40px] ${tab === 'vk' ? 'sel' : ''}`}
            onClick={() => {
              setTab('vk');
              setErrorMsg(null);
            }}
          >
            <NeonIcon name="globe" color="purple" size={15} />
            <span>ВКонтакте</span>
          </button>
        </div>

        {tab === 'telegram' && (
          <div className="space-y-3.5 pt-1">
            {telegramBotUsername && (
              <div className="space-y-2.5 text-center p-3 rounded-lg bg-[#0d0f14] border border-[#2a3040]">
                <p className="text-xs text-[#8b94a8]">
                  Быстрый вход через виджет Telegram с проверкой подписи:
                </p>
                <div ref={telegramContainerRef} className="flex justify-center my-1.5" />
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
            )}

            <form onSubmit={handleBotCode} className="space-y-3 p-3 rounded-lg bg-[#0d0f14] border border-[#2a3040]">
              <p className="text-xs text-[#8b94a8] leading-relaxed">
                Откройте нашего Telegram-бота и отправьте <code className="text-[#4fc3f7]">/web</code> (или нажмите{' '}
                <strong className="text-[#e8ecf3]">«Получить код для входа»</strong>), затем введите 6-значный код:
              </p>
              <input
                className="lbt-input font-mono uppercase tracking-widest text-center text-sm"
                placeholder="Код из Telegram (например: X7K2M9)"
                maxLength={10}
                value={botCode}
                onChange={(e) => setBotCode(e.target.value)}
              />
              <button
                type="submit"
                className="lbt-btn primary w-full text-xs"
                disabled={busy || !botCode.trim()}
              >
                <NeonIcon name="key" color="cyan" size={14} />
                {busy ? 'Проверка...' : 'Войти через Telegram'}
              </button>
            </form>

            <div className="p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed">
              При совпадении Telegram ID с <code className="text-[#e8ecf3]">ADMIN_TELEGRAM_ID</code> сервер{' '}
              <strong className="text-[#e8ecf3]">автоматически выдаёт права администратора</strong>.
            </div>
          </div>
        )}

        {tab === 'vk' && (
          <div className="space-y-3.5 pt-1">
            <form onSubmit={handleBotCode} className="space-y-3 p-3 rounded-lg bg-[#0d0f14] border border-[#2a3040]">
              <p className="text-xs text-[#8b94a8] leading-relaxed">
                Откройте диалог с нашим ботом ВКонтакте, отправьте <code className="text-[#a78bfa]">/web</code> (или
                нажмите <strong className="text-[#e8ecf3]">«Получить код для входа»</strong>) и введите 6-значный код:
              </p>
              <input
                className="lbt-input font-mono uppercase tracking-widest text-center text-sm"
                placeholder="Код из ВКонтакте (например: X7K2M9)"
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
                <NeonIcon name="key" color="purple" size={14} />
                {busy ? 'Проверка...' : 'Войти через ВКонтакте'}
              </button>
            </form>

            <div className="p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040] text-[11px] text-[#8b94a8] leading-relaxed space-y-1">
              <div>
                Аккаунты Telegram и ВКонтакте можно связать командой <code className="text-[#4fc3f7]">/link</code> —
                прогресс и права доступа будут общими.
              </div>
              <div>
                При совпадении VK ID с <code className="text-[#e8ecf3]">ADMIN_VK_ID</code> сервер{' '}
                <strong className="text-[#e8ecf3]">автоматически выдаёт права администратора</strong>.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
