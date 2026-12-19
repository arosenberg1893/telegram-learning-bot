import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import {
  PREVIEW_ADMIN_COURSES,
  PREVIEW_ADMIN_NOTIFICATIONS,
  PREVIEW_ADMIN_OVERVIEW,
  PREVIEW_BACKUPS,
  PREVIEW_BUG_REPORTS,
  PREVIEW_COURSES,
  PREVIEW_COURSE_DETAILS,
} from '../previewData';
import type {
  AdminCourseNode,
  AdminNotificationItem,
  AdminOverview,
  BackupEntry,
  BugReportItem,
  BugReportStatus,
  PendingImageItem,
} from '../types';
import {
  buildBugReportsExportFilename,
  clampTestQuestionsPerBlock,
  deletePreviewBugReport,
  filterBugReports,
  formatBugReportsToTxt,
  loadPreviewBugReports,
  loadPreviewNotifications,
  savePreviewNotifications,
  triggerTextFileDownload,
  updatePreviewBugReport,
} from '../utils/uiHelpers';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { RichContent } from './ContentFormatting';
import { NeonDot, NeonIcon } from './NeonIcon';

interface AdminTabProps {
  previewMode: boolean;
  onNotify: (msg: string) => void;
  onDataChanged?: () => void;
  onMaintenanceChanged?: (enabled: boolean) => void;
}

type AdminModal =
  | {
      kind: 'edit-course';
      id: number;
      title: string;
      description: string;
      strictMode: boolean;
      testQuestionsPerBlock: number;
    }
  | { kind: 'edit-section'; id: number; title: string; description: string }
  | { kind: 'delete-course'; id: number; title: string }
  | { kind: 'json-op'; op: 'replace-section' | 'create-topic' | 'replace-topic'; targetId: number; targetTitle: string }
  | { kind: 'pending-images'; courseId: number; courseTitle: string }
  | { kind: 'confirm-restore'; fileName: string }
  | null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function formatIsoDate(iso: string): string {
  try {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ru-RU');
  } catch {
    return iso;
  }
}

