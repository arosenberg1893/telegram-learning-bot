#!/usr/bin/env bash
set -euo pipefail

mkdir -p "${COURSE_IMAGES_PATH:-./course_images}"
mkdir -p ./logs

# Render.com (и другие PaaS) часто передают подключение в DATABASE_URL формата
# postgres://user:password@host:port/dbname или postgresql://...
# Конвертируем его в DB_URL / DB_USERNAME / DB_PASSWORD для Spring Boot и pg_dump.
if [ -z "${DB_URL:-}" ] && [ -n "${DATABASE_URL:-}" ]; then
    raw_url="${DATABASE_URL#postgres://}"
    raw_url="${raw_url#postgresql://}"

    rest="${raw_url##*@}"
    if [ "$rest" != "$raw_url" ]; then
        creds="${raw_url%"@$rest"}"
        if [ -z "${DB_USERNAME:-}" ]; then
            export DB_USERNAME="${creds%%:*}"
        fi
        if [ -z "${DB_PASSWORD:-}" ]; then
            export DB_PASSWORD="${creds#*:}"
        fi
    fi

    host_and_path="$rest"
    host_port="${host_and_path%%/*}"
    path_and_query="${host_and_path#*/}"

    if [ "${path_and_query#*\?}" = "$path_and_query" ] && [[ "$host_port" == *.render.com* ]]; then
        export DB_URL="jdbc:postgresql://${host_port}/${path_and_query}?sslmode=require"
    else
        export DB_URL="jdbc:postgresql://${host_port}/${path_and_query}"
    fi
fi

exec java ${JAVA_OPTS:--XX:MaxRAMPercentage=75.0} -jar /app/app.jar
