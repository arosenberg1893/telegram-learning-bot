import React, { useState } from 'react';
import { NeonIcon } from './NeonIcon';

interface RunnerTabProps {
  onNotify: (msg: string) => void;
}

export function RunnerTab({ onNotify }: RunnerTabProps) {
  const [envConfig, setEnvConfig] = useState({
    telegramToken: '1234567890:ABCdefGHIjklMNOpqrsTUVwxyz',
    adminId: '987654321',
    webAdminPassword: '',
    dbUrl: 'jdbc:postgresql://localhost:5432/telegram_learning_bot',
    dbUser: 'lbt_user',
    dbPassword: 'lbt_password',
    hibernateAuto: 'update',
    flywayEnabled: 'false',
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

# ─── Веб-администратор ─────────────────────────────────────
WEB_ADMIN_PASSWORD=${envConfig.webAdminPassword}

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
          Скрипт <code className="text-[#4fc3f7]">run_local.sh</code> проверяет PostgreSQL, автоматически собирает
          веб-интерфейс в <code className="text-[#e8ecf3]">dist/</code> и запускает Spring Boot на порту{' '}
          <code className="text-[#e8ecf3]">8080</code>.
        </p>

        <div className="svc-card space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#e8ecf3]">1. Разовая настройка PostgreSQL</span>
            <button type="button" className="lbt-btn text-xs min-h-[30px] py-1 px-2.5" onClick={() => copyText(sqlSetup, 'SQL команды')}>
              Копировать SQL
            </button>
          </div>
          <pre className="code-block">{sqlSetup}</pre>
        </div>

        <div className="svc-card space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#e8ecf3]">2. Сборка тестов и запуск</span>
            <button
              type="button"
              className="lbt-btn primary text-xs min-h-[30px] py-1 px-2.5"
              onClick={() => copyText('git pull && ./mvnw test && chmod +x run_local.sh && ./run_local.sh', 'Команда запуска')}
            >
              Копировать
            </button>
          </div>
          <pre className="code-block">git pull && ./mvnw test && chmod +x run_local.sh && ./run_local.sh</pre>
        </div>
      </div>

      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="lbt-card-title mb-0">
            <NeonIcon name="settings" color="purple" size={15} />
            Генератор .env конфигурации
          </span>
          <button type="button" className="lbt-btn primary text-xs" onClick={() => copyText(generatedEnv, 'Файл .env')}>
            Скопировать .env
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-[#8b94a8] mb-1">TELEGRAM_BOT_TOKEN</label>
              <input
                className="lbt-input font-mono"
                value={envConfig.telegramToken}
                onChange={(e) => setEnvConfig({ ...envConfig, telegramToken: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#8b94a8] mb-1">ADMIN_TELEGRAM_ID</label>
                <input
                  className="lbt-input font-mono"
                  value={envConfig.adminId}
                  onChange={(e) => setEnvConfig({ ...envConfig, adminId: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[#8b94a8] mb-1">WEB_ADMIN_PASSWORD</label>
                <input
                  type="password"
                  className="lbt-input font-mono"
                  placeholder="Опционально"
                  value={envConfig.webAdminPassword}
                  onChange={(e) => setEnvConfig({ ...envConfig, webAdminPassword: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-[#8b94a8] mb-1">DB_URL</label>
              <input
                className="lbt-input font-mono"
                value={envConfig.dbUrl}
                onChange={(e) => setEnvConfig({ ...envConfig, dbUrl: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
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
            <div className="grid grid-cols-2 gap-2">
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
              <div>
                <label className="block text-[#8b94a8] mb-1">SERVER_PORT</label>
                <input
                  className="lbt-input font-mono"
                  value={envConfig.serverPort}
                  onChange={(e) => setEnvConfig({ ...envConfig, serverPort: e.target.value })}
                />
              </div>
            </div>
          </div>

          <pre className="code-block">{generatedEnv}</pre>
        </div>
      </div>
    </div>
  );
}