export function AdminTab({ previewMode, onNotify, onDataChanged, onMaintenanceChanged }: AdminTabProps) {
  const [subTab, setSubTab] = useState<'courses' | 'reports' | 'notifications' | 'database'>('courses');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [courses, setCourses] = useState<AdminCourseNode[]>([]);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [bugReports, setBugReports] = useState<BugReportItem[]>([]);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [reportFilter, setReportFilter] = useState<'ALL' | BugReportStatus>('OPEN');
  const [reportQuery, setReportQuery] = useState('');
  const [reportCommentDrafts, setReportCommentDrafts] = useState<Record<number, string>>({});
  const [expandedCourses, setExpandedCourses] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Import state
  const [importOpen, setImportOpen] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [zipFile, setZipFile] = useState<File | null>(null);

  // Modals
  const [modal, setModal] = useState<AdminModal>(null);
  const [modalTitle, setModalTitle] = useState('');
  const [modalDesc, setModalDesc] = useState('');
  const [modalStrictMode, setModalStrictMode] = useState(true);
  const [modalTestQuestionsPerBlock, setModalTestQuestionsPerBlock] = useState(2);
  const [modalJson, setModalJson] = useState('');
  const [pendingList, setPendingList] = useState<PendingImageItem[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);

  const appendPreviewNotification = (
    type: AdminNotificationItem['type'],
    severity: AdminNotificationItem['severity'],
    title: string,
    lines: string[]
  ) => {
    setNotifications((prev) => {
      const next: AdminNotificationItem[] = [
        {
          id: Date.now(),
          type,
          severity,
          title,
          message: lines.join('\n'),
          lines,
          read: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ];
      savePreviewNotifications(next);
      const unread = next.filter((n) => !n.read).length;
      setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: unread } : ov));
      return next;
    });
    setTimeout(() => onDataChanged?.(), 0);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      if (previewMode) {
        const previewNotes = loadPreviewNotifications(PREVIEW_ADMIN_NOTIFICATIONS);
        const unread = previewNotes.filter((n) => !n.read).length;
        setNotifications(previewNotes);
        setOverview((prev) => ({
          ...PREVIEW_ADMIN_OVERVIEW,
          maintenanceMode: prev ? prev.maintenanceMode : PREVIEW_ADMIN_OVERVIEW.maintenanceMode,
          backupsCount: prev ? prev.backupsCount : PREVIEW_ADMIN_OVERVIEW.backupsCount,
          unreadNotificationsCount: unread,
        }));
        setCourses(PREVIEW_ADMIN_COURSES);
        setBackups(PREVIEW_BACKUPS);
        setBugReports(loadPreviewBugReports(PREVIEW_BUG_REPORTS));
      } else {
        const [ov, cs, bks, reports, notifRes] = await Promise.all([
          api.adminOverview(),
          api.adminCourses(),
          api.adminListBackups(),
          api.adminListBugReports('ALL'),
          api.adminGetNotifications().catch(() => ({ notifications: [], unreadCount: 0 })),
        ]);
        setOverview({ ...ov, unreadNotificationsCount: notifRes.unreadCount ?? ov.unreadNotificationsCount ?? 0 });
        setCourses(cs);
        setBackups(bks);
        setBugReports(reports);
        setNotifications(notifRes.notifications || []);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки данных администратора');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [previewMode]);

  useEffect(() => {
    const onOpenNotifications = () => setSubTab('notifications');
    window.addEventListener('lbt-admin-open-notifications', onOpenNotifications);
    return () => window.removeEventListener('lbt-admin-open-notifications', onOpenNotifications);
  }, []);

  const handleUpdateBugReportStatus = async (report: BugReportItem, nextStatus: BugReportStatus) => {
    const commentDraft =
      reportCommentDrafts[report.id] !== undefined
        ? reportCommentDrafts[report.id]
        : report.adminComment ?? '';
    if (previewMode) {
      const updated = updatePreviewBugReport(PREVIEW_BUG_REPORTS, report.id, nextStatus, commentDraft);
      setBugReports(updated);
      onNotify(nextStatus === 'RESOLVED' ? 'Багрепорт отмечен решённым' : 'Багрепорт переоткрыт');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.adminUpdateBugReport(report.id, nextStatus, commentDraft);
      setBugReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      onNotify(nextStatus === 'RESOLVED' ? 'Багрепорт отмечен решённым' : 'Багрепорт переоткрыт');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось обновить статус багрепорта');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBugReport = async (reportId: number) => {
    if (previewMode) {
      const next = deletePreviewBugReport(PREVIEW_BUG_REPORTS, reportId);
      setBugReports(next);
      onNotify('Багрепорт удалён');
      return;
    }
    setBusy(true);
    try {
      await api.adminDeleteBugReport(reportId);
      setBugReports((prev) => prev.filter((r) => r.id !== reportId));
      onNotify('Багрепорт удалён');
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось удалить багрепорт');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBugReportsTxt = async () => {
    if (filteredReports.length === 0) {
      onNotify('Нет багрепортов для выгрузки');
      return;
    }
    const fileName = buildBugReportsExportFilename(reportFilter);
    if (previewMode) {
      const txt = formatBugReportsToTxt(filteredReports, {
        statusFilter: reportFilter,
        searchQuery: reportQuery,
      });
      triggerTextFileDownload(txt, fileName);
      onNotify(`Багрепорты выгружены в ${fileName}`);
      return;
    }
    setBusy(true);
    try {
      await api.adminExportBugReportsTxt(reportFilter, reportQuery);
      onNotify(`Багрепорты выгружены в ${fileName}`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось выгрузить багрепорты');
    } finally {
      setBusy(false);
    }
  };

  const toggleCourse = (id: number) => {
    setExpandedCourses((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openPendingImages = async (courseId: number, courseTitle: string) => {
    setModal({ kind: 'pending-images', courseId, courseTitle });
    setPendingLoading(true);
    try {
      if (previewMode) {
        setPendingList([]);
      } else {
        const list = await api.adminPendingImages(courseId);
        setPendingList(list);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки списка изображений');
    } finally {
      setPendingLoading(false);
    }
  };

  const handleUploadSlotImage = async (item: PendingImageItem, file: File) => {
    if (previewMode) {
      onNotify('Загрузка изображений доступна при подключении к Spring Boot серверу');
      return;
    }
    setBusy(true);
    try {
      await api.adminUploadImage(item.entityType, item.entityId, file);
      onNotify('Изображение загружено');
      setPendingList((prev) =>
        prev.filter((p) => !(p.entityType === item.entityType && p.entityId === item.entityId))
      );
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки изображения');
    } finally {
      setBusy(false);
    }
  };

  const handleImportJson = async () => {
    if (!jsonInput.trim()) return;
    if (previewMode) {
      try {
        const parsed = JSON.parse(jsonInput);
        const newId = Date.now();
        const newCourse: AdminCourseNode = {
          id: newId,
          title: parsed.title || 'Новый импортированный курс',
          description: parsed.description || '',
          strictMode: parsed.strictMode ?? true,
          testQuestionsPerBlock: clampTestQuestionsPerBlock(parsed.testQuestionsPerBlock),
          pendingImages: 0,
          sections: [],
        };
        setCourses((prev) => [...prev, newCourse]);
        setOverview((prev) => (prev ? { ...prev, coursesCount: prev.coursesCount + 1 } : prev));
        setJsonInput('');
        setImportOpen(false);
        onNotify(`Курс «${newCourse.title}» добавлен в предпросмотре`);
      } catch {
        onNotify('Некорректный JSON');
      }
      return;
    }

    setBusy(true);
    try {
      const res = await api.adminImportJson(jsonInput);
      onNotify(
        res.pendingImagesCount > 0
          ? `Курс «${res.title}» импортирован. Ожидают фото: ${res.pendingImagesCount}`
          : `Курс «${res.title}» успешно импортирован`
      );
      setJsonInput('');
      setImportOpen(false);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка импорта JSON');
    } finally {
      setBusy(false);
    }
  };

  const handleImportZip = async () => {
    if (!zipFile) return;
    if (previewMode) {
      onNotify('Импорт ZIP-архивов доступен при подключении к Spring Boot серверу');
      return;
    }
    setBusy(true);
    try {
      const res = await api.adminImportZip(zipFile);
      onNotify(`ZIP-курс «${res.title}» импортирован`);
      setZipFile(null);
      setImportOpen(false);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка импорта ZIP');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    if (modal.kind === 'edit-course') {
      const clampedPerBlock = clampTestQuestionsPerBlock(modalTestQuestionsPerBlock);
      if (previewMode) {
        setCourses((prev) =>
          prev.map((c) =>
            c.id === modal.id
              ? {
                  ...c,
                  title: modalTitle,
                  description: modalDesc,
                  strictMode: modalStrictMode,
                  testQuestionsPerBlock: clampedPerBlock,
                }
              : c
          )
        );
        const pAdmin = PREVIEW_ADMIN_COURSES.find((c) => c.id === modal.id);
        if (pAdmin) {
          pAdmin.title = modalTitle.trim();
          pAdmin.description = modalDesc.trim();
          pAdmin.strictMode = modalStrictMode;
          pAdmin.testQuestionsPerBlock = clampedPerBlock;
        }
        const pCourse = PREVIEW_COURSES.find((c) => c.id === modal.id);
        if (pCourse) {
          pCourse.title = modalTitle.trim();
          pCourse.description = modalDesc.trim();
          pCourse.strictMode = modalStrictMode;
          pCourse.testQuestionsPerBlock = clampedPerBlock;
        }
        const pDetail = PREVIEW_COURSE_DETAILS[modal.id];
        if (pDetail) {
          pDetail.title = modalTitle.trim();
          pDetail.description = modalDesc.trim();
          pDetail.strictMode = modalStrictMode;
          pDetail.testQuestionsPerBlock = clampedPerBlock;
        }
        setModal(null);
        onNotify('Курс обновлён в предпросмотре');
        return;
      }
      setBusy(true);
      try {
        await api.adminUpdateCourse(
          modal.id,
          modalTitle.trim(),
          modalDesc.trim(),
          modalStrictMode,
          clampedPerBlock
        );
        onNotify('Курс обновлён');
        setModal(null);
        await loadAll();
        onDataChanged?.();
      } catch (err) {
        onNotify(err instanceof ApiError ? err.message : 'Ошибка обновления курса');
      } finally {
        setBusy(false);
      }
    } else if (modal.kind === 'edit-section') {
      if (previewMode) {
        setCourses((prev) =>
          prev.map((c) => ({
            ...c,
            sections: c.sections.map((s) =>
              s.id === modal.id ? { ...s, title: modalTitle, description: modalDesc } : s
            ),
          }))
        );
        setModal(null);
        onNotify('Раздел обновлён в предпросмотре');
        return;
      }
      setBusy(true);
      try {
        await api.adminUpdateSection(modal.id, modalTitle.trim(), modalDesc.trim());
        onNotify('Раздел обновлён');
        setModal(null);
        await loadAll();
        onDataChanged?.();
      } catch (err) {
        onNotify(err instanceof ApiError ? err.message : 'Ошибка обновления раздела');
      } finally {
        setBusy(false);
      }
    }
  };

  const handleDeleteCourse = async (courseId: number) => {
    if (previewMode) {
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
      setOverview((prev) => (prev ? { ...prev, coursesCount: Math.max(0, prev.coursesCount - 1) } : prev));
      setModal(null);
      onNotify('Курс удалён в предпросмотре');
      return;
    }
    setBusy(true);
    try {
      await api.adminDeleteCourse(courseId);
      onNotify('Курс удалён');
      setModal(null);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка удаления курса');
    } finally {
      setBusy(false);
    }
  };

  const handleJsonOp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || modal.kind !== 'json-op' || !modalJson.trim()) return;
    if (previewMode) {
      onNotify('JSON-операция доступна при подключении к Spring Boot серверу');
      setModal(null);
      return;
    }
    setBusy(true);
    try {
      if (modal.op === 'replace-section') {
        await api.adminReplaceSection(modal.targetId, modalJson);
        onNotify('Раздел заменён');
      } else if (modal.op === 'create-topic') {
        await api.adminCreateTopic(modal.targetId, modalJson);
        onNotify('Тема добавлена в раздел');
      } else {
        await api.adminReplaceTopic(modal.targetId, modalJson);
        onNotify('Тема заменена');
      }
      setModal(null);
      setModalJson('');
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка выполнения JSON-операции');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMaintenance = async () => {
    if (previewMode) {
      const nextState = !(overview?.maintenanceMode ?? false);
      setOverview((prev) => (prev ? { ...prev, maintenanceMode: nextState } : prev));
      onMaintenanceChanged?.(nextState);
      appendPreviewNotification(
        'MAINTENANCE',
        nextState ? 'warning' : 'info',
        nextState ? '🔧 Режим обслуживания (ТО) ВКЛЮЧЁН' : '✅ Режим обслуживания (ТО) ВЫКЛЮЧЕН',
        [
          `• Время изменения: ${new Date().toLocaleString('ru-RU')}`,
          nextState
            ? '• Статус: Доступ для обычных пользователей закрыт'
            : '• Статус: Портал и боты работают в штатном режиме',
        ]
      );
      onNotify(nextState ? 'Режим обслуживания включён' : 'Режим обслуживания выключен');
      return;
    }
    setBusy(true);
    try {
      const res = await api.adminToggleMaintenance();
      setOverview((prev) => (prev ? { ...prev, maintenanceMode: res.maintenanceMode } : prev));
      onNotify(res.maintenanceMode ? 'Режим обслуживания включён' : 'Режим обслуживания выключен');
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка переключения режима ТО');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    if (previewMode) {
      const fake: BackupEntry = {
        fileName: `backup_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.dump`,
        timestamp: new Date().toISOString(),
        sizeBytes: 192512,
      };
      setBackups((prev) => [fake, ...prev]);
      setOverview((prev) => (prev ? { ...prev, backupsCount: prev.backupsCount + 1 } : prev));
      appendPreviewNotification('BACKUP', 'success', '💾 Резервное копирование БД завершено', [
        `• Файл: ${fake.fileName}`,
        '• Яндекс.Диск: ✅ выгружен',
        '• Google Drive: ✅ выгружен',
      ]);
      onNotify('Резервная копия создана в предпросмотре');
      return;
    }
    setBusy(true);
    try {
      onNotify('Создаём резервную копию БД...');
      const res = await api.adminCreateBackup();
      const cloudOk = Object.entries(res.uploadResults || {})
        .filter(([, ok]) => ok)
        .map(([k]) => k)
        .join(', ');
      onNotify(cloudOk ? `Бэкап ${res.fileName} создан (${cloudOk})` : `Бэкап ${res.fileName} создан`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка создания резервной копии');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromCloud = async (fileName: string) => {
    if (previewMode) {
      setModal(null);
      onNotify(`Восстановление из ${fileName} выполнено в предпросмотре`);
      return;
    }
    setBusy(true);
    try {
      onNotify('Восстанавливаем базу данных...');
      await api.adminRestoreBackup(fileName);
      setModal(null);
      onNotify(`База данных восстановлена из ${fileName}`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка восстановления БД');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreUpload = async () => {
    if (!restoreFile) return;
    if (previewMode) {
      onNotify('Загрузка .dump файла доступна при работе с Spring Boot сервером');
      return;
    }
    setBusy(true);
    try {
      onNotify('Загружаем и восстанавливаем дамп БД...');
      const res = await api.adminRestoreUpload(restoreFile);
      setRestoreFile(null);
      onNotify(`БД восстановлена из загруженного файла ${res.fileName}`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка восстановления из файла');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadLogs = async () => {
    if (previewMode) {
      const fileName = `log_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.txt`;
      appendPreviewNotification('LOG_ARCHIVE', 'info', '📋 Архивация логов сервера завершена', [
        `• Файл: ${fileName}`,
        '• Яндекс.Диск: ✅ выгружен',
        '• Google Drive: ✅ выгружен',
      ]);
      onNotify('Логи сервера выгружены в облако в предпросмотре (Яндекс.Диск, Google Drive)');
      return;
    }
    setBusy(true);
    try {
      onNotify('Выгружаем снимок логов сервера в облако...');
      const res = await api.adminUploadLogs();
      const cloudOk = Object.entries(res.uploadResults || {})
        .filter(([, ok]) => ok)
        .map(([k]) => k)
        .join(', ');
      onNotify(cloudOk ? `Логи выгружены в облако: ${res.fileName} (${cloudOk})` : `Логи выгружены: ${res.fileName}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка выгрузки логов');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadLog = () => {
    if (previewMode) {
      const demoLog = `=== Learn-By-Tests (LBT) Demo Server Log ===\nTimestamp: ${new Date().toISOString()}\nStatus: Running in preview mode\nSpring Boot: 8080 offline\n`;
      triggerTextFileDownload(demoLog, 'backend.log');
      onNotify('Скачан пример логов сервера');
      return;
    }
    api.adminDownloadLog().catch((err) =>
      onNotify(err instanceof ApiError ? err.message : 'Ошибка скачивания логов')
    );
  };

  const handleMarkNotificationRead = async (id: number) => {
    if (previewMode) {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        savePreviewNotifications(next);
        setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: next.filter((n) => !n.read).length } : ov));
        return next;
      });
      setTimeout(() => onDataChanged?.(), 0);
      return;
    }
    try {
      await api.adminMarkNotificationRead(id);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: next.filter((n) => !n.read).length } : ov));
        return next;
      });
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось обновить уведомление');
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (previewMode) {
      setNotifications((prev) => {
        const next = prev.map((n) => ({ ...n, read: true }));
        savePreviewNotifications(next);
        setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: 0 } : ov));
        return next;
      });
      setTimeout(() => onDataChanged?.(), 0);
      onNotify('Все уведомления отмечены прочитанными');
      return;
    }
    setBusy(true);
    try {
      await api.adminMarkAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: 0 } : ov));
      onNotify('Все уведомления отмечены прочитанными');
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось обновить уведомления');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNotification = async (id: number) => {
    if (previewMode) {
      setNotifications((prev) => {
        const next = prev.filter((n) => n.id !== id);
        savePreviewNotifications(next);
        setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: next.filter((n) => !n.read).length } : ov));
        return next;
      });
      setTimeout(() => onDataChanged?.(), 0);
      onNotify('Уведомление удалено');
      return;
    }
    try {
      await api.adminDeleteNotification(id);
      setNotifications((prev) => {
        const next = prev.filter((n) => n.id !== id);
        setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: next.filter((n) => !n.read).length } : ov));
        return next;
      });
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось удалить уведомление');
    }
  };

  const handleClearNotifications = async () => {
    if (previewMode) {
      setNotifications([]);
      savePreviewNotifications([]);
      setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: 0 } : ov));
      setTimeout(() => onDataChanged?.(), 0);
      onNotify('Лента уведомлений очищена');
      return;
    }
    setBusy(true);
    try {
      await api.adminClearNotifications();
      setNotifications([]);
      setOverview((ov) => (ov ? { ...ov, unreadNotificationsCount: 0 } : ov));
      onNotify('Лента уведомлений очищена');
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось очистить ленту уведомлений');
    } finally {
      setBusy(false);
    }
  };

  const openBugCount = bugReports.filter((r) => r.status === 'OPEN').length;
  const resolvedBugCount = bugReports.length - openBugCount;
  const filteredReports = filterBugReports(bugReports, reportFilter, reportQuery);
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-4">
      {/* Сводка */}
      <div className="lbt-card">
        <div className="flex flex-col gap-2.5 mb-3">
          <div className="flex items-center justify-between gap-2">
            <span className="lbt-card-title mb-0 whitespace-nowrap">
              <NeonIcon name="crown" color="amber" size={15} />
              Панель администратора
            </span>
            <button
              type="button"
              className="lbt-btn text-xs min-h-[32px] py-1 px-2.5 shrink-0"
              aria-label="Обновить данные администратора"
              onClick={loadAll}
            >
              <NeonIcon name="refresh" color="cyan" size={14} />
              <span className="hidden sm:inline">Обновить</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 w-full">
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5 sm:px-3 whitespace-nowrap ${subTab === 'courses' ? 'sel' : ''}`}
              onClick={() => setSubTab('courses')}
            >
              <NeonIcon name="book" color="cyan" size={14} />
              <span className="truncate">Курсы</span>
              <span className="hidden sm:inline"> и контент</span>
            </button>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5 sm:px-3 whitespace-nowrap ${subTab === 'reports' ? 'sel' : ''}`}
              onClick={() => setSubTab('reports')}
            >
              <NeonIcon name="bug" color={openBugCount > 0 ? 'amber' : 'muted'} size={14} />
              <span className="truncate">Багрепорты</span>
              {openBugCount > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#f59e0b]/20 text-[#fde68a] tabular-nums shrink-0">
                  {openBugCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5 sm:px-3 whitespace-nowrap ${subTab === 'notifications' ? 'sel' : ''}`}
              onClick={() => setSubTab('notifications')}
            >
              <NeonIcon name="bell" color={unreadNotifCount > 0 ? 'amber' : 'cyan'} size={14} />
              <span className="truncate">Уведомления</span>
              {unreadNotifCount > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#f59e0b]/20 text-[#fde68a] tabular-nums shrink-0">
                  {unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5 sm:px-3 whitespace-nowrap ${subTab === 'database' ? 'sel' : ''}`}
              onClick={() => setSubTab('database')}
            >
              <NeonIcon name="database" color="purple" size={14} />
              <span className="sm:hidden truncate">БД и ТО</span>
              <span className="hidden sm:inline">База данных и ТО</span>
            </button>
          </div>
        </div>

        {loading || !overview ? (
          <div className="h-20 rounded-xl bg-[#232937]/60 animate-pulse" />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="metric-box">
              <div className="text-lg font-bold text-[#4fc3f7] tabular-nums">{overview.coursesCount}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Курсов</div>
            </div>
            <div className="metric-box">
              <div className="text-lg font-bold text-[#a78bfa] tabular-nums">{overview.topicsCount}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Тем</div>
            </div>
            <div className="metric-box">
              <div className="text-lg font-bold text-[#22c55e] tabular-nums">{overview.questionsCount}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Вопросов</div>
            </div>
            <div className="metric-box">
              <div
                className={`text-lg font-bold tabular-nums ${
                  overview.pendingImagesCount > 0 ? 'text-[#f59e0b]' : 'text-[#22c55e]'
                }`}
              >
                {overview.pendingImagesCount}
              </div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Ожидают фото</div>
            </div>
            <button
              type="button"
              className="metric-box text-center hover:border-[#f59e0b]/50 transition-colors cursor-pointer"
              onClick={() => setSubTab('reports')}
              title="Перейти ко входящим багрепортам"
            >
              <div
                className={`text-lg font-bold tabular-nums ${
                  openBugCount > 0 ? 'text-[#f59e0b]' : 'text-[#22c55e]'
                }`}
              >
                {openBugCount}
              </div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Багрепорты</div>
            </button>
            <div className="metric-box">
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-[#e8ecf3] h-7">
                <NeonDot color={overview.maintenanceMode ? 'amber' : 'green'} />
                <span>{overview.maintenanceMode ? 'ТО вкл.' : 'Штатно'}</span>
              </div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Режим работы</div>
            </div>
          </div>
        )}
      </div>

      {/* Вкладка курсов и контента */}
      {subTab === 'courses' && (
        <div className="space-y-4">
          <div className="lbt-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="lbt-card-title mb-0">
                <NeonIcon name="upload" color="cyan" size={15} />
                Импорт нового курса (JSON / ZIP)
              </span>
              <button
                type="button"
                className={`lbt-btn text-xs w-full sm:w-auto ${importOpen ? 'sel' : 'primary'}`}
                onClick={() => setImportOpen(!importOpen)}
              >
                <NeonIcon name={importOpen ? 'x' : 'plus'} color="cyan" size={14} />
                {importOpen ? 'Скрыть форму' : 'Загрузить курс'}
              </button>
            </div>

            {importOpen && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#2a3040]">
                <div className="svc-card space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#4fc3f7] flex items-center gap-2">
                    <NeonIcon name="file-text" color="cyan" size={14} />
                    Импорт из JSON
                  </div>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="text-xs text-[#8b94a8] block w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#353d52] file:bg-[#232937] file:text-[#e8ecf3] file:text-xs hover:file:border-[#4fc3f7]"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then(setJsonInput).catch(() => onNotify('Не удалось прочитать JSON файл'));
                    }}
                  />
                  <textarea
                    rows={6}
                    className="lbt-textarea font-mono text-xs"
                    placeholder='{"title": "Название курса", "description": "...", "sections": [...]}'
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="lbt-btn primary text-xs w-full"
                    disabled={busy || !jsonInput.trim()}
                    onClick={handleImportJson}
                  >
                    <NeonIcon name="upload" color="cyan" size={14} />
                    Импортировать JSON
                  </button>
                </div>

                <div className="svc-card space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#a78bfa] flex items-center gap-2">
                      <NeonIcon name="archive" color="purple" size={14} />
                      Импорт из ZIP-архива (с изображениями)
                    </div>
                    <p className="text-xs text-[#8b94a8] leading-relaxed">
                      Архив должен содержать JSON-описание курса и папку/файлы иллюстраций, указанные в блоках и вопросах.
                    </p>
                    <input
                      type="file"
                      accept=".zip,application/zip"
                      className="text-xs text-[#8b94a8] block w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#353d52] file:bg-[#232937] file:text-[#e8ecf3] file:text-xs hover:file:border-[#4fc3f7]"
                      onChange={(e) => setZipFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <button
                    type="button"
                    className="lbt-btn primary text-xs w-full"
                    disabled={busy || !zipFile}
                    onClick={handleImportZip}
                  >
                    <NeonIcon name="archive" color="cyan" size={14} />
                    Загрузить ZIP-архив
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lbt-card space-y-2.5">
            <span className="lbt-card-title mb-2">
              <NeonIcon name="layers" color="purple" size={15} />
              Дерево курсов ({courses.length})
            </span>

            {courses.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#8b94a8]">Курсов пока нет.</div>
            ) : (
              courses.map((course) => {
                const isOpen = Boolean(expandedCourses[course.id]);
                return (
                  <div key={course.id} className="svc-card space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <button
                        type="button"
                        className="flex items-start sm:items-center gap-2.5 text-left min-w-0 flex-1 w-full"
                        onClick={() => toggleCourse(course.id)}
                      >
                        <span className="mt-0.5 sm:mt-0 shrink-0">
                          <NeonIcon
                            name={isOpen ? 'chevron-down' : 'chevron-right'}
                            color="cyan"
                            size={16}
                          />
                        </span>
                        <span className="mt-1.5 sm:mt-0 shrink-0">
                          <NeonDot
                            color={course.pendingImages > 0 ? 'amber' : 'green'}
                            title={
                              course.pendingImages > 0
                                ? `Ожидают загрузки фото: ${course.pendingImages}`
                                : 'Все изображения загружены'
                            }
                          />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-semibold text-[#e8ecf3] break-words leading-snug">
                            {course.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${
                                course.strictMode !== false
                                  ? 'border-[#4fc3f7]/35 bg-[#4fc3f7]/10 text-[#4fc3f7]'
                                  : 'border-[#353d52] bg-[#232937]/60 text-[#8b94a8]'
                              }`}
                            >
                              <NeonIcon
                                name={course.strictMode !== false ? 'lock' : 'unlock'}
                                color={course.strictMode !== false ? 'cyan' : 'muted'}
                                size={10}
                              />
                              {course.strictMode !== false ? 'Строгий режим' : 'Свободный'}
                            </span>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border border-[#a78bfa]/35 bg-[#a78bfa]/10 text-[#c4b5fd] tabular-nums whitespace-nowrap">
                              <NeonIcon name="layers" color="purple" size={10} />
                              {clampTestQuestionsPerBlock(course.testQuestionsPerBlock)} вопр./блок
                            </span>
                            <span className="text-[11px] text-[#8b94a8] whitespace-nowrap">
                              {course.sections.length} разд.
                              {course.pendingImages > 0 ? ` · Ожидают фото: ${course.pendingImages}` : ''}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 sm:shrink-0">
                        <button
                          type="button"
                          className="lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5 flex-1 sm:flex-initial"
                          title="Загрузить недостающие изображения"
                          onClick={() => openPendingImages(course.id, course.title)}
                        >
                          <NeonIcon name="image" color={course.pendingImages > 0 ? 'amber' : 'cyan'} size={14} />
                          Фото ({course.pendingImages})
                        </button>
                        <button
                          type="button"
                          className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
                          title="Редактировать настройки, название и описание"
                          onClick={() => {
                            const strict = course.strictMode ?? true;
                            const perBlock = clampTestQuestionsPerBlock(course.testQuestionsPerBlock);
                            setModalTitle(course.title);
                            setModalDesc(course.description || '');
                            setModalStrictMode(strict);
                            setModalTestQuestionsPerBlock(perBlock);
                            setModal({
                              kind: 'edit-course',
                              id: course.id,
                              title: course.title,
                              description: course.description || '',
                              strictMode: strict,
                              testQuestionsPerBlock: perBlock,
                            });
                          }}
                        >
                          <NeonIcon name="edit" color="cyan" size={14} />
                        </button>
                        <button
                          type="button"
                          className="lbt-btn warn text-xs min-h-[32px] py-1 px-2.5"
                          title="Удалить курс"
                          onClick={() => setModal({ kind: 'delete-course', id: course.id, title: course.title })}
                        >
                          <NeonIcon name="trash" color="red" size={14} />
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="pl-4 pt-2 border-t border-[#2a3040] space-y-2">
                        {course.sections.length === 0 ? (
                          <div className="text-xs text-[#8b94a8]">В курсе нет разделов.</div>
                        ) : (
                          course.sections.map((sec) => (
                            <div
                              key={sec.id}
                              className="p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040] space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-[#e8ecf3] break-words sm:truncate">{sec.title}</div>
                                  <div className="text-[11px] text-[#8b94a8]">{sec.topics.length} тем</div>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    className="lbt-btn text-[11px] min-h-[28px] py-0.5 px-2"
                                    onClick={() => {
                                      setModalTitle(sec.title);
                                      setModalDesc(sec.description || '');
                                      setModal({
                                        kind: 'edit-section',
                                        id: sec.id,
                                        title: sec.title,
                                        description: sec.description || '',
                                      });
                                    }}
                                  >
                                    <NeonIcon name="edit" color="cyan" size={13} />
                                    Изм.
                                  </button>
                                  <button
                                    type="button"
                                    className="lbt-btn text-[11px] min-h-[28px] py-0.5 px-2"
                                    onClick={() => {
                                      setModalJson('');
                                      setModal({
                                        kind: 'json-op',
                                        op: 'create-topic',
                                        targetId: sec.id,
                                        targetTitle: sec.title,
                                      });
                                    }}
                                  >
                                    <NeonIcon name="plus" color="green" size={13} />
                                    Тема (JSON)
                                  </button>
                                  <button
                                    type="button"
                                    className="lbt-btn text-[11px] min-h-[28px] py-0.5 px-2"
                                    onClick={() => {
                                      setModalJson('');
                                      setModal({
                                        kind: 'json-op',
                                        op: 'replace-section',
                                        targetId: sec.id,
                                        targetTitle: sec.title,
                                      });
                                    }}
                                  >
                                    <NeonIcon name="refresh" color="amber" size={13} />
                                    Заменить раздел
                                  </button>
                                </div>
                              </div>

                              {sec.topics.length > 0 && (
                                <div className="pl-3 space-y-1">
                                  {sec.topics.map((topic) => (
                                    <div
                                      key={topic.id}
                                      className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-[#151922] border border-[#232937]"
                                    >
                                      <div className="min-w-0 flex-1 truncate text-[#e8ecf3]">
                                        {topic.title}{' '}
                                        <span className="text-[#8b94a8] tabular-nums">({topic.questionCount} вопр.)</span>
                                      </div>
                                      <button
                                        type="button"
                                        className="lbt-btn text-[11px] min-h-[26px] py-0.5 px-2"
                                        onClick={() => {
                                          setModalJson('');
                                          setModal({
                                            kind: 'json-op',
                                            op: 'replace-topic',
                                            targetId: topic.id,
                                            targetTitle: topic.title,
                                          });
                                        }}
                                      >
                                        <NeonIcon name="refresh" color="purple" size={12} />
                                        Заменить
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Вкладка багрепортов */}
      {subTab === 'reports' && (
        <div className="lbt-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="lbt-card-title mb-0">
              <NeonIcon name="bug" color="amber" size={15} />
              Багрепорты по вопросам ({filteredReports.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${reportFilter === 'OPEN' ? 'sel' : ''}`}
                onClick={() => setReportFilter('OPEN')}
              >
                Открытые ({openBugCount})
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${reportFilter === 'RESOLVED' ? 'sel' : ''}`}
                onClick={() => setReportFilter('RESOLVED')}
              >
                Решённые ({resolvedBugCount})
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${reportFilter === 'ALL' ? 'sel' : ''}`}
                onClick={() => setReportFilter('ALL')}
              >
                Все ({bugReports.length})
              </button>
              <button
                type="button"
                disabled={busy || filteredReports.length === 0}
                className="lbt-btn primary text-xs min-h-[30px] py-1 px-2.5"
                title="Выгрузить текущий список багрепортов в .txt файл"
                onClick={handleExportBugReportsTxt}
              >
                <NeonIcon name="download" color="cyan" size={13} />
                Выгрузить .txt
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <NeonIcon name="search" color="muted" size={14} className="shrink-0" />
            <input
              type="text"
              className="lbt-input text-xs"
              placeholder="Поиск по вопросу, автору, курсу..."
              value={reportQuery}
              onChange={(e) => setReportQuery(e.target.value)}
            />
          </div>

          {filteredReports.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <NeonIcon name="check-circle" color="green" size={28} className="mx-auto" />
              <div className="text-sm font-semibold text-[#e8ecf3]">
                {reportFilter === 'OPEN' && bugReports.length > 0
                  ? 'Открытых багрепортов нет'
                  : 'Сообщений об ошибках не найдено'}
              </div>
              <p className="text-xs text-[#8b94a8]">
                Когда ученики отправят замечания к вопросам, они появятся в этом списке.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((r) => {
                const isOpen = r.status === 'OPEN';
                const draftComment =
                  reportCommentDrafts[r.id] !== undefined
                    ? reportCommentDrafts[r.id]
                    : r.adminComment ?? '';
                return (
                  <div
                    key={r.id}
                    className={`svc-card space-y-2.5 border ${
                      isOpen ? 'border-[#f59e0b]/40' : 'border-[#22c55e]/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            isOpen
                              ? 'border-[#f59e0b]/45 bg-[#f59e0b]/15 text-[#fde68a]'
                              : 'border-[#22c55e]/45 bg-[#22c55e]/15 text-[#bbf7d0]'
                          }`}
                        >
                          <NeonDot color={isOpen ? 'amber' : 'green'} />
                          {isOpen ? 'Открыт' : 'Решён'}
                        </span>
                        {r.twinVariant && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold border border-[#a78bfa]/40 bg-[#a78bfa]/15 text-[#ddd6fe]">
                            Двойник (осн. #{r.prototypeQuestionId ?? r.questionId})
                          </span>
                        )}
                        <span className="text-[#8b94a8]">Вопрос #{r.questionId}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8b94a8]">
                        <span className="inline-flex items-center gap-1 text-[#e8ecf3] font-medium">
                          <NeonIcon name="user" color="cyan" size={12} />
                          {r.reporterName}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">{formatIsoDate(r.createdAt)}</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-[#8b94a8] flex flex-wrap items-center gap-1">
                      <span className="text-[#4fc3f7] font-medium">{r.courseTitle}</span>
                      <span>›</span>
                      <span>{r.sectionTitle}</span>
                      <span>›</span>
                      <span>{r.topicTitle}</span>
                      <span>›</span>
                      <span>{r.blockTitle}</span>
                    </div>

                    <div className="text-xs font-semibold text-[#e8ecf3] leading-relaxed">
                      <RichContent text={r.questionText} />
                    </div>

                    <div className="rounded-lg bg-[#0d0f14]/85 border border-[#2a3040] px-3 py-2 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-[#fbbf24]">
                        Описание проблемы от ученика
                      </div>
                      <div className="text-xs text-[#e8ecf3] whitespace-pre-wrap leading-relaxed">
                        {r.description}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                      <input
                        type="text"
                        className="lbt-input text-xs flex-1"
                        placeholder="Комментарий (необязательно)..."
                        maxLength={1000}
                        value={draftComment}
                        onChange={(e) =>
                          setReportCommentDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          className={`lbt-btn text-xs min-h-[32px] py-1 px-2.5 ${isOpen ? 'on' : ''}`}
                          onClick={() => handleUpdateBugReportStatus(r, isOpen ? 'RESOLVED' : 'OPEN')}
                        >
                          <NeonIcon
                            name={isOpen ? 'check-circle' : 'refresh'}
                            color={isOpen ? 'green' : 'amber'}
                            size={13}
                          />
                          {isOpen ? 'Отметить решённым' : 'Открыть снова'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="lbt-btn warn text-xs min-h-[32px] py-1 px-2.5"
                          title="Удалить багрепорт"
                          onClick={() => handleDeleteBugReport(r.id)}
                        >
                          <NeonIcon name="trash" color="red" size={13} />
                          <span className="hidden sm:inline">Удалить</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Вкладка ленты уведомлений */}
      {subTab === 'notifications' && (
        <AdminNotificationsPanel
          notifications={notifications}
          unreadCount={unreadNotifCount}
          loading={loading}
          busy={busy}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onDelete={handleDeleteNotification}
          onClearAll={handleClearNotifications}
          onRefresh={loadAll}
        />
      )}

      {/* Вкладка БД и обслуживания */}
      {subTab === 'database' && (
        <div className="space-y-4">
          <div className="lbt-card space-y-3">
            <span className="lbt-card-title mb-0">
              <NeonIcon name="wrench" color="amber" size={15} />
              Режим технического обслуживания
            </span>
            <div className="metric-row stack-mobile">
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <NeonDot color={overview?.maintenanceMode ? 'amber' : 'green'} />
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-[#e8ecf3] leading-snug">
                    {overview?.maintenanceMode ? 'Режим обслуживания активен' : 'Портал и боты работают штатно'}
                  </div>
                  <div className="text-xs text-[#8b94a8] leading-relaxed">
                    После запуска бэкенда режим ТО всегда включается по умолчанию для безопасности — отключайте его вручную после проверки. Во время ТО доступ к курсам сохраняется только у администраторов.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                className={`lbt-btn text-xs w-full sm:w-auto shrink-0 ${overview?.maintenanceMode ? 'on' : 'warn'}`}
                onClick={handleToggleMaintenance}
              >
                <NeonIcon name={overview?.maintenanceMode ? 'unlock' : 'lock'} color="cyan" size={14} />
                {overview?.maintenanceMode ? 'Выключить ТО' : 'Включить ТО'}
              </button>
            </div>
          </div>

          <div className="lbt-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="lbt-card-title mb-0">
                <NeonIcon name="database" color="purple" size={15} />
                Резервные копии PostgreSQL ({backups.length})
              </span>
              <button
                type="button"
                disabled={busy}
                className="lbt-btn primary text-xs w-full sm:w-auto"
                onClick={handleCreateBackup}
              >
                <NeonIcon name="plus" color="cyan" size={14} />
                Создать бэкап сейчас
              </button>
            </div>

            <div className="svc-card space-y-2.5">
              <div className="text-xs font-semibold text-[#e8ecf3] flex items-center gap-2">
                <NeonIcon name="upload" color="amber" size={14} />
                Восстановление из локального файла .dump
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="file"
                  accept=".dump,.sql,.backup"
                  className="text-xs text-[#8b94a8] w-full sm:flex-1 min-w-0 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#353d52] file:bg-[#232937] file:text-[#e8ecf3] file:text-xs"
                  onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  disabled={busy || !restoreFile}
                  className="lbt-btn warn text-xs w-full sm:w-auto shrink-0"
                  onClick={handleRestoreUpload}
                >
                  <NeonIcon name="refresh" color="red" size={14} />
                  Загрузить и восстановить
                </button>
              </div>
            </div>

            {backups.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#8b94a8]">
                В облачных хранилищах пока нет резервных копий.
              </div>
            ) : (
              <div className="space-y-2">
                {backups.map((bk) => (
                  <div key={bk.fileName} className="metric-row stack-mobile">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <NeonIcon name="archive" color="purple" size={17} className="mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-mono font-semibold text-[#e8ecf3] break-all sm:truncate">
                          {bk.fileName}
                        </div>
                        <div className="text-[11px] text-[#8b94a8] tabular-nums mt-0.5">
                          {formatIsoDate(bk.timestamp)} · {formatBytes(bk.sizeBytes)}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:flex gap-1.5 w-full sm:w-auto shrink-0">
                      <button
                        type="button"
                        className="lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5"
                        onClick={() => {
                          if (previewMode) {
                            onNotify('Скачивание .dump доступно при работе с Spring Boot сервером');
                            return;
                          }
                          api.adminDownloadBackup(bk.fileName).catch((err) =>
                            onNotify(err instanceof ApiError ? err.message : 'Ошибка скачивания')
                          );
                        }}
                      >
                        <NeonIcon name="download" color="cyan" size={14} />
                        .dump
                      </button>
                      <button
                        type="button"
                        className="lbt-btn warn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2.5"
                        onClick={() => setModal({ kind: 'confirm-restore', fileName: bk.fileName })}
                      >
                        Восстановить
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lbt-card space-y-3">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="lbt-card-title mb-0">
                  <NeonIcon name="terminal" color="cyan" size={15} />
                  Архивация логов сервера (.txt)
                </span>
                <p className="text-xs text-[#8b94a8] mt-1 leading-relaxed">
                  Логи бэкенда автоматически выгружаются в облачные хранилища каждый час (папка <code className="text-[#4fc3f7]">server_logs</code>). Вы также можете запустить выгрузку вручную или скачать текущий лог.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  className="lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-3"
                  onClick={handleDownloadLog}
                >
                  <NeonIcon name="download" color="cyan" size={14} />
                  Скачать backend.log (.txt)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="lbt-btn primary text-xs min-h-[34px] sm:min-h-[32px] py-1 px-3"
                  onClick={handleUploadLogs}
                >
                  <NeonIcon name="upload" color="green" size={14} />
                  Выгрузить логи в облако
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Модальные окна */}
      {modal && (
        <div className="modal-bg" onClick={() => !busy && setModal(null)}>
          <div className="modal space-y-4" onClick={(e) => e.stopPropagation()}>
            {(modal.kind === 'edit-course' || modal.kind === 'edit-section') && (
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#e8ecf3]">
                    {modal.kind === 'edit-course' ? 'Редактирование курса' : 'Редактирование раздела'}
                  </h3>
                  <button type="button" className="lbt-btn text-xs min-h-[30px] px-2" onClick={() => setModal(null)}>
                    <NeonIcon name="x" color="muted" size={14} />
                  </button>
                </div>
                <div>
                  <label className="block text-xs text-[#8b94a8] mb-1">Название</label>
                  <input
                    className="lbt-input"
                    required
                    value={modalTitle}
                    onChange={(e) => setModalTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8b94a8] mb-1">Описание</label>
                  <textarea
                    rows={3}
                    className="lbt-textarea"
                    value={modalDesc}
                    onChange={(e) => setModalDesc(e.target.value)}
                  />
                </div>
                {modal.kind === 'edit-course' && (
                  <div className="space-y-2.5">
                    <label className="svc-card flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        className="lbt-chk mt-0.5 shrink-0"
                        checked={modalStrictMode}
                        onChange={(e) => setModalStrictMode(e.target.checked)}
                      />
                      <span className="space-y-0.5">
                        <span className="block text-xs font-semibold text-[#e8ecf3]">
                          Строгий последовательный режим
                        </span>
                        <span className="block text-[11px] text-[#8b94a8] leading-snug">
                          Следующий блок, тема и раздел открываются только после сдачи предыдущих (по умолчанию включён).
                        </span>
                      </span>
                    </label>

                    <div className="svc-card space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#e8ecf3]">
                          Вопросов на блок/тему в итоговых тестах
                        </span>
                        <span className="font-mono text-[#4fc3f7] font-bold tabular-nums">
                          {modalTestQuestionsPerBlock}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Вопросов на блок/тему в итоговых тестах"
                        className="lbt-range"
                        min={1}
                        max={10}
                        value={modalTestQuestionsPerBlock}
                        style={
                          {
                            '--pct': `${Math.round(((modalTestQuestionsPerBlock - 1) / 9) * 100)}%`,
                          } as React.CSSProperties
                        }
                        onChange={(e) => setModalTestQuestionsPerBlock(clampTestQuestionsPerBlock(Number(e.target.value)))}
                      />
                      <p className="text-[11px] text-[#8b94a8] leading-snug">
                        Сколько случайных вопросов брать из каждого блока в тесте раздела и из каждой темы в итоговом тесте курса.
                      </p>
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" className="lbt-btn text-xs" onClick={() => setModal(null)}>
                    Отмена
                  </button>
                  <button type="submit" disabled={busy} className="lbt-btn primary text-xs">
                    Сохранить
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'delete-course' && (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 text-[#fca5a5]">
                  <NeonIcon name="alert" color="red" size={20} />
                  <h3 className="text-base font-bold">Удалить курс «{modal.title}»?</h3>
                </div>
                <p className="text-xs text-[#8b94a8]">
                  Будут удалены все разделы, темы, блоки, вопросы и пользовательский прогресс по этому курсу.
                </p>
                <div className="flex justify-end gap-2">
                  <button type="button" className="lbt-btn text-xs" onClick={() => setModal(null)}>
                    Отмена
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="lbt-btn warn text-xs"
                    onClick={() => handleDeleteCourse(modal.id)}
                  >
                    Удалить навсегда
                  </button>
                </div>
              </div>
            )}

            {modal.kind === 'json-op' && (
              <form onSubmit={handleJsonOp} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#e8ecf3]">
                    {modal.op === 'create-topic'
                      ? `Добавить тему в «${modal.targetTitle}»`
                      : modal.op === 'replace-section'
                        ? `Заменить раздел «${modal.targetTitle}»`
                        : `Заменить тему «${modal.targetTitle}»`}
                  </h3>
                  <button type="button" className="lbt-btn text-xs min-h-[30px] px-2" onClick={() => setModal(null)}>
                    <NeonIcon name="x" color="muted" size={14} />
                  </button>
                </div>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="text-xs text-[#8b94a8] block w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#353d52] file:bg-[#232937] file:text-[#e8ecf3] file:text-xs"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    f.text().then(setModalJson).catch(() => onNotify('Не удалось прочитать JSON'));
                  }}
                />
                <textarea
                  rows={8}
                  className="lbt-textarea font-mono text-xs"
                  placeholder="Вставьте JSON структуру..."
                  value={modalJson}
                  onChange={(e) => setModalJson(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className="lbt-btn text-xs" onClick={() => setModal(null)}>
                    Отмена
                  </button>
                  <button type="submit" disabled={busy || !modalJson.trim()} className="lbt-btn primary text-xs">
                    Выполнить
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'pending-images' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#e8ecf3]">
                    Недостающие изображения · {modal.courseTitle}
                  </h3>
                  <button type="button" className="lbt-btn text-xs min-h-[30px] px-2" onClick={() => setModal(null)}>
                    <NeonIcon name="x" color="muted" size={14} />
                  </button>
                </div>
                {pendingLoading ? (
                  <div className="h-20 rounded-xl bg-[#232937]/60 animate-pulse" />
                ) : pendingList.length === 0 ? (
                  <div className="py-6 text-center space-y-2">
                    <NeonIcon name="check-circle" color="green" size={28} className="mx-auto" />
                    <div className="text-sm font-semibold text-[#e8ecf3]">Все слоты изображений заполнены</div>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                    {pendingList.map((item) => (
                      <div key={`${item.entityType}-${item.entityId}`} className="svc-card space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#4fc3f7]">
                            {item.entityType === 'block' ? 'Блок теории' : 'Вопрос'} #{item.entityId}
                          </span>
                          <span className="text-[#8b94a8] truncate">{item.topicTitle}</span>
                        </div>
                        {item.description && <div className="text-xs text-[#e8ecf3]">{item.description}</div>}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={busy}
                          className="text-xs text-[#8b94a8] block w-full file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border file:border-[#353d52] file:bg-[#232937] file:text-[#e8ecf3] file:text-xs"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadSlotImage(item, f);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {modal.kind === 'confirm-restore' && (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 text-[#fbbf24]">
                  <NeonIcon name="alert" color="amber" size={20} />
                  <h3 className="text-base font-bold">Восстановить БД из копии?</h3>
                </div>
                <p className="text-xs text-[#8b94a8]">
                  Текущие данные PostgreSQL будут перезаписаны содержимым файла{' '}
                  <code className="text-[#e8ecf3]">{modal.fileName}</code>.
                </p>
                <div className="flex justify-end gap-2">
                  <button type="button" className="lbt-btn text-xs" onClick={() => setModal(null)}>
                    Отмена
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="lbt-btn warn text-xs"
                    onClick={() => handleRestoreFromCloud(modal.fileName)}
                  >
                    Подтвердить восстановление
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
