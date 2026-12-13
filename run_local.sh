#!/usr/bin/env bash
# ==============================================================================
# Локальный запуск Telegram Learning Bot БЕЗ Docker.
# Поддерживает автоматическую проверку/запуск PostgreSQL, ротацию логов,
# сборку через Maven (./mvnw или mvn) и плавную остановку по Ctrl+C.
# ==============================================================================
set -e

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

AUTO_PULL="${AUTO_PULL:-0}"

# 1. Загрузка переменных окружения
if [ -f .env ]; then
    set -a
    # shellcheck disable=SC1091
    . ./.env
    set +a
    echo "✅ Загружен файл настроек: .env"
elif [ -f .env.example ]; then
    echo "⚠️  .env не найден. Создаём .env из .env.example с безопасными локальными дефолтами..."
    cp .env.example .env
    set -a
    # shellcheck disable=SC1091
    . ./.env
    set +a
    echo "ℹ️  Файл .env создан. Вы можете настроить в нём TELEGRAM_BOT_TOKEN и другие параметры."
else
    echo "⚠️  .env не найден — будут использованы настройки по умолчанию."
fi

# Дефолтные значения параметров, если они не заданы в .env
DB_URL="${DB_URL:-jdbc:postgresql://localhost:5432/telegram_learning_bot}"
DB_USERNAME="${DB_USERNAME:-lbt_user}"
DB_PASSWORD="${DB_PASSWORD:-lbt_password}"
SERVER_PORT="${SERVER_PORT:-8080}"
HIBERNATE_DDL_AUTO="${HIBERNATE_DDL_AUTO:-update}"
FLYWAY_ENABLED="${FLYWAY_ENABLED:-false}"
COURSE_IMAGES_PATH="${COURSE_IMAGES_PATH:-./course_images}"

