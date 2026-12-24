import { SHOP } from '../shop'

/** Папка магазина для контейнеров: то, что лежит в /opt/shop и из чего собраны образы api, worker и web. */

const { user, password, name } = SHOP.database
const DB_URL = (host: string) => `postgresql://${user}:${password}@${host}:5432/${name}`

export const DOCKERFILE = `FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER 10001
CMD ["python", "app.py"]
`

/** Чего не должно оказаться внутри образа. */
export const DOCKERIGNORE = `.env
.git
certs
compose.yaml
Dockerfile
__pycache__
`

export const REQUIREMENTS = 'psycopg[binary]==3.2.10\nredis==6.4.0\n'

export const WORKER_PY = (version: string) => `import os
from shop.mail import run

VERSION = "${version}"
DATABASE_URL = os.environ["DATABASE_URL"]

run(DATABASE_URL)
`

/** Свои модули программы: app.py и worker.py берут из них функции. */
export const SHOP_PACKAGE: Record<string, string> = {
  'shop/__init__.py': '',
  'shop/db.py': `import psycopg


def connect(url):
    return psycopg.connect(url, connect_timeout=3)
`,
  'shop/routes.py': `import json


def handle(request, db):
    """Каталог и заказы: что спросили, то и отвечаем."""
    ...
`,
  'shop/mail.py': `import smtplib

from shop.db import connect


def run(url):
    """Ждёт новые заказы и шлёт о них письма."""
    ...
`,
}

/** Настройки nginx внутри образа web: api он находит по имени контейнера. */
export const WEB_CONF = `server {
    listen 80;
    server_name shop.example;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name shop.example;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;

    root /usr/share/nginx/html;
    index index.html;

    location /api/ {
        proxy_pass http://api:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
`

/** Переменные для compose.yaml и для контейнеров. */
export const dotEnv = (dbHost = 'db') => `DB_PASSWORD=${password}
DATABASE_URL=${DB_URL(dbHost)}
`

/** compose.yaml магазина. volume: false - у базы нет своего тома. */
export const composeYaml = ({ version = SHOP.versions.now as string, volume = true } = {}) => `services:
  web:
    image: ${SHOP.registry}/web:${SHOP.versions.now}
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./certs:/etc/nginx/certs:ro
    depends_on:
      - api
    restart: unless-stopped

  api:
    build: .
    image: ${SHOP.registry}/api:${version}
    env_file: .env
    depends_on:
      db:
        condition: service_healthy
      cache:
        condition: service_started
    restart: unless-stopped

  worker:
    image: ${SHOP.registry}/worker:${SHOP.versions.now}
    env_file: .env
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped

  db:
    image: postgres:18
    environment:
      POSTGRES_USER: ${user}
      POSTGRES_DB: ${name}
      POSTGRES_PASSWORD: \${DB_PASSWORD}
${volume ? '    volumes:\n      - db-data:/var/lib/postgresql\n' : ''}    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U ${user} -d ${name}"]
      interval: 5s
      timeout: 3s
      retries: 5
    restart: unless-stopped

  cache:
    image: redis:8-alpine
    restart: unless-stopped
${volume ? '\nvolumes:\n  db-data:\n' : ''}`
