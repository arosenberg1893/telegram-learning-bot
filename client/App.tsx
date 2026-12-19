import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, getAuthToken, setAuthToken } from './api';
import { AdminTab } from './components/AdminTab';
import { AuthGate } from './components/AuthGate';
import { CoursesTab } from './components/CoursesTab';
import { MistakesTab } from './components/MistakesTab';
import { NeonDot, NeonIcon } from './components/NeonIcon';
import { RunnerTab } from './components/RunnerTab';
import { SettingsTab } from './components/SettingsTab';
import { Sidebar } from './components/Sidebar';
import { StatsTab } from './components/StatsTab';
import {
  PREVIEW_ADMIN_NOTIFICATIONS,
  PREVIEW_ADMIN_OVERVIEW,
  PREVIEW_RESUME,
  PREVIEW_SETTINGS,
  PREVIEW_STATS,
} from './previewData';
import type { AdminOverview, AuthSession, ResumeStudyInfo, StatsData, UserSettingsData } from './types';
import {
  loadPreviewNotifications,
  loadStoredFocusMode,
  loadUserStreak,
  resolveToastPresentation,
  saveStoredFocusMode,
  type ToastPresentation,
  type ToastTone,
} from './utils/uiHelpers';

type TabId = 'courses' | 'mistakes' | 'stats' | 'settings' | 'admin' | 'runner';