# 2. Ротация логов (сохраняем до 7 предыдущих файлов)
rotate_logs() {
    local target_dir="$1"
    [ -d "$target_dir" ] || return 0
    local archive_dir="$target_dir/archive"
    mkdir -p "$archive_dir"
    local timestamp
    timestamp=$(date '+%Y-%m-%d_%H-%M-%S')
    shopt -s nullglob
    local logfiles=("$target_dir"/*.log)
    shopt -u nullglob
    local f
    for f in "${logfiles[@]}"; do
        [ -f "$f" ] || continue
        mv "$f" "$archive_dir/$(basename "$f" .log)-${timestamp}.log"
        echo "[Логи] $(basename "$f") → archive/"
    done
    local archives
    archives=($(ls -1t "$archive_dir"/*.log 2>/dev/null || true))
    if [ "${#archives[@]}" -gt 7 ]; then
        local i
        for ((i=7; i<${#archives[@]}; i++)); do
            rm -f "${archives[$i]}"
        done
    fi
}

# 3. Проверка установленных утилит
for cmd in java git; do
    command -v "$cmd" >/dev/null || { echo "❌ '$cmd' не найден в PATH. Установите его перед запуском."; exit 1; }
done

# Проверка версии Java (Spring Boot 4 / Java 21)
get_java_major() {
    "$1" -version 2>&1 | awk -F '"' '/version/ {print $2}' | awk -F '.' '{print $1}'
}

JAVA_BIN="$(command -v java)"
JAVA_MAJOR=$(get_java_major "$JAVA_BIN")
if [ -n "$JAVA_MAJOR" ] && [ "$JAVA_MAJOR" -lt 21 ]; then
    FOUND_JDK21=""
    for jvm_dir in /usr/lib/jvm/java-21* /usr/lib/jvm/temurin-21* /usr/lib/jvm/*21* /usr/lib/jvm/java-22* /usr/lib/jvm/java-23* /usr/lib/jvm/java-24* /usr/lib/jvm/java-25*; do
        if [ -x "$jvm_dir/bin/java" ] && [ -x "$jvm_dir/bin/javac" ]; then
            FOUND_JDK21="$jvm_dir"
            break
        fi
    done
    if [ -n "$FOUND_JDK21" ]; then
        export JAVA_HOME="$FOUND_JDK21"
        export PATH="$JAVA_HOME/bin:$PATH"
        echo "✅ Автоматически выбрана Java 21+: $JAVA_HOME"
    else
        echo "❌ Обнаружена Java $JAVA_MAJOR, но проекту требуется JDK 21 или выше."
        echo "   Установите на Fedora: sudo dnf install -y java-21-openjdk-devel"
        echo "   Или на Ubuntu/Debian: sudo apt-get install -y openjdk-21-jdk"
        exit 1
    fi
fi

# Определение команды Maven (предпочитаем ./mvnw, затем системный mvn)
MVN_CMD=""
if [ -f "./mvnw" ]; then
    chmod +x "./mvnw"
    MVN_CMD="./mvnw"
elif command -v mvn >/dev/null; then
    MVN_CMD="mvn"
else
    echo "❌ Не найден ни ./mvnw (Maven Wrapper), ни mvn (системный Maven)."
    echo "   Установите Maven (sudo dnf install maven или sudo apt-get install maven)."
    exit 1
fi

# 4. Проверка и запуск PostgreSQL
if ! command -v pg_isready >/dev/null; then
    cat <<'SETUP'
❌ PostgreSQL не установлен (нет утилиты pg_isready).
Выполните разовую установку и настройку базы данных:

--- Для Fedora / RHEL / CentOS ---
   sudo dnf install -y postgresql-server postgresql-contrib
   sudo postgresql-setup --initdb
   sudo systemctl enable --now postgresql
   sudo -u postgres psql -c "CREATE USER lbt_user WITH PASSWORD 'lbt_password';"
   sudo -u postgres psql -c "CREATE DATABASE telegram_learning_bot OWNER lbt_user;"
   sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE telegram_learning_bot TO lbt_user;"

--- Для Ubuntu / Debian ---
   sudo apt-get install -y postgresql postgresql-contrib
   sudo systemctl enable --now postgresql
   sudo -u postgres psql -c "CREATE USER lbt_user WITH PASSWORD 'lbt_password';"
   sudo -u postgres psql -c "CREATE DATABASE telegram_learning_bot OWNER lbt_user;"
   sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE telegram_learning_bot TO lbt_user;"
SETUP
    exit 1
fi

PG_STARTED_BY_US=0
if ! pg_isready -q 2>/dev/null; then
    echo "=== PostgreSQL не запущен, пробуем стартовать через systemctl ==="
    for unit in postgresql postgresql-18 postgresql-17 postgresql-16; do
        if systemctl list-unit-files --type=service 2>/dev/null | grep -q "^${unit}.service"; then
            echo "  sudo systemctl start $unit"
            sudo systemctl start "$unit"
            PG_STARTED_BY_US=1
            break
        fi
    done
    for i in {1..30}; do
        pg_isready -q 2>/dev/null && break
        sleep 0.5
    done
fi

pg_isready || { echo "❌ PostgreSQL не отвечает на localhost:5432"; exit 1; }
echo "✅ PostgreSQL сервис активен"

# Извлекаем параметры БД из DB_URL для проверки подключения
DB_HOST=$(printf '%s' "$DB_URL" | sed -nE 's#jdbc:postgresql://([^:/]+).*#\1#p')
DB_PORT=$(printf '%s' "$DB_URL" | sed -nE 's#jdbc:postgresql://[^:/]+:([0-9]+)/.*#\1#p')
DB_NAME=$(printf '%s' "$DB_URL" | sed -nE 's#jdbc:postgresql://[^/]+/([^?]+).*#\1#p')
DB_HOST=${DB_HOST:-127.0.0.1}
DB_PORT=${DB_PORT:-5432}
DB_NAME=${DB_NAME:-telegram_learning_bot}

# Проверка авторизации в PostgreSQL
if command -v psql >/dev/null; then
    if ! PGPASSWORD="$DB_PASSWORD" PGCONNECT_TIMEOUT=3 psql \
            -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USERNAME" -d "$DB_NAME" \
            -c 'SELECT 1' >/dev/null 2>&1; then
        cat <<EOF
⚠️  Не удалось подключиться к базе '$DB_NAME' на $DB_HOST:$DB_PORT пользователем '$DB_USERNAME'.

Возможные причины:
1. База данных или пользователь ещё не созданы. Выполните:
   sudo -u postgres psql -c "CREATE USER $DB_USERNAME WITH PASSWORD '$DB_PASSWORD';"
   sudo -u postgres psql -c "CREATE DATABASE $DB_NAME OWNER $DB_USERNAME;"
   sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USERNAME;"

2. На Fedora pg_hba.conf часто настроен на ident/peer вместо scram-sha-256.
   Для разрешения подключения по паролю:
   sudo sed -i -E 's/^(host[[:space:]]+all[[:space:]]+all[[:space:]]+127\\.0\\.0\\.1\\/32[[:space:]]+).*/\\1scram-sha-256/' /var/lib/pgsql/data/pg_hba.conf
   sudo sed -i -E 's/^(host[[:space:]]+all[[:space:]]+all[[:space:]]+::1\\/128[[:space:]]+).*/\\1scram-sha-256/' /var/lib/pgsql/data/pg_hba.conf
   sudo systemctl reload postgresql
EOF
        exit 1
    fi
    echo "✅ Подключение к базе $DB_NAME подтверждено"
fi

# Проверка наличия pg_dump и pg_restore (нужны боту для сервиса бэкапов)
if ! command -v pg_dump >/dev/null || ! command -v pg_restore >/dev/null; then
    echo "ℹ️  Примечание: утилиты pg_dump / pg_restore не найдены. Создание резервных копий через админку бота может быть недоступно."
fi

# 5. Git pull (если включено и есть репозиторий)
if [ "$AUTO_PULL" = "1" ] && git rev-parse --git-dir >/dev/null 2>&1; then
    BRANCH=$(git branch --show-current || echo "")
    if [ -n "$BRANCH" ]; then
        echo "=== Синхронизация с веткой $BRANCH ==="
        git fetch origin "$BRANCH" >/dev/null 2>&1 || true
        LOCAL=$(git rev-parse HEAD 2>/dev/null || echo "")
        REMOTE=$(git rev-parse "origin/$BRANCH" 2>/dev/null || echo "")
        if [ -n "$REMOTE" ] && [ "$LOCAL" != "$REMOTE" ]; then
            if git merge-base --is-ancestor HEAD "origin/$BRANCH" 2>/dev/null; then
                git reset --hard "origin/$BRANCH"
                echo "✅ Ветка обновлена до origin/$BRANCH"
            else
                echo "⚠️  Локальные коммиты отличаются от origin/$BRANCH — git reset пропущен."
            fi
        fi
    fi
fi

# 6. Подготовка директорий хранения
mkdir -p "$COURSE_IMAGES_PATH"
mkdir -p "$PROJECT_DIR/logs"
rotate_logs "$PROJECT_DIR/logs"

# 7. Сборка проекта через Maven
JAR=$(ls "$PROJECT_DIR"/target/*.jar 2>/dev/null | grep -v '\.original' | head -n 1 || true)
NEED_BUILD=0
if [ -z "$JAR" ] || [ ! -f "$JAR" ]; then
    NEED_BUILD=1
elif [ -n "$(find "$PROJECT_DIR/src" "$PROJECT_DIR/pom.xml" -type f -newer "$JAR" 2>/dev/null | head -n 1)" ]; then
    NEED_BUILD=1
fi

if [ "$NEED_BUILD" = "1" ]; then
    echo "=== Сборка проекта: $MVN_CMD clean package -DskipTests ==="
    $MVN_CMD clean package -DskipTests
fi

JAR=$(ls "$PROJECT_DIR"/target/*.jar 2>/dev/null | grep -v '\.original' | head -n 1 || true)
[ -f "$JAR" ] || { echo "❌ Исполняемый jar не найден в target/ после сборки"; exit 1; }
echo "✅ Собранный Jar: $(basename "$JAR")"

# 7.1. Сборка веб-фронтенда в dist/ (если установлен npm)
if [ -f "$PROJECT_DIR/package.json" ] && command -v npm >/dev/null; then
    if [ ! -d "$PROJECT_DIR/node_modules" ] || [ ! -f "$PROJECT_DIR/node_modules/.package-lock.json" ] || [ "$PROJECT_DIR/package.json" -nt "$PROJECT_DIR/node_modules/.package-lock.json" ]; then
        echo "=== Установка npm-зависимостей фронтенда ==="
        npm install --no-audit --no-fund
    fi
    NEED_WEB_BUILD=0
    if [ ! -f "$PROJECT_DIR/dist/index.html" ]; then
        NEED_WEB_BUILD=1
    elif [ -n "$(find "$PROJECT_DIR/client" "$PROJECT_DIR/index.html" "$PROJECT_DIR/package.json" -type f -newer "$PROJECT_DIR/dist/index.html" 2>/dev/null | head -n 1)" ]; then
        NEED_WEB_BUILD=1
    fi
    if [ "$NEED_WEB_BUILD" = "1" ]; then
        echo "=== Сборка веб-интерфейса (npm run build) ==="
        npm run build
    fi
fi

# 8. Проверка токена бота
if [ -z "$TELEGRAM_BOT_TOKEN" ] || [ "$TELEGRAM_BOT_TOKEN" = "1234567890:ABCdefGHIjklMNOpqrsTUVwxyz" ]; then
    echo ""
    echo "⚠️  ВНИМАНИЕ: TELEGRAM_BOT_TOKEN не задан или содержит шаблонный токен."
    echo "   Приложение запустится и подключится к БД, но обновления от пользователей Telegram приниматься не будут."
    echo "   Чтобы бот отвечал в Telegram, укажите реальный токен в файле .env."
    echo ""
fi

# 9. Запуск приложения
LOG_FILE="$PROJECT_DIR/logs/backend.log"

echo "=========================================================="
echo ">>> Telegram Learning Bot запускается"
echo ">>> Веб-портал:    http://localhost:$SERVER_PORT"
echo ">>> База данных:   $DB_URL"
echo ">>> Файл логов:    $LOG_FILE"
echo ">>> Смотреть логи: tail -f $LOG_FILE"
echo ">>> Остановка:     Ctrl+C"
if [ "${PG_STARTED_BY_US:-0}" = "1" ]; then
    echo ">>> PostgreSQL запущен этим скриптом — будет остановлен по Ctrl+C"
else
    echo ">>> PostgreSQL работал до запуска — останется активным после остановки"
fi
echo "=========================================================="
echo ""

java -Xmx512m -jar "$JAR" \
    --server.port="$SERVER_PORT" \
    --spring.datasource.url="$DB_URL" \
    --spring.datasource.username="$DB_USERNAME" \
    --spring.datasource.password="$DB_PASSWORD" \
    --spring.jpa.hibernate.ddl-auto="$HIBERNATE_DDL_AUTO" \
    --spring.flyway.enabled="$FLYWAY_ENABLED" \
    --course.images.storage.path="$COURSE_IMAGES_PATH" \
    --logging.file.name="$LOG_FILE" &
APP_PID=$!

cleanup() {
    echo ""
    echo "Останавливаем приложение (PID $APP_PID)..."
    kill "${APP_PID:-}" 2>/dev/null || true
    wait "${APP_PID:-}" 2>/dev/null || true
    echo "Приложение остановлено."

    if [ "${PG_STARTED_BY_US:-0}" = "1" ]; then
        echo "Останавливаем PostgreSQL..."
        if sudo -n systemctl stop postgresql 2>/dev/null; then
            echo "PostgreSQL остановлен."
        else
            echo "ℹ️  Для остановки PostgreSQL вручную выполните: sudo systemctl stop postgresql"
        fi
    fi
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# 10. Ожидание успешного старта Spring Boot
STARTED=0
for i in $(seq 1 120); do
    if ! kill -0 "$APP_PID" 2>/dev/null; then
        echo ""
        echo "❌ Приложение завершилось с ошибкой. Последние 60 строк лога:"
        echo "----------------------------------------------------------"
        tail -n 60 "$LOG_FILE" 2>/dev/null || echo "(лог ещё не записан)"
        echo "----------------------------------------------------------"
        wait "$APP_PID" 2>/dev/null || true
        exit 1
    fi
    if grep -q "Started TelegramLearningBotApplication" "$LOG_FILE" 2>/dev/null; then
        STARTED=1
        break
    fi
    sleep 0.5
done

if [ "$STARTED" = "1" ]; then
    echo "✅ Приложение успешно запущено!"
    echo "   Telegram Learning Bot готов к работе."
    echo "   Смотреть логи: tail -f $LOG_FILE"
else
    echo "⚠️  Не дождались строки 'Started TelegramLearningBotApplication' за 60 секунд, но процесс продолжает работать."
    echo "   Проверьте лог: tail -f $LOG_FILE"
fi

wait "$APP_PID"
