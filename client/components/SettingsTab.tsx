import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_SETTINGS } from '../previewData';
import type { AuthSession, LinkStatus, UserSettingsData } from '../types';
import { loadUserStreak, setUserDailyGoal } from '../utils/uiHelpers';
import { NeonIcon } from './NeonIcon';

interface SettingsTabProps {
  previewMode: boolean;
  session: AuthSession;
  onSessionUpdate: (s: AuthSession) => void;
  onSettingsChanged?: (s: UserSettingsData) => void;
  onProgressChanged?: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsTab({
  previewMode,
  session,
  onSessionUpdate,
  onSettingsChanged,
  onProgressChanged,
  onNotify,
}: SettingsTabProps) {
  const [settings, setSettings] = useState<UserSettingsData>(PREVIEW_SETTINGS);
  const [linkStatus, setLinkStatus] = useState<LinkStatus>({ platforms: session.platforms, linkedBoth: false });
  const [generatedCode, setGeneratedCode] = useState<{ code: string; expiresMinutes: number } | null>(null);
  const [claimCode, setClaimCode] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dailyGoal, setDailyGoal] = useState<number>(() => loadUserStreak(session.userId).dailyGoal);

  useEffect(() => {
    if (previewMode) return;
    api.getSettings().then((loaded) => {
      setSettings(loaded);
      onSettingsChanged?.(loaded);
    }).catch(() => {});
    api.getLinkStatus().then(setLinkStatus).catch(() => {});
  }, [previewMode]);

  const saveSettings = async (next: UserSettingsData) => {
    setSettings(next);
    if (previewMode) {
      onSettingsChanged?.(next);
      onNotify('Настройки обновлены в предпросмотре');
      return;
    }
    setSaving(true);
    try {
      const saved = await api.updateSettings(next);
      setSettings(saved);
      onSettingsChanged?.(saved);
      onNotify('Настройки сохранены');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка сохранения настроек');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async () => {
    if (previewMode) {
      setGeneratedCode({ code: 'DEMO99', expiresMinutes: 15 });
      return;
    }
    try {
      const res = await api.generateLinkCode();
      setGeneratedCode(res);
      onNotify(`Код ${res.code} сгенерирован`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка генерации кода');
    }
  };

  const handleClaimBotCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimCode.trim()) return;
    if (previewMode) {
      onNotify('Привязка к боту доступна при работе с Spring Boot сервером');
      return;
    }
    try {
      const updated = await api.claimBotCode(claimCode.trim());
      onSessionUpdate(updated);
      setClaimCode('');
      setLinkStatus({
        platforms: updated.platforms,
        linkedBoth: updated.platforms.includes('TELEGRAM') && updated.platforms.includes('VK'),
      });
      onNotify('Аккаунты объединены и прогресс синхронизирован');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось привязать аккаунт');
    }
  };

  const handleReset = async () => {
    if (previewMode) {
      setConfirmReset(false);
      onNotify('Сброс прогресса выполнен в предпросмотре');
      return;
    }
    try {
      await api.resetProgress();
      try {
        localStorage.removeItem(`lbt_resume_pos_${session.userId}`);
      } catch {
        // ignore
      }
      setConfirmReset(false);
      onProgressChanged?.();
      onNotify('Весь учебный прогресс сброшен');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка сброса прогресса');
    }
  };

