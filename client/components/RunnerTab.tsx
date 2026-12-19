import React, { useState } from 'react';
import { NeonIcon } from './NeonIcon';

interface RunnerTabProps {
  onNotify: (msg: string) => void;
}

export function RunnerTab({ onNotify }: RunnerTabProps) {
  const [envConfig, setEnvConfig] = useState({
    telegramToken: '1234567890:ABCdefGHIjklMNOpqrsTUVwxyz',
    telegramBotUsername: '',
    adminId: '987654321',
    adminVkId: '',
    portalUrl: 'http://localhost:8080',
    testingMode: 'true',
    dbUrl: 'jdbc:postgresql://localhost:5432/telegram_learning_bot',
    dbUser: 'lbt_user',
    dbPassword: 'lbt_password',
    hibernateAuto: 'update',
    flywayEnabled: 'false',
    cloudStorageFolder: 'Приложения/LBT',
    yandexDiskToken: '',
    googleDriveClientId: '',
    googleDriveSecretId: '',
    googleDriveRefreshToken: '',
    vkEnabled: 'false',
    vkToken: '',
    vkGroupId: '0',
    serverPort: '8080',
  });

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => onNotify(`${label} скопировано`),
      () => onNotify('Не удалось скопировать в буфер')
    );
  };

  const generatedEnv = `# ─── Telegram Bot ───────────────────────────────────────────
TELEGRAM_BOT_TOKEN=${envConfig.telegramToken}
ADMIN_TELEGRAM_ID=${envConfig.adminId}
TELEGRAM_BOT_USERNAME=${envConfig.telegramBotUsername}

# ─── Авторизация и Портал ──────────────────────────────────
# true = моментальный 1-клик вход без паролей для тестов; false = боевой режим
TESTING_MODE=${envConfig.testingMode}
ADMIN_VK_ID=${envConfig.adminVkId}
APP_PORTAL_URL=${envConfig.portalUrl}

# ─── Облачные хранилища (Бэкапы и PDF) ──────────────────────
# Путь к папке: Файлы/Приложения/LBT (Яндекс) и Мой диск/Приложения/LBT (Google)
CLOUD_STORAGE_FOLDER=${envConfig.cloudStorageFolder}
YANDEX_DISK_TOKEN=${envConfig.yandexDiskToken}
GOOGLE_DRIVE_CLIENTID=${envConfig.googleDriveClientId}
GOOGLE_DRIVE_SECRETID=${envConfig.googleDriveSecretId}
GOOGLE_DRIVE_REFRESH_TOKEN=${envConfig.googleDriveRefreshToken}

# ─── База данных PostgreSQL ──────────────────────────────────
DB_URL=${envConfig.dbUrl}
DB_USERNAME=${envConfig.dbUser}
DB_PASSWORD=${envConfig.dbPassword}
HIBERNATE_DDL_AUTO=${envConfig.hibernateAuto}
FLYWAY_ENABLED=${envConfig.flywayEnabled}

# ─── VK Bot (опционально) ───────────────────────────────────
VK_BOT_ENABLED=${envConfig.vkEnabled}
VK_BOT_TOKEN=${envConfig.vkToken}
VK_BOT_GROUP_ID=${envConfig.vkGroupId}

# ─── Сервер ──────────────────────────────────────────────────
SERVER_PORT=${envConfig.serverPort}
COURSE_IMAGES_PATH=./course_images
`;

  const sqlSetup = `sudo -u postgres psql -c "CREATE USER lbt_user WITH PASSWORD 'lbt_password';"
sudo -u postgres psql -c "CREATE DATABASE telegram_learning_bot OWNER lbt_user;"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE telegram_learning_bot TO lbt_user;"`;

  return (
    <div className="space-y-4">
      <div className="lbt-card space-y-3">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="terminal" color="cyan" size={15} />
          Локальный запуск на ПК (run_local.sh)
        </span>
        <p className="text-xs text-[#8b94a8] leading-relaxed">
          Скрипт <code className="text-[#4fc3f7]">run_local.sh</code> проверяет PostgreSQL, собирает фронтенд в{' '}
          <code className="text-[#e8ecf3]">dist/</code> и запускает Spring Boot на порту{' '}
          <code className="text-[#e8ecf3]">8080</code>.
        </p>

        <div className="svc-card space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#e8ecf3]">1. Разовая настройка PostgreSQL</span>
            <button type="button" className="lbt-btn text-xs min-h-[30px] py-1 px-2.5" onClick={() => copyText(sqlSetup, 'SQL команды')}>
              Копировать SQL
            </button>
          </div>
          <pre className="code-block">{sqlSetup}</pre>
        </div>

        <div className="svc-card space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#e8ecf3]">2. Команда запуска</span>
            <button
              type="button"
              className="lbt-btn primary text-xs min-h-[30px] py-1 px-2.5"
              onClick={() => copyText('git pull && ./run_local.sh', 'Команда запуска')}
            >
              Копировать
            </button>
          </div>
          <pre className="code-block">git pull && ./run_local.sh</pre>
        </div>
      </div>

      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="lbt-card-title mb-0">
            <NeonIcon name="settings" color="purple" size={15} />
            Интерактивный генератор .env конфигурации
          </span>
          <button type="button" className="lbt-btn primary text-xs" onClick={() => copyText(generatedEnv, 'Файл .env')}>
            Скопировать .env
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[rgba(26,32,44,0.6)] rounded-lg border border-[rgba(255,255,255,0.06)] space-y-3">
              <div className="text-[11px] font-semibold text-[#4fc3f7] uppercase tracking-wider">
                Авторизация и Режим тестирования
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#8b94a8] mb-1">TESTING_MODE</label>
                  <select
                    className="lbt-select"
                    value={envConfig.testingMode}
                    onChange={(e) => setEnvConfig({ ...envConfig, testingMode: e.target.value })}
                  >
                    <option value="true">true (1-клик вход)</option>
                    <option value="false">false (боевой режим)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">ADMIN_TELEGRAM_ID</label>
                  <input
                    className="lbt-input font-mono"
                    value={envConfig.adminId}
                    onChange={(e) => setEnvConfig({ ...envConfig, adminId: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#8b94a8] mb-1">ADMIN_VK_ID (числовой VK ID)</label>
                  <input
                    className="lbt-input font-mono"
                    placeholder="123456789"
                    value={envConfig.adminVkId}
                    onChange={(e) => setEnvConfig({ ...envConfig, adminVkId: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">APP_PORTAL_URL</label>
                  <input
                    className="lbt-input font-mono"
                    placeholder="https://example.com"
                    value={envConfig.portalUrl}
                    onChange={(e) => setEnvConfig({ ...envConfig, portalUrl: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#8b94a8] mb-1">TELEGRAM_BOT_TOKEN</label>
                  <input
                    className="lbt-input font-mono"
                    value={envConfig.telegramToken}
                    onChange={(e) => setEnvConfig({ ...envConfig, telegramToken: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">TELEGRAM_BOT_USERNAME</label>
                  <input
                    className="lbt-input font-mono"
                    placeholder="my_learning_bot"
                    value={envConfig.telegramBotUsername}
                    onChange={(e) => setEnvConfig({ ...envConfig, telegramBotUsername: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="p-3 bg-[rgba(26,32,44,0.6)] rounded-lg border border-[rgba(255,255,255,0.06)] space-y-3">
              <div className="text-[11px] font-semibold text-[#b388ff] uppercase tracking-wider">
                Облачные хранилища (Яндекс.Диск и Google Drive)
              </div>
              <div>
                <label className="block text-[#8b94a8] mb-1">CLOUD_STORAGE_FOLDER (структура каталогов)</label>
                <input
                  className="lbt-input font-mono"
                  value={envConfig.cloudStorageFolder}
                  onChange={(e) => setEnvConfig({ ...envConfig, cloudStorageFolder: e.target.value })}
                />
                <span className="text-[10px] text-[#8b94a8] mt-0.5 block">
                  Будет создано: &quot;Файлы/Приложения/LBT&quot; на Яндекс.Диске и &quot;Мой диск/Приложения/LBT&quot; в Google Drive
                </span>
              </div>
              <div>
                <label className="block text-[#8b94a8] mb-1">YANDEX_DISK_TOKEN (oauth.yandex.ru)</label>
                <input
                  className="lbt-input font-mono"
                  placeholder="y0_AgAAAA..."
                  value={envConfig.yandexDiskToken}
                  onChange={(e) => setEnvConfig({ ...envConfig, yandexDiskToken: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="block text-[#8b94a8] mb-1">GOOGLE_DRIVE_CLIENTID</label>
                  <input
                    className="lbt-input font-mono"
                    placeholder="xxxx.apps.googleusercontent.com"
                    value={envConfig.googleDriveClientId}
                    onChange={(e) => setEnvConfig({ ...envConfig, googleDriveClientId: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">GOOGLE_DRIVE_SECRETID</label>
                  <input
                    className="lbt-input font-mono"
                    type="password"
                    placeholder="GOCSPX-xxxx"
                    value={envConfig.googleDriveSecretId}
                    onChange={(e) => setEnvConfig({ ...envConfig, googleDriveSecretId: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">GOOGLE_DRIVE_REFRESH_TOKEN</label>
                  <input
                    className="lbt-input font-mono"
                    placeholder="1//04xxxx..."
                    value={envConfig.googleDriveRefreshToken}
                    onChange={(e) => setEnvConfig({ ...envConfig, googleDriveRefreshToken: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="p-3 bg-[rgba(26,32,44,0.6)] rounded-lg border border-[rgba(255,255,255,0.06)] space-y-3">
              <div className="text-[11px] font-semibold text-[#8b94a8] uppercase tracking-wider">
                База данных PostgreSQL и Сервер
              </div>
              <div>
                <label className="block text-[#8b94a8] mb-1">DB_URL</label>
                <input
                  className="lbt-input font-mono"
                  value={envConfig.dbUrl}
                  onChange={(e) => setEnvConfig({ ...envConfig, dbUrl: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#8b94a8] mb-1">DB_USERNAME</label>
                  <input
                    className="lbt-input font-mono"
                    value={envConfig.dbUser}
                    onChange={(e) => setEnvConfig({ ...envConfig, dbUser: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">DB_PASSWORD</label>
                  <input
                    type="password"
                    className="lbt-input font-mono"
                    value={envConfig.dbPassword}
                    onChange={(e) => setEnvConfig({ ...envConfig, dbPassword: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#8b94a8] mb-1">SERVER_PORT</label>
                  <input
                    className="lbt-input font-mono"
                    value={envConfig.serverPort}
                    onChange={(e) => setEnvConfig({ ...envConfig, serverPort: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[#8b94a8] mb-1">VK_BOT_ENABLED</label>
                  <select
                    className="lbt-select"
                    value={envConfig.vkEnabled}
                    onChange={(e) => setEnvConfig({ ...envConfig, vkEnabled: e.target.value })}
                  >
                    <option value="false">false</option>
                    <option value="true">true</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col">
            <span className="text-[11px] font-semibold text-[#8b94a8] uppercase tracking-wider mb-2">
              Итоговый .env файл
            </span>
            <pre className="code-block flex-1 overflow-auto">{generatedEnv}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
