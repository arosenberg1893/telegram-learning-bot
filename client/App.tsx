import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, setAuthToken } from './api';
import { AdminTab } from './components/AdminTab';
import { AuthGate } from './components/AuthGate';
import { CoursesTab } from './components/CoursesTab';
import { MistakesTab } from './components/MistakesTab';
import { NeonDot, NeonIcon } from './components/NeonIcon';
import { RunnerTab } from './components/RunnerTab';
import { SettingsTab } from './components/SettingsTab';
import { Sidebar } from './components/Sidebar';
import { StatsTab } from './components/StatsTab';
import { PREVIEW_ADMIN_OVERVIEW, PREVIEW_RESUME, PREVIEW_SETTINGS, PREVIEW_STATS } from './previewData';
import type { AdminOverview, AuthSession, ResumeStudyInfo, StatsData, UserSettingsData } from './types';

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
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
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
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    api
      .getAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setBackendOnline(true);
        setBootstrapRequired(status.bootstrapRequired);
        setTestingMode(Boolean(status.testingMode));
        setTestingPasswordRequired(Boolean(status.testingPasswordRequired));
        setGoogleClientId(status.googleClientId || null);
        setTelegramBotUsername(status.telegramBotUsername || null);
        setMaintenanceMode(status.maintenanceMode);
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
    if (previewMode) {
      setStats(PREVIEW_STATS);
      setResumeInfo(PREVIEW_RESUME);
      setAdminOverview(session.admin ? PREVIEW_ADMIN_OVERVIEW : null);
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
        if (activeTab === 'courses' && /^#(courses|course\/|section\/|topic\/)/.test(currentHash)) {
          lastCoursesHashRef.current = currentHash;
        }
        const targetHash = tabId === 'courses' ? lastCoursesHashRef.current || '#courses' : `#${tabId}`;
        if (window.location.hash !== targetHash) {
          window.location.hash = targetHash;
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

  const tabs: { id: TabId; label: string; icon: React.ComponentProps<typeof NeonIcon>['name']; color: React.ComponentProps<typeof NeonIcon>['color'] }[] = [
    { id: 'courses', label: 'Курсы', icon: 'book', color: 'cyan' },
    { id: 'mistakes', label: 'Мои ошибки', icon: 'alert', color: 'orange' },
    { id: 'stats', label: 'Статистика', icon: 'bar-chart', color: 'purple' },
    { id: 'settings', label: 'Настройки', icon: 'settings', color: 'cyan' },
    ...(session?.admin
      ? [
          { id: 'admin' as const, label: 'Админ: Курсы & БД', icon: 'crown' as const, color: 'amber' as const },
          { id: 'runner' as const, label: 'Запуск / .env', icon: 'terminal' as const, color: 'green' as const },
        ]
      : []),
  ];

  return (
    <div className="app-shell">
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4 px-1">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-[#2a3040]"
            style={{ background: 'linear-gradient(180deg, var(--card3) 0%, var(--card2) 100%)' }}
          >
            <NeonIcon name="bot" color="cyan" size={22} />
          </div>
          <div>
            <h1 className="hero-title m-0 leading-tight">Учебный портал</h1>
            {(!backendOnline || previewMode || session?.admin) && (
              <div className="text-xs text-[#8b94a8] flex items-center gap-2">
                <NeonDot color={backendOnline ? 'green' : 'amber'} />
                <span>
                  {previewMode
                    ? 'Интерактивный предпросмотр (без Spring Boot)'
                    : !backendOnline
                      ? 'Сервер Spring Boot не найден на порту 8080'
                      : 'Подключено к Spring Boot + PostgreSQL'}
                </span>
              </div>
            )}
          </div>
        </div>

        {session && (
          <div className="flex items-center gap-2">
            <div className="text-xs text-[#8b94a8] hidden sm:flex items-center gap-1.5 mr-1">
              <NeonIcon name={session.admin ? 'crown' : 'user'} color={session.admin ? 'amber' : 'cyan'} size={14} />
              <span className="text-[#e8ecf3] font-semibold">{session.name}</span>
            </div>
            <button type="button" className="lbt-btn text-xs min-h-[34px] py-1.5 px-3" onClick={handleLogout}>
              <NeonIcon name="lock" color="muted" size={14} />
              Выйти
            </button>
          </div>
        )}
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
          googleClientId={googleClientId}
          telegramBotUsername={telegramBotUsername}
          onAuthenticated={handleAuthenticated}
          onEnterPreview={handleEnterPreview}
          onNotify={notify}
        />
      ) : (
        <>
          <nav className="tabs" aria-label="Навигация по порталу">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => selectTab(tab.id)}
              >
                <NeonIcon name={tab.icon} color={tab.color} size={15} />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          {((resumeInfo?.available && resumeInfo.topicId) || (stats && stats.mistakeCount > 0)) && (
            <div className="min-[921px]:hidden flex flex-wrap items-center gap-2 mb-3">
              {resumeInfo?.available && resumeInfo.topicId && (
                <button
                  type="button"
                  className="lbt-btn primary text-xs flex-1 min-w-[160px]"
                  onClick={handleResumeLearning}
                >
                  <NeonIcon name="play" color="cyan" size={14} />
                  <span className="truncate">Продолжить: {resumeInfo.topicTitle}</span>
                </button>
              )}
              {stats && stats.mistakeCount > 0 && (
                <button
                  type="button"
                  className="lbt-btn text-xs shrink-0"
                  onClick={() => selectTab('mistakes')}
                >
                  <NeonIcon name="alert" color="orange" size={14} />
                  <span className="tabular-nums">Ошибки: {stats.mistakeCount}</span>
                </button>
              )}
            </div>
          )}

          <div className="layout">
            <main className="layout-main">
              {activeTab === 'courses' && (
                <CoursesTab
                  previewMode={previewMode}
                  userId={session.userId}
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
                  autoNextOnCorrect={userSettings.autoNextOnCorrect}
                  onOpenTopic={(topicId, blockIndex = 0) => {
                    setActiveTab('courses');
                    setResumeTrigger({ topicId, blockIndex, questionIndex: 0, nonce: Date.now() });
                  }}
                  onNotify={notify}
                  onProgressChanged={refreshSidebar}
                />
              )}
              {activeTab === 'stats' && <StatsTab previewMode={previewMode} onNotify={notify} />}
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
                <AdminTab previewMode={previewMode} onNotify={notify} onDataChanged={refreshSidebar} />
              )}
              {activeTab === 'runner' && <RunnerTab onNotify={notify} />}
            </main>

            <Sidebar
              session={session}
              previewMode={previewMode}
              stats={stats}
              resumeInfo={resumeInfo}
              adminOverview={adminOverview}
              onNavigate={selectTab}
              onResumeLearning={handleResumeLearning}
            />
          </div>
        </>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