  return (
    <div className="space-y-4">
      <div className="lbt-card space-y-4">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="settings" color="cyan" size={15} />
          Настройки обучения
        </span>

        <label className="metric-row cursor-pointer">
          <NeonIcon name="zap" color="cyan" size={16} />
          <div className="flex-1">
            <div className="text-sm font-medium text-[#e8ecf3]">
              Сразу переходить к следующему вопросу при правильном ответе
            </div>
            <div className="text-xs text-[#8b94a8]">
              Если выключено — пояснение показывается всегда (даже при верном ответе), переход вручную. При ошибке пояснение показывается всегда.
            </div>
          </div>
          <input
            type="checkbox"
            className="lbt-chk"
            checked={settings.autoNextOnCorrect}
            onChange={(e) =>
              saveSettings({
                ...settings,
                autoNextOnCorrect: e.target.checked,
                showExplanations: !e.target.checked,
              })
            }
          />
        </label>

        <label className="metric-row cursor-pointer">
          <NeonIcon name="layers" color="purple" size={16} />
          <div className="flex-1">
            <div className="text-sm font-medium text-[#e8ecf3]">
              Сразу переходить к следующему блоку после последнего вопроса
            </div>
            <div className="text-xs text-[#8b94a8]">
              После завершения последнего вопроса текущего блока автоматически открывать следующий блок темы (иначе остаётся экран итогов блока).
            </div>
          </div>
          <input
            type="checkbox"
            className="lbt-chk"
            checked={settings.autoNextBlock}
            onChange={(e) => saveSettings({ ...settings, autoNextBlock: e.target.checked })}
          />
        </label>

        <label className="metric-row cursor-pointer">
          <NeonIcon name="chevron-right" color="cyan" size={16} />
          <div className="flex-1">
            <div className="text-sm font-medium text-[#e8ecf3]">
              Прокручивать страницу вверх при переходе к следующему блоку
            </div>
            <div className="text-xs text-[#8b94a8]">
              Если выключено (по умолчанию) — при смене блока страница остаётся на текущей позиции.
            </div>
          </div>
          <input
            type="checkbox"
            className="lbt-chk"
            checked={settings.scrollToTopOnBlock}
            onChange={(e) => saveSettings({ ...settings, scrollToTopOnBlock: e.target.checked })}
          />
        </label>

        <label className="metric-row cursor-pointer">
          <NeonIcon name="download" color="green" size={16} />
          <div className="flex-1">
            <div className="text-sm font-medium text-[#e8ecf3]">Включать вопросы в PDF-конспекты</div>
            <div className="text-xs text-[#8b94a8]">Добавлять вопросы, все варианты ответов и пояснения при экспорте</div>
          </div>
          <input
            type="checkbox"
            className="lbt-chk"
            checked={settings.includeQuestionsInPdf}
            onChange={(e) => saveSettings({ ...settings, includeQuestionsInPdf: e.target.checked })}
          />
        </label>

        <div className="svc-card space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#e8ecf3] font-medium flex items-center gap-1.5">
              <NeonIcon name="flame" color="amber" size={14} />
              Ежедневная цель (ответов в день)
            </span>
            <span className="font-mono text-[#fbbf24] font-bold tabular-nums">{dailyGoal}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[5, 10, 15, 20, 30].map((preset) => (
              <button
                key={preset}
                type="button"
                className={`lbt-btn text-xs min-h-[32px] py-1 px-3 tabular-nums ${
                  dailyGoal === preset ? 'sel' : ''
                }`}
                onClick={() => {
                  const updated = setUserDailyGoal(session.userId, preset);
                  setDailyGoal(updated.dailyGoal);
                  onProgressChanged?.();
                  onNotify(`Цель дня обновлена: ${updated.dailyGoal} ответов`);
                }}
              >
                {preset} отв.
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#8b94a8]">
            Рекомендуемый ритм потока: 10–15 осмысленных ответов каждый день для сохранения серии.
          </p>
        </div>

        {saving && <div className="text-xs text-[#8b94a8]">Сохранение...</div>}
      </div>

      <div className="lbt-card space-y-3">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="link" color="cyan" size={15} />
          Синхронизация Telegram ⇄ ВКонтакте
        </span>
        <p className="text-xs text-[#8b94a8]">
          Текущие платформы:{' '}
          <span className="text-[#e8ecf3] font-medium">
            {linkStatus.platforms.length > 0 ? linkStatus.platforms.join(', ') : 'Только веб-сессия'}
          </span>
        </p>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={handleGenerateCode}>
            <NeonIcon name="key" color="amber" size={14} />
            Создать код для другого бота
          </button>
        </div>

        {generatedCode && (
          <div className="p-3 rounded-xl bg-[#0d0f14] border border-[#4fc3f7]/40 text-xs space-y-1">
            <div>
              Ваш код: <code className="text-[#4fc3f7] font-bold text-sm">{generatedCode.code}</code> (действует{' '}
              {generatedCode.expiresMinutes} мин)
            </div>
            <div className="text-[#8b94a8]">
              Введите в Telegram или ВК боте: <code>/link {generatedCode.code}</code>
            </div>
          </div>
        )}

        <form onSubmit={handleClaimBotCode} className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            className="lbt-input font-mono uppercase sm:flex-1 min-w-0"
            placeholder="Код из Telegram/ВК (/link)"
            value={claimCode}
            onChange={(e) => setClaimCode(e.target.value)}
          />
          <button type="submit" className="lbt-btn primary text-xs w-full sm:w-auto shrink-0" disabled={!claimCode.trim()}>
            Привязать
          </button>
        </form>
      </div>

      <div className="lbt-card space-y-3 border-[#ef4444]/30">
        <span className="lbt-card-title mb-0 text-[#fca5a5]">
          <NeonIcon name="trash" color="red" size={15} />
          Сброс прогресса
        </span>
        <p className="text-xs text-[#8b94a8]">
          Удаляет все ответы, ошибки, статистику времени и результаты тестов текущего пользователя.
        </p>
        {!confirmReset ? (
          <button type="button" className="lbt-btn warn text-xs" onClick={() => setConfirmReset(true)}>
            <NeonIcon name="trash" color="red" size={14} />
            Сбросить мой прогресс
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="lbt-btn warn text-xs flex-1 sm:flex-none" onClick={handleReset}>
              Подтвердить удаление
            </button>
            <button type="button" className="lbt-btn text-xs flex-1 sm:flex-none" onClick={() => setConfirmReset(false)}>
              Отмена
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
