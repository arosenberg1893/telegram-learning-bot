import React, { useState } from 'react';
import {
  Terminal,
  Play,
  Database,
  FileCode,
  Copy,
  Check,
  Server,
  BookOpen,
  MessageSquare,
  Cpu,
  Layers,
  Settings,
  HardDrive,
  Shield,
  HelpCircle,
  FolderGit2
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<'quickstart' | 'env' | 'script' | 'architecture' | 'database' | 'simulator'>('quickstart');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Состояние генератора .env
  const [envConfig, setEnvConfig] = useState({
    telegramToken: '1234567890:ABCdefGHIjklMNOpqrsTUVwxyz',
    adminId: '987654321',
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

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const generatedEnvContent = `# ─── Telegram Bot ───────────────────────────────────────────
TELEGRAM_BOT_TOKEN=${envConfig.telegramToken}
ADMIN_TELEGRAM_ID=${envConfig.adminId}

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Шапка */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-50 px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-xl shadow-lg shadow-blue-500/20 text-white">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">Telegram Learning Bot</h1>
                <span className="px-2 py-0.5 text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full">
                  Java 21 • Spring Boot 4
                </span>
              </div>
              <p className="text-xs text-slate-400">Центр локального запуска, настройки окружения и архитектуры проекта</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <a
              href="#commands"
              onClick={() => setActiveTab('quickstart')}
              className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Команды запуска
            </a>
          </div>
        </div>

        {/* Навигация */}
        <nav className="max-w-7xl mx-auto mt-4 flex space-x-1 border-t border-slate-800/80 pt-3 overflow-x-auto text-sm">
          {[
            { id: 'quickstart', label: '🚀 Быстрый старт', icon: Terminal },
            { id: 'env', label: '⚙️ Настройка .env', icon: Settings },
            { id: 'script', label: '📜 Скрипт run_local.sh', icon: FileCode },
            { id: 'architecture', label: '🏛️ Архитектура бота', icon: Cpu },
            { id: 'database', label: '🗄️ База данных (JPA)', icon: Database },
            { id: 'simulator', label: '📱 Симулятор диалога', icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Основной контент */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">

        {/* Вкладка 1: Быстрый старт */}
        {activeTab === 'quickstart' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-blue-900/30 via-slate-900 to-indigo-900/30 border border-blue-800/40 rounded-2xl p-6">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Play className="w-5 h-5 text-blue-400" />
                Инструкция по локальному запуску на ПК
              </h2>
              <p className="text-slate-300 text-sm mt-1">
                Для проекта подготовлен скрипт <code className="text-blue-300 font-mono bg-blue-950/60 px-1.5 py-0.5 rounded">run_local.sh</code>, аналогичный вашему скрипту для SynMath, но адаптированный под Maven, Java 21, PostgreSQL и Spring Boot приложение бота.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Шаг 1 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-400">Шаг 1</span>
                    <span className="text-xs text-slate-400">Git</span>
                  </div>
                  <h3 className="text-base font-semibold text-white mb-2">Скачать или обновить код с GitHub</h3>
                  <p className="text-slate-400 text-xs mb-3">
                    Если репозиторий ещё не склонирован, клонируем его. Если уже есть папка на ПК — переходим в неё и обновляем ветку:
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-emerald-400 relative group">
                    <pre className="whitespace-pre-wrap"># Если проект ещё не склонирован:
git clone &lt;URL_ВАШЕГО_РЕПОЗИТОРИЯ&gt;
cd telegram-learning-bot

# Если проект уже на ПК, просто обновите:
git pull</pre>
                  </div>
                </div>
                <button
                  onClick={() => handleCopy("git pull", "git-pull")}
                  className="mt-4 flex items-center justify-center gap-2 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg transition"
                >
                  {copiedKey === 'git-pull' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'git-pull' ? 'Скопировано!' : 'Скопировать git pull'}
                </button>
              </div>

              {/* Шаг 2 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-400">Шаг 2</span>
                    <span className="text-xs text-slate-400">Разовая подготовка БД</span>
                  </div>
                  <h3 className="text-base font-semibold text-white mb-2">Создание базы в PostgreSQL</h3>
                  <p className="text-slate-400 text-xs mb-3">
                    Создайте пользователя <code className="text-amber-300">lbt_user</code> и базу <code className="text-amber-300">telegram_learning_bot</code>:
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-amber-300 relative group">
                    <pre className="whitespace-pre-wrap">sudo -u postgres psql -c "CREATE USER lbt_user WITH PASSWORD 'lbt_password';"
sudo -u postgres psql -c "CREATE DATABASE telegram_learning_bot OWNER lbt_user;"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE telegram_learning_bot TO lbt_user;"</pre>
                  </div>
                </div>
                <button
                  onClick={() => handleCopy(
                    "sudo -u postgres psql -c \"CREATE USER lbt_user WITH PASSWORD 'lbt_password';\"\nsudo -u postgres psql -c \"CREATE DATABASE telegram_learning_bot OWNER lbt_user;\"\nsudo -u postgres psql -c \"GRANT ALL PRIVILEGES ON DATABASE telegram_learning_bot TO lbt_user;\"",
                    "sql-setup"
                  )}
                  className="mt-4 flex items-center justify-center gap-2 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg transition"
                >
                  {copiedKey === 'sql-setup' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'sql-setup' ? 'Скопировано!' : 'Скопировать команды создания БД'}
                </button>
              </div>

              {/* Шаг 3 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 md:col-span-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Шаг 3</span>
                  <span className="text-xs text-slate-400">Запуск скрипта</span>
                </div>
                <h3 className="text-base font-semibold text-white mb-2">Сделать скрипт исполняемым и запустить</h3>
                <p className="text-slate-400 text-xs mb-3">
                  Скрипт автоматически проверит PostgreSQL, скомпилирует проект через Maven (<code className="text-slate-200">./mvnw</code> или <code className="text-slate-200">mvn</code>), создаст нужные папки, запустит Spring Boot и настроит ротацию логов:
                </p>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-sm text-emerald-400 flex items-center justify-between">
                  <code>chmod +x run_local.sh && ./run_local.sh</code>
                  <button
                    onClick={() => handleCopy("chmod +x run_local.sh && ./run_local.sh", "run-cmd")}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs transition"
                  >
                    {copiedKey === 'run-cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'run-cmd' ? 'Скопировано' : 'Скопировать'}
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg">
                    <span className="font-semibold text-slate-200 block mb-1">🔍 Что делает скрипт:</span>
                    <ul className="text-slate-400 space-y-1 list-disc list-inside">
                      <li>Ищет <code className="text-slate-300">.env</code> или копирует <code className="text-slate-300">.env.example</code></li>
                      <li>Проверяет статус PostgreSQL и запускает при необходимости</li>
                      <li>Проверяет доступность <code className="text-slate-300">psql</code> и авторизацию</li>
                    </ul>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg">
                    <span className="font-semibold text-slate-200 block mb-1">⚙️ Сборка и логи:</span>
                    <ul className="text-slate-400 space-y-1 list-disc list-inside">
                      <li>Собирает jar через <code className="text-slate-300">./mvnw clean package</code></li>
                      <li>Ротирует логи в <code className="text-slate-300">logs/archive/</code> (до 7 копий)</li>
                      <li>Пишет свежий лог в <code className="text-slate-300">logs/backend.log</code></li>
                    </ul>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg">
                    <span className="font-semibold text-slate-200 block mb-1">🛑 Корректный выход:</span>
                    <ul className="text-slate-400 space-y-1 list-disc list-inside">
                      <li>Ждёт старта <code className="text-slate-300">TelegramLearningBotApplication</code></li>
                      <li>По нажатию <code className="text-slate-300">Ctrl+C</code> плавно гасит Spring Boot</li>
                      <li>Освобождает память и останавливает PostgreSQL (если сам запустил)</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Вкладка 2: Настройка .env */}
        {activeTab === 'env' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Генератор и редактор .env</h2>
                <p className="text-xs text-slate-400">Настройте токены и параметры подключения к БД, затем скопируйте результат в локальный файл <code className="text-blue-300">.env</code></p>
              </div>
              <button
                onClick={() => handleCopy(generatedEnvContent, "env-content")}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-lg transition"
              >
                {copiedKey === 'env-content' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedKey === 'env-content' ? 'Скопировано в буфер!' : 'Скопировать весь .env'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Поля формы */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">TELEGRAM_BOT_TOKEN</label>
                  <input
                    type="text"
                    value={envConfig.telegramToken}
                    onChange={(e) => setEnvConfig({ ...envConfig, telegramToken: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                    placeholder="123456789:ABC..."
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">Получите у @BotFather в Telegram.</span>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">ADMIN_TELEGRAM_ID</label>
                  <input
                    type="text"
                    value={envConfig.adminId}
                    onChange={(e) => setEnvConfig({ ...envConfig, adminId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                    placeholder="123456789"
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">Ваш числовой Telegram ID (узнать можно через @userinfobot).</span>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h4 className="font-semibold text-slate-200 mb-2">Настройки базы данных</h4>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-slate-400 mb-1">DB_URL (JDBC)</label>
                      <input
                        type="text"
                        value={envConfig.dbUrl}
                        onChange={(e) => setEnvConfig({ ...envConfig, dbUrl: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">DB_USERNAME</label>
                        <input
                          type="text"
                          value={envConfig.dbUser}
                          onChange={(e) => setEnvConfig({ ...envConfig, dbUser: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">DB_PASSWORD</label>
                        <input
                          type="text"
                          value={envConfig.dbPassword}
                          onChange={(e) => setEnvConfig({ ...envConfig, dbPassword: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <h4 className="font-semibold text-slate-200 mb-2">Hibernate & Flyway</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">HIBERNATE_DDL_AUTO</label>
                      <select
                        value={envConfig.hibernateAuto}
                        onChange={(e) => setEnvConfig({ ...envConfig, hibernateAuto: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="update">update (создавать таблицы автоматически)</option>
                        <option value="validate">validate</option>
                        <option value="none">none</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">FLYWAY_ENABLED</label>
                      <select
                        value={envConfig.flywayEnabled}
                        onChange={(e) => setEnvConfig({ ...envConfig, flywayEnabled: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="false">false (рекомендуется при пустой db/migration)</option>
                        <option value="true">true</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Превью .env */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono text-slate-400">Файл: .env</span>
                    <span className="text-[11px] text-emerald-400">Готов к копированию</span>
                  </div>
                  <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 font-mono text-xs text-slate-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {generatedEnvContent}
                  </pre>
                </div>
                <div className="mt-4 p-3 bg-blue-950/40 border border-blue-900/50 rounded-lg text-xs text-blue-300">
                  💡 Сохраните этот текст в корневую папку репозитория в файл с именем <code>.env</code>. Скрипт <code>run_local.sh</code> автоматически считает все переменные.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Вкладка 3: Просмотр скрипта run_local.sh */}
        {activeTab === 'script' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Файл run_local.sh</h2>
                <p className="text-xs text-slate-400">Создан в корне проекта. Полностью совместим с Linux (Fedora, RHEL, Ubuntu, Debian).</p>
              </div>
              <button
                onClick={() => handleCopy("chmod +x run_local.sh && ./run_local.sh", "copy-script-cmd")}
                className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs transition"
              >
                {copiedKey === 'copy-script-cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'copy-script-cmd' ? 'Скопировано!' : 'Скопировать команду запуска'}
              </button>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800 text-xs text-slate-400">
                <span className="font-mono">run_local.sh (Maven + PostgreSQL + Spring Boot)</span>
                <span>Bash script</span>
              </div>
              <pre className="bg-slate-950 border border-slate-800/80 rounded-lg p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-[600px] whitespace-pre leading-relaxed">
{`#!/usr/bin/env bash
# ==============================================================================
# Локальный запуск Telegram Learning Bot БЕЗ Docker.
# ==============================================================================
set -e

PROJECT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

# 1. Загрузка настроек из .env (или создание из .env.example)
if [ -f .env ]; then
    set -a
    . ./.env
    set +a
    echo "✅ Загружен файл настроек: .env"
elif [ -f .env.example ]; then
    cp .env.example .env
    set -a
    . ./.env
    set +a
fi

# 2. Ротация логов
rotate_logs() { ... }

# 3. Проверка java, git, maven (./mvnw или mvn)
# 4. Проверка и старт PostgreSQL (pg_isready, systemctl start postgresql)
# 5. Сборка через Maven: ./mvnw clean package -DskipTests
# 6. Запуск: java -Xmx512m -jar target/*.jar --server.port=8080 ...
# 7. Ожидание строки "Started TelegramLearningBotApplication"`}
              </pre>
            </div>
          </div>
        )}

        {/* Вкладка 4: Архитектура бота */}
        {activeTab === 'architecture' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-white">Архитектура Spring Boot приложения</h2>
              <p className="text-xs text-slate-400">Модули, обработчики сообщений, интеграции с мессенджерами и сервисы</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Платформы */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center space-x-2 text-blue-400 font-semibold text-sm">
                  <MessageSquare className="w-4 h-4" />
                  <span>Dual Platforming</span>
                </div>
                <p className="text-xs text-slate-400">
                  Абстракция над мессенджерами через интерфейсы <code className="text-slate-300">MessageSender</code>, <code className="text-slate-300">FileDownloader</code>, <code className="text-slate-300">BotKeyboard</code>:
                </p>
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                    <span className="font-semibold text-slate-200">Telegram Bot Poller</span>
                    <p className="text-slate-400 text-[11px] mt-0.5">Pengrad Telegram Bot API, пулинг в виртуальных потоках.</p>
                  </div>
                  <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                    <span className="font-semibold text-slate-200">VK Bot Poller</span>
                    <p className="text-slate-400 text-[11px] mt-0.5">ВК LongPoll через собственный HTTP-клиент (отключаемый).</p>
                  </div>
                </div>
              </div>

              {/* Обработчики команд */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center space-x-2 text-purple-400 font-semibold text-sm">
                  <Cpu className="w-4 h-4" />
                  <span>Хэндлеры команд</span>
                </div>
                <p className="text-xs text-slate-400">
                  Маршрутизация через <code className="text-slate-300">BotDispatcher</code> по состояниям <code className="text-slate-300">BotState</code>:
                </p>
                <div className="space-y-1.5 text-xs">
                  <div className="px-2.5 py-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                    <span className="text-slate-300">AdminCourseHandler</span>
                    <span className="text-purple-400 text-[11px]">Курсы & Импорт</span>
                  </div>
                  <div className="px-2.5 py-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                    <span className="text-slate-300">AdminDatabaseHandler</span>
                    <span className="text-purple-400 text-[11px]">Бэкапы & Режим ТО</span>
                  </div>
                  <div className="px-2.5 py-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                    <span className="text-slate-300">CourseNavigationHandler</span>
                    <span className="text-purple-400 text-[11px]">Дерево курсов</span>
                  </div>
                  <div className="px-2.5 py-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                    <span className="text-slate-300">TestHandler</span>
                    <span className="text-purple-400 text-[11px]">Тестирование</span>
                  </div>
                  <div className="px-2.5 py-1.5 bg-slate-950 rounded border border-slate-800 flex justify-between">
                    <span className="text-slate-300">LinkHandler</span>
                    <span className="text-purple-400 text-[11px]">Связка TG ⇄ VK</span>
                  </div>
                </div>
              </div>

              {/* Сервисы и хранилище */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center space-x-2 text-emerald-400 font-semibold text-sm">
                  <HardDrive className="w-4 h-4" />
                  <span>Сервисы & Хранение</span>
                </div>
                <p className="text-xs text-slate-400">
                  Вспомогательные подсистемы для полноценного образовательного процесса:
                </p>
                <div className="space-y-2 text-xs">
                  <div className="p-2 bg-slate-950 rounded border border-slate-800">
                    <span className="font-semibold text-slate-200">Резервное копирование</span>
                    <p className="text-slate-400 text-[11px]">pg_dump/restore + загрузка на Google Drive и Яндекс.Диск.</p>
                  </div>
                  <div className="p-2 bg-slate-950 rounded border border-slate-800">
                    <span className="font-semibold text-slate-200">Генерация PDF</span>
                    <p className="text-slate-400 text-[11px]">iText7 для формирования конспектов материалов по запросу.</p>
                  </div>
                  <div className="p-2 bg-slate-950 rounded border border-slate-800">
                    <span className="font-semibold text-slate-200">Импорт ZIP/JSON</span>
                    <p className="text-slate-400 text-[11px]">Загрузка курсов с картинками архивами прямо в чате админа.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Вкладка 5: База данных */}
        {activeTab === 'database' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-white">Модель данных (JPA Entities)</h2>
              <p className="text-xs text-slate-400">Схема реляционных сущностей, создаваемая Hibernate в PostgreSQL</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {[
                {
                  title: 'Course (Курс)',
                  color: 'border-blue-500/30',
                  fields: ['id (Long)', 'name (String)', 'description (String)', 'sections (List<Section>)'],
                  desc: 'Корневая сущность образовательного курса.'
                },
                {
                  title: 'Section (Раздел)',
                  color: 'border-blue-500/30',
                  fields: ['id (Long)', 'title (String)', 'orderIndex (Integer)', 'topics (List<Topic>)'],
                  desc: 'Раздел курса, объединяющий связанные темы.'
                },
                {
                  title: 'Topic (Тема)',
                  color: 'border-indigo-500/30',
                  fields: ['id (Long)', 'name (String)', 'blocks (List<Block>)', 'questions (List<Question>)'],
                  desc: 'Учебная тема, содержит конспекты и тесты.'
                },
                {
                  title: 'Block & BlockImage',
                  color: 'border-indigo-500/30',
                  fields: ['id (Long)', 'content (Text)', 'blockType', 'images (List<BlockImage>)'],
                  desc: 'Единица теории (текст, формулы, иллюстрации).'
                },
                {
                  title: 'Question & AnswerOption',
                  color: 'border-purple-500/30',
                  fields: ['id (Long)', 'questionText', 'explanation', 'isCorrect (Boolean)'],
                  desc: 'Вопросы тестирования и варианты ответов.'
                },
                {
                  title: 'UserProgress & UserSession',
                  color: 'border-emerald-500/30',
                  fields: ['userId (Long)', 'platform (TG/VK)', 'currentTopicId', 'completedTopics'],
                  desc: 'Состояние пользователя, текущий шаг и прогресс.'
                },
                {
                  title: 'UserMistake',
                  color: 'border-amber-500/30',
                  fields: ['id (Long)', 'userId', 'questionId', 'mistakeCount', 'lastMistakeAt'],
                  desc: 'Ошибки пользователей для режима работы над ошибками.'
                },
                {
                  title: 'LinkedAccount & LinkCode',
                  color: 'border-sky-500/30',
                  fields: ['telegramUserId', 'vkUserId', 'linkCode', 'expiresAt'],
                  desc: 'Синхронизация прогресса между Telegram и VK.'
                },
                {
                  title: 'AdminUser',
                  color: 'border-rose-500/30',
                  fields: ['userId (Telegram ID, PK)', 'grantedAt (Instant)'],
                  desc: 'Список администраторов с доступом к админ-панели.'
                },
              ].map((ent, idx) => (
                <div key={idx} className={`bg-slate-900 border ${ent.color} rounded-xl p-4 flex flex-col justify-between`}>
                  <div>
                    <h3 className="font-semibold text-slate-100 text-sm mb-1">{ent.title}</h3>
                    <p className="text-slate-400 text-[11px] mb-3">{ent.desc}</p>
                    <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1">
                      {ent.fields.map((f, fi) => (
                        <div key={fi} className="text-slate-300">• {f}</div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Вкладка 6: Симулятор диалога */}
        {activeTab === 'simulator' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div>
              <h2 className="text-lg font-bold text-white text-center">Как бот взаимодействует с пользователем</h2>
              <p className="text-xs text-slate-400 text-center">Интерфейс в мессенджере строится на Inline и Reply клавиатурах</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center font-bold text-xs text-white">
                    LBT
                  </div>
                  <div>
                    <div className="font-semibold text-xs text-white">Learning Bot</div>
                    <div className="text-[10px] text-emerald-400">онлайн • polling active</div>
                  </div>
                </div>
              </div>

              {/* Сообщения */}
              <div className="space-y-3 font-sans text-xs">
                {/* Сообщение бота */}
                <div className="bg-slate-800/80 rounded-2xl rounded-tl-none p-3.5 max-w-[85%] border border-slate-700/50 space-y-2">
                  <p className="font-medium text-slate-100">🎓 Добро пожаловать в образовательный бот!</p>
                  <p className="text-slate-300">Выберите курс для начала обучения или продолжите с того места, где остановились:</p>
                </div>

                {/* Inline клавиатура курса */}
                <div className="grid grid-cols-1 gap-1.5 max-w-[85%]">
                  <button className="py-2 px-3 bg-blue-600/30 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200 rounded-xl text-left font-medium transition">
                    📘 Математический анализ (12 тем)
                  </button>
                  <button className="py-2 px-3 bg-blue-600/30 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200 rounded-xl text-left font-medium transition">
                    📗 Линейная алгебра (8 тем)
                  </button>
                  <button className="py-2 px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 rounded-xl text-left transition">
                    📊 Мой прогресс и статистика
                  </button>
                </div>

                {/* Ответ пользователя */}
                <div className="flex justify-end">
                  <div className="bg-blue-600 rounded-2xl rounded-tr-none p-3 text-white max-w-[80%]">
                    📘 Математический анализ
                  </div>
                </div>

                {/* Ответ бота: карточка темы */}
                <div className="bg-slate-800/80 rounded-2xl rounded-tl-none p-3.5 max-w-[85%] border border-slate-700/50 space-y-2">
                  <p className="font-semibold text-slate-100">Тема 1: Предел числовой последовательности</p>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    Число <code className="bg-slate-900 px-1 py-0.5 rounded text-blue-300">A</code> называется пределом последовательности <code className="bg-slate-900 px-1 py-0.5 rounded text-blue-300">x_n</code>, если для любого <code className="bg-slate-900 px-1 py-0.5 rounded text-blue-300">ε &gt; 0</code> существует такой номер <code className="bg-slate-900 px-1 py-0.5 rounded text-blue-300">N</code>...
                  </p>
                  <div className="pt-2 flex flex-wrap gap-1.5">
                    <span className="py-1 px-2.5 bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 rounded-lg text-[10px]">
                      📝 Пройти проверочный тест
                    </span>
                    <span className="py-1 px-2.5 bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 rounded-lg text-[10px]">
                      📥 Скачать PDF-конспект
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Подвал */}
      <footer className="border-t border-slate-800/80 bg-slate-900/50 py-4 px-6 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Telegram Learning Bot • Spring Boot 4 / Java 21 / PostgreSQL</span>
          <span>Все Java-исходники и конфигурации сохранены в целости</span>
        </div>
      </footer>
    </div>
  );
}