function tabFromHash(hash: string, isAdmin: boolean): TabId | null {
  if (!hash || hash === '#courses' || /^#(course|section|topic)\//.test(hash)) return 'courses';
  if (hash === '#mistakes') return 'mistakes';
  if (hash === '#stats') return 'stats';
  if (hash === '#settings') return 'settings';
  if (hash === '#admin' && isAdmin) return 'admin';
  if (hash === '#runner' && isAdmin) return 'runner';
  return null;
}

export default function App() {
  const [backendOnline, setBackendOnline] = useState(true);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [testingMode, setTestingMode] = useState(false);
  const [testingPasswordRequired, setTestingPasswordRequired] = useState(false);
  const [telegramBotUsername, setTelegramBotUsername] = useState<string | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('courses');
  const lastCoursesHashRef = useRef<string>('#courses');

  const [stats, setStats] = useState<StatsData | null>(null);
  const [resumeInfo, setResumeInfo] = useState<ResumeStudyInfo | null>(null);
  const [resumeTrigger, setResumeTrigger] = useState<{
    topicId: number;
    blockIndex: number;
    questionIndex: number;
    nonce: number;
  } | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminOverview | null>(null);
  const [userSettings, setUserSettings] = useState<UserSettingsData>(PREVIEW_SETTINGS);
  const [toast, setToast] = useState<ToastPresentation | null>(null);
  const [focusMode, setFocusMode] = useState<boolean>(() => loadStoredFocusMode());
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [, setSidebarTick] = useState(0);
  const tabsRef = useRef<HTMLElement | null>(null);
  const [tabsScroll, setTabsScroll] = useState({ left: false, right: false });

  const notify = useCallback((msg: string, tone?: ToastTone) => {
    setToast(resolveToastPresentation(msg, tone));
  }, []);

  const toggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      const next = !prev;
      saveStoredFocusMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 360);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const updateTabsScrollIndicators = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setTabsScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    if (!session) return;
    const el = tabsRef.current;
    if (!el) return;
    const activeBtn = el.querySelector<HTMLButtonElement>('.tab.active');
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    const raf = requestAnimationFrame(updateTabsScrollIndicators);
    window.addEventListener('resize', updateTabsScrollIndicators, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateTabsScrollIndicators);
    };
  }, [activeTab, session, updateTabsScrollIndicators]);

  useEffect(() => {
    let cancelled = false;
    const savedToken = getAuthToken();
    api
      .getAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setBackendOnline(true);
        setBootstrapRequired(status.bootstrapRequired);
        setTestingMode(Boolean(status.testingMode));
        setTestingPasswordRequired(Boolean(status.testingPasswordRequired));
        setTelegramBotUsername(status.telegramBotUsername || null);
        setMaintenanceMode(status.maintenanceMode);

        if (status.authenticated && status.userId !== null && savedToken) {
          const restored: AuthSession = {
            token: savedToken,
            userId: status.userId,
            name: status.name || 'Пользователь',
            admin: status.admin,
            platforms: status.platforms || [],
          };
          setSession(restored);
          const fromHash =
            typeof window !== 'undefined' && window.location.hash
              ? tabFromHash(window.location.hash, restored.admin)
              : null;
          setActiveTab(fromHash ?? (restored.admin ? 'admin' : 'courses'));
        } else if (!status.authenticated && savedToken) {
          setAuthToken(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setBackendOnline(false);
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSidebar = useCallback(async () => {
    if (!session) return;
    setSidebarTick((t) => t + 1);
    if (previewMode) {
      setStats({ ...PREVIEW_STATS });
      setResumeInfo({ ...PREVIEW_RESUME });
      const unread = loadPreviewNotifications(PREVIEW_ADMIN_NOTIFICATIONS).filter((n) => !n.read).length;
      setAdminOverview((prev) =>
        session.admin
          ? {
              ...PREVIEW_ADMIN_OVERVIEW,
              maintenanceMode: prev ? prev.maintenanceMode : PREVIEW_ADMIN_OVERVIEW.maintenanceMode,
              unreadNotificationsCount: unread,
            }
          : null
      );
      return;
    }
    api.getStats().then(setStats).catch(() => {});
    api.getResumeStudy().then(setResumeInfo).catch(() => {});
    api.getSettings().then(setUserSettings).catch(() => {});
    if (session.admin) {
      api
        .adminOverview()
        .then((ov) => {
          setAdminOverview(ov);
          setMaintenanceMode(ov.maintenanceMode);
        })
        .catch(() => {});
    } else {
      setAdminOverview(null);
    }
  }, [session, previewMode]);

  useEffect(() => {
    refreshSidebar();
  }, [refreshSidebar]);

  const handleUpdateAutoSettings = useCallback(
    async (patch: Partial<Pick<UserSettingsData, 'autoNextOnCorrect' | 'autoNextBlock'>>) => {
      const nextAutoQ = patch.autoNextOnCorrect ?? userSettings.autoNextOnCorrect;
      const nextAutoB = patch.autoNextBlock ?? userSettings.autoNextBlock;
      const updated: UserSettingsData = {
        ...userSettings,
        autoNextOnCorrect: nextAutoQ,
        autoNextBlock: nextAutoB,
        showExplanations: !nextAutoQ,
      };
      setUserSettings(updated);
      if (previewMode) {
        notify('Настройки перехода обновлены');
        return;
      }
      try {
        const saved = await api.updateSettings(updated);
        setUserSettings(saved);
        notify('Настройки перехода сохранены');
      } catch {
        notify('Не удалось сохранить настройку');
      }
    },
    [userSettings, previewMode, notify]
  );

  const selectTab = useCallback(
    (tabId: TabId) => {
      if (typeof window !== 'undefined') {
        const currentHash = window.location.hash;
        if (tabId === 'courses' && activeTab === 'courses') {
          lastCoursesHashRef.current = '#courses';
          if (currentHash !== '#courses') {
            window.location.hash = '#courses';
          }
        } else {
          if (activeTab === 'courses' && /^#(courses|course\/|section\/|topic\/)/.test(currentHash)) {
            lastCoursesHashRef.current = currentHash;
          }
          const targetHash = tabId === 'courses' ? lastCoursesHashRef.current || '#courses' : `#${tabId}`;
          if (window.location.hash !== targetHash) {
            window.location.hash = targetHash;
          }
        }
      }
      setActiveTab(tabId);
    },
    [activeTab]
  );

  useEffect(() => {
    if (!session) return;
    const onHashChange = () => {
      const parsed = tabFromHash(window.location.hash, session.admin);
      if (parsed) setActiveTab(parsed);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [session]);

  const handleAuthenticated = (s: AuthSession) => {
    setAuthToken(s.token);
    setPreviewMode(false);
    setSession(s);
    const fromHash = typeof window !== 'undefined' && window.location.hash
      ? tabFromHash(window.location.hash, s.admin)
      : null;
    setActiveTab(fromHash ?? (s.admin ? 'admin' : 'courses'));
  };

  const handleEnterPreview = (asAdmin: boolean) => {
    setAuthToken(null);
    setPreviewMode(true);
    setUserSettings(PREVIEW_SETTINGS);
    setSession({
      token: 'preview',
      userId: asAdmin ? -1 : -2,
      name: asAdmin ? 'Администратор (демо)' : 'Веб-ученик (демо)',
      admin: asAdmin,
      platforms: ['TELEGRAM'],
    });
    const fromHash = typeof window !== 'undefined' && window.location.hash
      ? tabFromHash(window.location.hash, asAdmin)
      : null;
    setActiveTab(fromHash ?? (asAdmin ? 'admin' : 'courses'));
  };

  const handleLogout = () => {
    setAuthToken(null);
    setPreviewMode(false);
    setSession(null);
    setStats(null);
    setResumeInfo(null);
    setResumeTrigger(null);
    setAdminOverview(null);
    setUserSettings(PREVIEW_SETTINGS);
    lastCoursesHashRef.current = '#courses';
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setActiveTab('courses');
  };

  const getEffectiveResumePosition = useCallback(
    (info: ResumeStudyInfo | null) => {
      if (!info || !info.available || !info.topicId) return null;
      let blockIndex = info.blockIndex;
      let questionIndex = info.questionIndex;
      if (session) {
        try {
          const raw = localStorage.getItem(`lbt_resume_pos_${session.userId}`);
          if (raw) {
            const saved = JSON.parse(raw) as {
              topicId?: number;
              blockIndex?: number;
              questionIndex?: number;
              answeredCount?: number;
            };
            if (
              saved.topicId === info.topicId &&
              saved.answeredCount === info.answeredCount &&
              typeof saved.blockIndex === 'number' &&
              typeof saved.questionIndex === 'number' &&
              (saved.blockIndex > blockIndex ||
                (saved.blockIndex === blockIndex && saved.questionIndex > questionIndex))
            ) {
              blockIndex = saved.blockIndex;
              questionIndex = saved.questionIndex;
            }
          }
        } catch {
          // ignore invalid localStorage entry
        }
      }
      return { topicId: info.topicId, blockIndex, questionIndex };
    },
    [session]
  );

  const handleResumeLearning = useCallback(() => {
    const target = getEffectiveResumePosition(resumeInfo);
    if (!target) return;
    setActiveTab('courses');
    setResumeTrigger({ ...target, nonce: Date.now() });
  }, [resumeInfo, getEffectiveResumePosition]);

  const tabs: {
    id: TabId;
    label: string;
    mobileLabel: string;
    icon: React.ComponentProps<typeof NeonIcon>['name'];
    color: React.ComponentProps<typeof NeonIcon>['color'];
  }[] = [
    { id: 'courses', label: 'Курсы', mobileLabel: 'Курсы', icon: 'book', color: 'cyan' },
    { id: 'mistakes', label: 'Мои ошибки', mobileLabel: 'Ошибки', icon: 'alert', color: 'orange' },
    { id: 'stats', label: 'Статистика', mobileLabel: 'Статистика', icon: 'bar-chart', color: 'purple' },
    { id: 'settings', label: 'Настройки', mobileLabel: 'Настройки', icon: 'settings', color: 'cyan' },
    ...(session?.admin
      ? [
          {
            id: 'admin' as const,
            label: 'Админ: Курсы & БД',
            mobileLabel: 'Админка',
            icon: 'crown' as const,
            color: 'amber' as const,
          },
          {
            id: 'runner' as const,
            label: 'Запуск / .env',
            mobileLabel: 'Запуск',
            icon: 'terminal' as const,
            color: 'green' as const,
          },
        ]
      : []),
  ];

  return (
    <div className="app-shell">
      <header className="flex items-center justify-between gap-2 sm:gap-3 mb-3 sm:mb-4 px-0.5 sm:px-1">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border border-[#2a3040] shrink-0"
            style={{ background: 'linear-gradient(180deg, var(--card3) 0%, var(--card2) 100%)' }}
          >
            <NeonIcon name="bot" color="cyan" size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="hero-title m-0 leading-tight truncate">Learn-By-Tests</h1>
            {(!backendOnline || previewMode || session?.admin) && (
              <div className="text-[11px] sm:text-xs text-[#8b94a8] flex items-center gap-1.5 min-w-0">
                <NeonDot color={backendOnline ? 'green' : 'amber'} />
                <span className="truncate">
                  {previewMode
                    ? 'Демо-предпросмотр'
                    : !backendOnline
                      ? 'Spring Boot 8080 оффлайн'
                      : 'Подключено к серверу'}
                </span>
              </div>
            )}
          </div>
        </div>

        {session && (() => {
          const streak = loadUserStreak(session.userId);
          return (
            <div className="flex items-center gap-2 shrink-0">
              <div className="text-xs text-[#8b94a8] hidden sm:flex items-center gap-1.5 mr-1">
                <NeonIcon name={session.admin ? 'crown' : 'user'} color={session.admin ? 'amber' : 'cyan'} size={14} />
                <span className="text-[#e8ecf3] font-semibold">{session.name}</span>
              </div>
              {streak && streak.currentStreak > 0 && (
                <div
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold text-[#fbbf24] bg-[#f59e0b]/15 border border-[#f59e0b]/35 mr-1 cursor-default"
                  title={`Серия обучения: ${streak.currentStreak} дн. подряд! Решено сегодня: ${streak.todayAnswers}/${streak.dailyGoal}`}
                >
                  <NeonIcon name="flame" color="amber" size={13} />
                  <span>{streak.currentStreak} дн.</span>
                </div>
              )}
              <button
                type="button"
                className={`lbt-btn focus-toggle-btn text-xs min-h-[34px] py-1.5 px-2.5 ${focusMode ? 'sel' : ''}`}
                onClick={toggleFocusMode}
                title={focusMode ? 'Показать боковую панель' : 'Скрыть боковую панель (режим фокуса)'}
                aria-pressed={focusMode}
              >
                <NeonIcon name={focusMode ? 'minimize' : 'maximize'} color="cyan" size={14} />
                <span>{focusMode ? 'С панелью' : 'Фокус'}</span>
              </button>
              <button type="button" className="lbt-btn text-xs min-h-[34px] py-1.5 px-3" onClick={handleLogout}>
                <NeonIcon name="lock" color="muted" size={14} />
                Выйти
              </button>
            </div>
          );
        })()}
      </header>

      {checkingAuth ? (
        <div className="lbt-card h-40 animate-pulse" />
      ) : !session ? (
        <AuthGate
          bootstrapRequired={bootstrapRequired}
          backendOnline={backendOnline}
          testingMode={testingMode}
          testingPasswordRequired={testingPasswordRequired}
          maintenanceMode={maintenanceMode}
          telegramBotUsername={telegramBotUsername}
          onAuthenticated={handleAuthenticated}
          onEnterPreview={handleEnterPreview}
          onNotify={notify}
        />
      ) : (
        <>
          <div className="tabs-shell">
            {tabsScroll.left && (
              <div className="tabs-fade-left" aria-hidden="true">
                <NeonIcon name="chevron-left" color="cyan" size={14} />
              </div>
            )}
            <nav
              ref={tabsRef}
              className="tabs"
              aria-label="Навигация по порталу"
              onScroll={updateTabsScrollIndicators}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`tab ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => selectTab(tab.id)}
                  aria-label={tab.label}
                >
                  <NeonIcon name={tab.icon} color={tab.color} size={15} />
                  <span className="sm:hidden">{tab.mobileLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </nav>
            {tabsScroll.right && (
              <div className="tabs-fade-right" aria-hidden="true">
                <NeonIcon name="chevron-right" color="cyan" size={14} />
              </div>
            )}
          </div>

          {((resumeInfo?.available && resumeInfo.topicId) || (stats && stats.mistakeCount > 0)) && (
            <div className="min-[921px]:hidden flex items-center gap-2 mb-3">
              {resumeInfo?.available && resumeInfo.topicId && (
                <button
                  type="button"
                  className="lbt-btn primary text-xs flex-1 min-w-0 px-3"
                  onClick={handleResumeLearning}
                >
                  <NeonIcon name="play" color="cyan" size={14} />
                  <span className="truncate">Продолжить: {resumeInfo.topicTitle}</span>
                </button>
              )}
              {stats && stats.mistakeCount > 0 && (
                <button
                  type="button"
                  className="lbt-btn text-xs shrink-0 px-3"
                  onClick={() => selectTab('mistakes')}
                >
                  <NeonIcon name="alert" color="orange" size={14} />
                  <span className="tabular-nums">Ошибки: {stats.mistakeCount}</span>
                </button>
              )}
            </div>
          )}

          <div className={`layout ${focusMode ? 'focus-mode' : ''}`}>
            <main className="layout-main">
              {activeTab === 'courses' && (
                <CoursesTab
                  previewMode={previewMode}
                  userId={session.userId}
                  userName={session.name}
                  isAdmin={Boolean(session.admin)}
                  autoNextOnCorrect={userSettings.autoNextOnCorrect}
                  autoNextBlock={userSettings.autoNextBlock}
                  scrollToTopOnBlock={userSettings.scrollToTopOnBlock}
                  resumeInfo={resumeInfo}
                  resumeTrigger={resumeTrigger}
                  onResumeLearning={handleResumeLearning}
                  onUpdateAutoSettings={handleUpdateAutoSettings}
                  onNotify={notify}
                  onProgressChanged={refreshSidebar}
                />
              )}
              {activeTab === 'mistakes' && (
                <MistakesTab
                  previewMode={previewMode}
                  userId={session.userId}
                  userName={session.name}
                  autoNextOnCorrect={userSettings.autoNextOnCorrect}
                  onOpenTopic={(topicId, blockIndex = 0) => {
                    setActiveTab('courses');
                    setResumeTrigger({ topicId, blockIndex, questionIndex: 0, nonce: Date.now() });
                  }}
                  onNotify={notify}
                  onProgressChanged={refreshSidebar}
                />
              )}
              {activeTab === 'stats' && (
                <StatsTab
                  previewMode={previewMode}
                  onOpenCourse={(courseId) => {
                    const nextHash = `#course/${courseId}`;
                    lastCoursesHashRef.current = nextHash;
                    if (typeof window !== 'undefined') {
                      window.location.hash = nextHash;
                    }
                    setActiveTab('courses');
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsTab
                  previewMode={previewMode}
                  session={session}
                  onSessionUpdate={(updated) => {
                    setAuthToken(updated.token);
                    setSession(updated);
                    refreshSidebar();
                  }}
                  onSettingsChanged={setUserSettings}
                  onProgressChanged={refreshSidebar}
                  onNotify={notify}
                />
              )}
              {activeTab === 'admin' && session.admin && (
                <AdminTab
                  previewMode={previewMode}
                  onNotify={notify}
                  onDataChanged={refreshSidebar}
                  onMaintenanceChanged={(enabled) => {
                    setMaintenanceMode(enabled);
                    setAdminOverview((prev) => (prev ? { ...prev, maintenanceMode: enabled } : prev));
                  }}
                />
              )}
              {activeTab === 'runner' && <RunnerTab onNotify={notify} />}
            </main>

            {!focusMode && (
              <Sidebar
                session={session}
                previewMode={previewMode}
                stats={stats}
                resumeInfo={resumeInfo}
                adminOverview={adminOverview}
                onNavigate={selectTab}
                onResumeLearning={handleResumeLearning}
              />
            )}
          </div>
        </>
      )}

      {showScrollTop && (
        <button
          type="button"
          className="scroll-top-btn"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          title="Наверх"
          aria-label="Прокрутить вверх"
        >
          <NeonIcon name="chevron-up" color="cyan" size={18} />
        </button>
      )}

      {toast && (
        <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
          <NeonIcon name={toast.icon} color={toast.iconColor} size={16} />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
