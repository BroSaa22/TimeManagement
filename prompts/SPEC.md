TZНиже — обновлённое ТЗ с добавлением Telegram-бота для напоминаний и входа по логину/паролю от сайта. Раздел 14 новый, также обновлены план работ, DoD и out-of-scope.

ТЗ для AI-агента: Time Management Tracker с LLM (Chronos)
1. Общее описание проекта
Название (рабочее): Chronos — персональный трекер времени с AI-анализом.

Суть: веб-приложение, где пользователь ставит цели, разбивает их на планы и задачи, отслеживает время по технике Pomodoro/Time-blocking, а LLM (через Polza.ai API) анализирует прогресс, находит паттерны и даёт рекомендации.

Аутентификация: классическая — email + пароль, плюс обязательная верификация email через 6-значный код, отправленный на почту.

Дополнительный канал: Telegram-бот с напоминаниями о задачах и доступом к данным аккаунта после входа по email + паролю от сайта.

Целевой тип деплоя: публичный хостинг (VPS, рекомендуется Timeweb/Beget), доступен по домену.

2. Технологический стек
Слой	Технология	Обоснование
Frontend	React + TypeScript + Vite	Быстро, типизировано
Стили	Tailwind CSS + shadcn/ui	Готовые компоненты
Стейт	Zustand + TanStack Query	Лёгкий стейт + кэш
Backend	FastAPI (Python 3.14+)	Async, удобно для LLM
БД	SQLite + WAL (SQLAlchemy + Alembic)	Простота, ноль внешних сервисов
Аутентификация	Email + пароль (argon2id) + верификация кодом + JWT	Классика + защита от фейковых email
LLM	Polza.ai API (OpenAI-совместимый)	Единый шлюз к моделям
Telegram-бот	aiogram 3 (Python, async)	Async, нативно для FastAPI-стека
Планировщик	APScheduler (или Celery beat)	Cron-задачи: напоминания, бэкапы, очистка
Хостинг	VPS (Timeweb/Beget)	Полный root, Docker, рубли
Деплой	Docker + docker-compose	Воспроизводимость
Reverse proxy	Nginx + Certbot (Let’s Encrypt)	HTTPS, терминирование SSL
3. Аутентификация: email + пароль + верификация
3.1. Флоу регистрации
Пользователь открывает страницу регистрации.
Вводит email, пароль (мин. 8 символов, буквы + цифры), подтверждение пароля, имя.
Бэкенд:
проверяет, что email ещё не занят;
хэширует пароль (argon2id);
создаёт запись в users со статусом email_verified = false;
генерирует 6-значный код, сохраняет хэш кода в email_verifications с TTL 15 минут;
отправляет код на email через SMTP.
Пользователь вводит код на странице верификации.
Бэкенд проверяет код → ставит email_verified = true → выдаёт JWT → редирект на дашборд.
До верификации пользователь не может пользоваться приложением: любые защищённые эндпоинты возвращают 403 с сообщением “Подтвердите email”.

3.2. Флоу входа
Пользователь вводит email + пароль.
Бэкенд проверяет хэш пароля.
Если email_verified = false → возвращает 403 и предлагает отправить код заново (эндпоинт /auth/resend-verification).
Если всё ок → выдаёт access + refresh JWT в httpOnly cookie.
3.3. Флоу восстановления пароля
Пользователь нажимает “Забыли пароль?”.
Вводит email → бэкенд отправляет 6-значный код (тот же механизм).
Пользователь вводит код + новый пароль.
Бэкенд обновляет password_hash и инвалидирует все активные сессии (все refresh-токены в sessions помечаются отозванными).
3.4. Модель данных (аутентификация)
users (
    id, email UNIQUE, password_hash, name,
    email_verified BOOLEAN DEFAULT FALSE,
    timezone, created_at, settings_json
)

email_verifications (
    id, user_id, email, code_hash,
    purpose TEXT,        -- 'registration' | 'password_reset'
    expires_at, attempts INT DEFAULT 0,
    used_at, created_at
)

sessions (
    id, user_id, refresh_token_hash,
    expires_at, user_agent, ip, created_at
)
Важно: хранить хэш кода (argon2id), не сам код. TTL — 15 минут. Максимум 5 попыток ввода на один код, после — инвалидация.

3.5. Эндпоинты аутентификации
Метод	Путь	Описание
POST	/auth/register	email + password + name → создать юзера, отправить код
POST	/auth/verify-email	email + code → подтвердить email, выдать JWT
POST	/auth/resend-verification	email → повторная отправка кода
POST	/auth/login	email + password → JWT (только если verified)
POST	/auth/refresh	refresh → новый access
POST	/auth/logout	очистить cookies + отозвать refresh
POST	/auth/forgot-password	email → отправить код сброса
POST	/auth/reset-password	email + code + new_password → сменить пароль
3.6. Требования к безопасности
Пароль: минимум 8 символов, проверка на наличие букв и цифр. Хэш — argon2id.
JWT: access — 15 мин, refresh — 7 дней, оба в httpOnly + Secure + SameSite=Lax cookie.
CSRF-защита: для мутаций — double-submit token в заголовке X-CSRF-Token. SameSite=Lax для access-токена.
Rate limiting (комбинированный — по IP и по email):
/auth/register — 5 запросов с одного IP в час;
/auth/login — 10 попыток с одного IP в 15 минут;
/auth/verify-email — 5 попыток на код;
/auth/forgot-password — 3 запроса на email в час + 10 с одного IP в час;
/auth/resend-verification — 3 запроса на email в час.
Ответы не должны раскрывать, существует ли email: на /auth/forgot-password всегда "Если email зарегистрирован, код отправлен".
При смене пароля — отозвать все refresh-токены пользователя.
Cron-задача: удалять неподтверждённые аккаунты старше 48 часов.
3.7. Email-сервис (абстракция)
class EmailSender(ABC):
    @abstractmethod
    async def send_verification_code(self, email, code, purpose): ...
    @abstractmethod
    async def send_password_reset_code(self, email, code): ...

class SMTPSender(EmailSender):
    # aiosmtplib
    ...

class MailpitSender(EmailSender):
    # для локальной разработки (Docker-образ axllent/mailpit)
    ...
Провайдер выбирается через .env: EMAIL_PROVIDER=smtp | mailpit.

Для продакшена — SMTP от вашего домена (Timeweb, Beget, Yandex 360). Никогда не отправлять письма через Gmail SMTP с личного аккаунта.

4. Модель данных (основная)
goals (
    id, user_id, title, description, deadline, status, priority,
    created_at, deleted_at
)

plans (
    id, goal_id, title, description, status, order_index, deleted_at
)

tasks (
    id, plan_id, user_id, title, description, status, priority,
    estimated_minutes, due_date, tags_json, created_at, completed_at,
    deleted_at
)

time_entries (
    id, task_id, user_id, started_at, ended_at, duration_sec, note
)

habits (id, user_id, title, frequency, streak, last_done_at)
habit_logs (id, habit_id, date, done)
tags (id, user_id, name, color)
task_tags (task_id, tag_id)

llm_insights (
    id, user_id, type, content, status, created_at, context_json
)
-- status: 'pending' | 'done' | 'failed'

llm_usage (
    id, user_id, model, prompt_tokens, completion_tokens,
    cost_kopecks INTEGER,
    latency_ms, created_at, endpoint, status
)

sessions (
    id, user_id, refresh_token_hash, expires_at,
    user_agent, ip, created_at
)

idempotency_keys (
    key TEXT PRIMARY KEY, user_id, endpoint,
    response_json, created_at, expires_at
)

-- === Telegram ===
telegram_accounts (
    id, user_id UNIQUE, telegram_user_id UNIQUE,
    telegram_username, linked_at, last_active_at,
    notify_before_minutes INT DEFAULT 15,
    notifications_enabled BOOLEAN DEFAULT TRUE
)

telegram_auth_sessions (
    id, telegram_user_id, state TEXT,
    pending_email, pending_password_hash,
    attempts INT DEFAULT 0,
    expires_at, created_at
)
-- state: 'awaiting_email' | 'awaiting_password' | 'authenticated'

telegram_reminders (
    id, user_id, task_id, telegram_user_id,
    remind_at, sent_at, status TEXT,
    created_at
)
-- status: 'pending' | 'sent' | 'failed' | 'cancelled'
Каскадное удаление: user → goals → plans → tasks → time_entries, user → telegram_accounts, user → telegram_reminders.

Soft delete: goals, plans, tasks имеют deleted_at. Все запросы фильтруют WHERE deleted_at IS NULL.

5. Хостинг и SQLite: критически важные настройки
5.1. Почему SQLite подходит для v1
WAL-режим обязателен. PRAGMA journal_mode=WAL.
busy_timeout. PRAGMA busy_timeout=5000.
Volume для файла БД. /data/chronos.db.
Один процесс-писатель. --workers 1.
Резервное копирование. Cron: sqlite3 /data/chronos.db ".backup /backups/chronos-$(date +%F).db" + ротация 7 дней.
5.2. Настройка SQLAlchemy для SQLite
engine = create_engine(
    "sqlite:////data/chronos.db",
    connect_args={
        "check_same_thread": False,
        "timeout": 5,
    },
    pool_pre_ping=True,
)

@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()
5.3. Миграция на PostgreSQL в будущем
Alembic позволит перейти без переписывания кода. Триггеры: несколько инстансов бэкенда, конкурентные записи, pgvector.

5.4. Обязательные требования для публичного деплоя
HTTPS — обязателен.
CORS — allow_origins только для вашего домена.
Environment variables — все секреты только в .env.
Volume для SQLite — /data:/data.
Nginx — терминирует SSL.
Логирование — JSON, request-id, без секретов.
Миграции — Alembic в entrypoint.
Резервное копирование — cron, ежедневно, ротация 7 дней.
Мониторинг — /health + /metrics.
5.5. docker-compose для публичного деплоя
version: '3.8'
services:
  backend:
    build: ./backend
    restart: unless-stopped
    volumes:
      - ./data:/data
      - ./prompts:/app/prompts
      - ./backups:/backups
    env_file: .env
    ports:
      - "8000:8000"
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  telegram-bot:
    build: ./telegram_bot
    restart: unless-stopped
    volumes:
      - ./data:/data
    env_file: .env
    depends_on: [backend]
    command: python -m bot.main

  frontend:
    build: ./frontend
    restart: unless-stopped
    ports:
      - "3000:80"

  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
      - ./certs:/etc/letsencrypt
    depends_on: [backend, frontend]

  mailpit:
    image: axllent/mailpit:latest
    ports: ["8025:8025", "1025:1025"]
    profiles: ["dev"]
6. LLM-модуль через Polza.ai API
6.1. Конфигурация (.env)
POLZA_API_KEY=pza_xxxxxxxxxxxx
POLZA_BASE_URL=https://polza.ai/api/v1

# === Актуальные ID моделей (единый источник правды) ===

POLZA_MODEL_DEFAULT=grok-4-1-fast
POLZA_MODEL_GOAL_BREAKDOWN=anthropic/claude-sonnet-4-5-20250929
POLZA_MODEL_DAILY_REVIEW=grok-4-1-fast
POLZA_MODEL_PATTERNS=grok-4-1-fast
POLZA_MODEL_CHAT=grok-4-1-fast

POLZA_MAX_TOKENS=2000
POLZA_TIMEOUT_SEC=60
POLZA_DAILY_BUDGET_RUB=100

POLZA_CONTEXT_MAX_TOKENS=8000
POLZA_CONTEXT_MAX_TASKS=50
POLZA_CONTEXT_MAX_TIME_ENTRIES=100
Важно: точные ID моделей в Polza.ai могут отличаться (например, xai/grok-4-1-fast). Проверьте через GET /api/v1/models.

6.2. Архитектура провайдера
class LLMProvider(ABC):
    @abstractmethod
    async def chat(self, messages, model, json_schema=None, stream=False): ...

class PolzaProvider(LLMProvider):
    def __init__(self):
        self.client = AsyncOpenAI(
            api_key=settings.POLZA_API_KEY,
            base_url=settings.POLZA_BASE_URL,
        )
Polza полностью совместим с OpenAI SDK. Поддерживает response_format (JSON Schema), стриминг SSE, tool calling.

6.3. Выбор моделей: стратегия
Сценарий	Модель	Почему
Разбивка цели на планы и задачи	anthropic/claude-sonnet-4-5-20250929	Сложная задача, глубокий reasoning.
Ежедневный обзор	grok-4-1-fast	Регулярная дешёвая операция. Контекст 2M.
Еженедельный отчёт	grok-4-1-fast	Аналогично.
Детект паттернов	grok-4-1-fast	Большой контекст — вся история.
Чат с ассистентом	grok-4-1-fast	Стриминг, контекст задач.
Умный перенос задач	grok-4-1-fast	Простая классификация.
Экономика: Grok 4.1 Fast стоит ~$0.20 / $0.50 за 1M входных/выходных токенов — в 2–3 раза дешевле GPT-4.1 mini. Контекст 2M токенов позволяет подавать всю историю без усечения.

6.4. Сценарии LLM
Разбивка цели на планы и задачи — claude-sonnet-4-5, JSON Schema.
Ежедневный обзор — grok-4-1-fast.
Еженедельный отчёт — grok-4-1-fast.
Детект паттернов — grok-4-1-fast.
Чат с ассистентом — grok-4-1-fast, стриминг.
Умный перенос задач — grok-4-1-fast.
6.5. Требования к LLM
Structured output для всех БД-операций.
Валидация JSON Schema на бэкенде (Pydantic). 1 retry при невалидном JSON.
Логирование в llm_usage — модель, токены, cost_kopecks, latency.
Retry (3 попытки, exponential backoff) на 429 и 5xx.
Fallback — заготовка при недоступности Polza.
Кэширование по хэшу (model, messages, schema), TTL 1 час.
Rate limiting на пользователя.
Бюджет — проверка POLZA_DAILY_BUDGET_RUB.
API-ключ только на бэкенде.
Усечение контекста: не более POLZA_CONTEXT_MAX_TASKS задач и POLZA_CONTEXT_MAX_TIME_ENTRIES записей. Для Grok 4.1 Fast лимит можно поднять до 100000 токенов.
Асинхронные операции: длительные задачи — в фоне, статус в llm_insights.status.
7. Ядро трекера
(без изменений: goals → plans → tasks, Kanban, Pomodoro, time_entries, habits, heatmap, quick input, Cmd+K, горячие клавиши)

7.1. Пагинация API
Все list-эндпоинты поддерживают cursor-based пагинацию:

GET /tasks?cursor=<opaque>&limit=50
→ { "items": [...], "next_cursor": "..." | null }
Лимит по умолчанию — 50, максимум — 200.

7.2. Idempotency
POST-эндпоинты создания принимают опциональный заголовок Idempotency-Key. TTL — 24 часа.

8. UI/UX
Регистрация: email + пароль + подтверждение + имя → страница верификации.
Индикатор сложности пароля.
Таймер повторной отправки кода (60 сек).
Маскированный email (u***@e***.com).
Дашборд, Kanban, Pomodoro, AI-чат, настройки.
Раздел «Telegram» в настройках: привязка аккаунта, вкл/выкл уведомлений, время напоминания (за сколько минут до дедлайна).
Тёмная/светлая тема, адаптив, empty states.
9. Нефункциональные требования
Первая отрисовка < 1.5 с, Lighthouse > 90.
Валидация на бэке (Pydantic), CSRF, rate limiting, sanitize LLM-вывода.
Тесты: покрытие ядра ≥ 70%, e2e на auth flow.
Alembic-миграции, автозапуск при старте контейнера.
/health + /metrics (Prometheus).
Структурированные логи (JSON, request-id, без секретов).
Резервное копирование БД — ежедневно, ротация 7 дней.
10. План работ для AI-агента
Этап 1 — каркас:

Backend (FastAPI) + Frontend (Vite + React + TS).
Docker Compose, .env.example.
SQLite + WAL + Alembic, первая миграция.
Auth: register → verify-email → login → refresh → logout.
Mailpit для локальной разработки.
Этап 2 — ядро трекера:
6. CRUD для goals / plans / tasks / tags (с soft delete).
7. Kanban + список + календарь.
8. Pomodoro + time_entries.
9. Привычки + heatmap.

Этап 3 — LLM через Polza.ai:
10. LLMProvider + PolzaProvider.
11. Логирование в llm_usage (в копейках).
12. Промпты + structured output + валидация.
13. Чат со стримингом.
14. Retry, кэш, бюджет, усечение контекста.
15. Интеграция Grok 4.1 Fast.

Этап 4 — аналитика:
16. Дашборд + виджет AI-инсайтов.
17. Экспорт CSV/JSON/MD.

Этап 5 — полировка:
18. Тёмная тема, анимации, empty states, onboarding.
19. Cmd+K, горячие клавиши.
20. Тесты, CI, README.

Этап 6 — публичный деплой:
21. Nginx + Certbot, HTTPS, домен.
22. Volume для SQLite, WAL, бэкапы.
23. SMTP от домена.
24. Мониторинг /health + /metrics.

Этап 7 — Telegram-бот:
25. Регистрация бота в @BotFather, получение токена.
26. Каркас aiogram 3 + интеграция с FastAPI-бэкендом.
27. Флоу входа в бота: email → пароль → проверка через бэкенд.
28. Привязка Telegram-аккаунта к users.
29. Отображение данных: список задач на сегодня, активные цели, статистика за неделю.
30. Напоминания: APScheduler + telegram_reminders, отправка за N минут до дедлайна.
31. Настройки в боте: вкл/выкл уведомлений, время напоминания.
32. Команда /unlink для отвязки аккаунта.

Этап 8 — бонусы:
33. PWA, gamification, импорт.

11. Критерии готовности (Definition of Done)
[ ] docker-compose up поднимает проект.
[ ] Register → verify-email (код на почту) → login → создание цели → разбивка через Polza.ai → задача → таймер → статистика — end-to-end.
[ ] Без верификации email — доступ к приложению заблокирован.
[ ] Пароль хранится в виде argon2id-хэша.
[ ] Ключ Polza не утекает на фронт.
[ ] Все LLM-вызовы логируются в llm_usage с токенами и копейками.
[ ] Grok 4.1 Fast используется для ежедневного обзора, детекта паттернов и чата.
[ ] Claude Sonnet 4.5 используется только для разбивки целей.
[ ] Стриминг чата работает.
[ ] Structured output валидируется JSON Schema + Pydantic.
[ ] SQLite работает в WAL-режиме, файл БД на volume.
[ ] HTTPS, домен, ежедневные бэкапы с ротацией.
[ ] Тёмная/светлая тема, адаптив.
[ ] Пагинация работает на всех list-эндпоинтах.
[ ] Idempotency-Key защищает от дублей при создании.
[ ] Soft delete для goals/plans/tasks.
[ ] Telegram-бот запускается вместе с docker-compose up.
[ ] Вход в бота по email + паролю от сайта работает.
[ ] Бот показывает задачи на сегодня, активные цели, статистику за неделю.
[ ] Напоминания о задачах приходят за N минут до дедлайна.
[ ] В настройках сайта можно вкл/выкл Telegram-уведомления.
[ ] Команда /unlink отвязывает Telegram-аккаунт.
[ ] Покрытие тестами ≥ 70% ядра.
[ ] README с GIF-демо и инструкцией запуска.
[ ] Нет секретов в репозитории, .env в .gitignore.
12. Что явно НЕ делать (out of scope v1)
Мобильные нативные приложения (только PWA).
Командная работа и роли.
Биллинг и подписки.
Своя LLM с нуля.
Прямые вызовы OpenAI/Anthropic/xAI в обход Polza.ai.
OAuth (Google/GitHub) — только email + пароль в v1.
Горизонтальное масштабирование (несколько инстансов бэкенда).
Telegram-бот с функциями создания/редактирования задач — только просмотр и напоминания. Создание задач — через сайт.
Голосовые сообщения в боте — текст только.
Групповые чаты в боте — только личные сообщения.
13. Подсказки агенту по стилю работы
Коммить часто, атомарными изменениями (Conventional Commits).
Сначала тесты на критичное — auth flow, LLM-парсинг, time_entries, telegram auth.
Не изобретай велосипеды: shadcn/ui, TanStack Query, react-hook-form + zod, aiogram 3.
Промпты — в prompts/*.md, версионируй.
Логируй LLM-запросы (токены, latency, стоимость в копейках), не логируй содержимое задач без согласия.
Спрашивай, если ТЗ неоднозначно.
14. Telegram-бот
14.1. Общее описание
Telegram-бот — дополнительный канал к веб-приложению. Он не заменяет сайт, а дополняет его:

Просмотр данных аккаунта (задачи, цели, статистика).
Напоминания о задачах с дедлайном.
Быстрый доступ к информации без открытия браузера.
Создание и редактирование задач — только через сайт (в v1).

14.2. Стек
aiogram 3 — async Python-фреймворк для Telegram Bot API.
APScheduler — для отправки напоминаний по расписанию.
Бот работает как отдельный контейнер в docker-compose, общается с бэкендом через внутренний HTTP API (localhost:8000) или напрямую с БД (только чтение).
Рекомендация: общение через HTTP API бэкенда, чтобы не дублировать логику и не открывать БД на запись из двух процессов (SQLite допускает только одного писателя).

14.3. Флоу входа в бота
Пользователь уже зарегистрирован на сайте и подтвердил email. Теперь он хочет привязать Telegram:

Пользователь открывает бота (/start).
Бот приветствует и предлагает войти в аккаунт.
Бот запрашивает email → сохраняет в telegram_auth_sessions.state = 'awaiting_email'.
Бот запрашивает пароль → сохраняет в telegram_auth_sessions.state = 'awaiting_password'.
Бот отправляет запрос на бэкенд: POST /internal/telegram/auth с email + паролем.
Бэкенд проверяет:
существует ли пользователь;
подтверждён ли email (email_verified = true);
совпадает ли хэш пароля.
Если всё ок → бэкенд возвращает user_id → бот создаёт запись в telegram_accounts → state = 'authenticated'.
Если ошибка → бот сообщает «Неверный email или пароль» и предлагает попробовать снова (максимум 3 попытки, потом сброс сессии).
Важно:

Пароль не сохраняется в открытом виде. Хэш сохраняется только на время проверки (в pending_password_hash), потом удаляется.
Сессия входа живёт 10 минут (expires_at). После — сброс.
После успешного входа бот не хранит пароль — только user_id и telegram_user_id.
Повторный вход не требуется: привязка сохраняется в telegram_accounts.
14.4. Эндпоинты бэкенда для бота (internal)
Метод	Путь	Описание
POST	/internal/telegram/auth	email + password → user_id или ошибка
GET	/internal/telegram/tasks/today	задачи на сегодня для user_id
GET	/internal/telegram/goals/active	активные цели
GET	/internal/telegram/stats/week	статистика за неделю
POST	/internal/telegram/link	привязать telegram_user_id к user_id
POST	/internal/telegram/unlink	отвязать
PATCH	/internal/telegram/settings	вкл/выкл уведомлений, время напоминания
Защита: все /internal/* эндпоинты доступны только с localhost или защищены service token (X-Internal-Token в заголовке, значение из .env). Снаружи недоступны.

14.5. Команды бота
Команда	Описание
/start	Приветствие + вход, если не привязан
/login	Вход по email + паролю
/today	Задачи на сегодня
/goals	Активные цели
/stats	Статистика за неделю
/settings	Настройки уведомлений
/unlink	Отвязать аккаунт
/help	Справка
14.6. Напоминания
Логика:

APScheduler каждые 5 минут проверяет таблицу tasks:
задачи со статусом pending;
due_date в пределах следующих notify_before_minutes (по умолчанию 15);
пользователь привязан к Telegram (telegram_accounts.notifications_enabled = true).
Для каждой такой задачи создаётся запись в telegram_reminders со статусом pending.
Отдельный воркер (или тот же APScheduler) берёт pending записи и отправляет сообщение через бота.
После отправки — status = 'sent', sent_at = now().
Идемпотентность: уникальный индекс на (task_id, remind_at), чтобы не отправить одно напоминание дважды.

Формат сообщения:

⏰ Напоминание о задаче

📌 {task.title}
📅 Дедлайн: {due_date}
⏱ Осталось: {minutes} мин

[Открыть на сайте]({frontend_url}/tasks/{task.id})
14.7. Настройки в веб-приложении
В разделе «Настройки → Telegram» пользователь может:

Увидеть статус привязки (привязан / не привязан).
Включить/выключить уведомления.
Настроить notify_before_minutes (за сколько минут до дедлайна напоминать: 5, 15, 30, 60).
Отвязать аккаунт (кнопка «Отвязать»).
Эндпоинты:

Метод	Путь	Описание
GET	/settings/telegram	статус привязки + настройки
PATCH	/settings/telegram	обновить настройки

Я изучил ваше техническое задание для проекта Chronos. Это комплексный веб-трекер времени с AI-анализом через Polza.ai и интеграцией с Telegram-ботом.

Перед началом работы мне нужно уточнить несколько критически важных моментов:


other
Output
User has provided the following answers:

Подход: Сначала план в plan mode
Окружение: Только локальная разработка пока (Recommended)
Polza.ai: Да, ключ готов
Telegram: Сначала веб-приложение (Recommended)

Отлично! Теперь я войду в план-режим и детально распишу архитектуру и последовательность работ для проекта Chronos.


EnterPlanMode
EnterPlanMode: Enter plan mode
Начинаю детальное планирование проекта Chronos. Сначала проверю текущее состояние репозитория:


Search
ListFiles: .
⎿
5 lines of output
Shell
⎿
Проверка текущего состояния git
IN
git status

OUT
On branch main
Changes not staged for commit:
  (use "git add/rm <file>..." to update what will be committed)        
  (use "git restore <file>..." to discard changes in working directory)
        deleted:    README.md
        deleted:    qwen/QWEN.md

no changes added to commit (use "git add" and/or "git commit -a")
Вижу, что репозиторий практически пустой, с удалёнными README.md и qwen/QWEN.md. Теперь создам детальный план реализации проекта Chronos.


ExitPlanMode
Plan:
Output
План реализации Chronos Time Management Tracker
Фаза 1: Инфраструктура и каркас проекта (День 1-2)
1.1. Структура проекта и инициализация
chronos/
├── backend/              # FastAPI приложение
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py      # Точка входа FastAPI
│   │   ├── config.py    # Pydantic Settings из .env
│   │   ├── database.py  # SQLAlchemy + SQLite WAL
│   │   ├── models/      # SQLAlchemy модели
│   │   ├── schemas/     # Pydantic схемы
│   │   ├── api/         # Роутеры FastAPI
│   │   │   ├── auth.py
│   │   │   ├── goals.py
│   │   │   ├── tasks.py
│   │   │   ├── time_entries.py
│   │   │   └── llm.py
│   │   ├── services/    # Бизнес-логика
│   │   │   ├── auth.py
│   │   │   ├── email.py
│   │   │   ├── llm.py
│   │   │   └── analytics.py
│   │   └── utils/       # Хелперы
│   ├── alembic/         # Миграции БД
│   ├── prompts/         # LLM промпты в .md
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── pyproject.toml
├── frontend/            # React + TypeScript + Vite
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── auth/    # Login, Register, Verify
│   │   │   ├── dashboard/
│   │   │   ├── goals/
│   │   │   ├── tasks/
│   │   │   ├── timer/   # Pomodoro
│   │   │   ├── habits/
│   │   │   └── ui/      # shadcn/ui компоненты
│   │   ├── pages/
│   │   ├── stores/      # Zustand
│   │   ├── hooks/
│   │   ├── lib/         # API клиент, utils
│   │   └── types/
│   ├── public/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   └── vite.config.ts
├── nginx/
│   └── nginx.conf       # Reverse proxy конфиг
├── data/                # Volume для SQLite
├── backups/             # Volume для бэкапов
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
Задачи:

Создать структуру папок
Инициализировать backend (FastAPI + SQLAlchemy + Alembic)
Инициализировать frontend (Vite + React + TypeScript + Tailwind + shadcn/ui)
Настроить .env.example со всеми необходимыми переменными
Создать docker-compose.yml с сервисами: backend, frontend, mailpit (для локальной разработки)
1.2. Настройка SQLite с WAL-режимом
backend/app/database.py:

from sqlalchemy import create_engine, event
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

SQLALCHEMY_DATABASE_URL = "sqlite:////data/chronos.db"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={
        "check_same_thread": False,
        "timeout": 5,
    },
    pool_pre_ping=True,
)

@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()
1.3. Первая миграция Alembic
Модели для аутентификации:

users — id, email, password_hash, name, email_verified, timezone, created_at, settings_json
email_verifications — id, user_id, email, code_hash, purpose, expires_at, attempts, used_at, created_at
sessions — id, user_id, refresh_token_hash, expires_at, user_agent, ip, created_at
Команды:

alembic init alembic
alembic revision --autogenerate -m "Initial auth tables"
alembic upgrade head
1.4. Docker Compose для локальной разработки
version: '3.8'
services:
  backend:
    build: ./backend
    restart: unless-stopped
    volumes:
      - ./backend:/app
      - ./data:/data
      - ./prompts:/app/prompts
    env_file: .env
    ports:
      - "8000:8000"
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --workers 1
    depends_on: [mailpit]

  frontend:
    build: ./frontend
    restart: unless-stopped
    volumes:
      - ./frontend/src:/app/src
      - ./frontend/public:/app/public
    ports:
      - "5173:5173"
    environment:
      - VITE_API_URL=http://localhost:8000
    command: npm run dev -- --host 0.0.0.0

  mailpit:
    image: axllent/mailpit:latest
    ports:
      - "8025:8025"  # Web UI
      - "1025:1025"  # SMTP
Фаза 2: Аутентификация (День 2-3)
2.1. Backend — сервис аутентификации
app/services/auth.py:

Хэширование паролей через argon2-cffi
Генерация 6-значного кода верификации
JWT токены (access 15 мин, refresh 7 дней)
Функции: hash_password, verify_password, create_verification_code, verify_code, create_tokens, verify_token
app/services/email.py:

Абстрактный EmailSender(ABC)
SMTPSender для продакшена
MailpitSender для локальной разработки
Методы: send_verification_code, send_password_reset_code
2.2. Backend — эндпоинты аутентификации
app/api/auth.py:

POST /auth/register
  → email, password, name
  → проверка email (уникальность)
  → хэш пароля (argon2id)
  → создание user (email_verified=false)
  → генерация кода → отправка email
  → return {"message": "Код отправлен"}

POST /auth/verify-email
  → email, code
  → проверка кода (хэш)
  → обновление email_verified=true
  → создание JWT токенов
  → set httpOnly cookies
  → return {"access_token", "user": {...}}

POST /auth/resend-verification
  → email
  → генерация нового кода
  → отправка email
  → return {"message": "Код отправлен"}

POST /auth/login
  → email, password
  → проверка пароля
  → if email_verified=false → 403 "Подтвердите email"
  → создание JWT токенов
  → return {"access_token", "user": {...}}

POST /auth/refresh
  → refresh token из cookie
  → проверка валидности
  → создание нового access token
  → return {"access_token"}

POST /auth/logout
  → отзыв refresh token в sessions
  → clear cookies
  → return {"message": "Logged out"}

POST /auth/forgot-password
  → email
  → генерация кода сброса
  → отправка email
  → return {"message": "Если email зарегистрирован..."}

POST /auth/reset-password
  → email, code, new_password
  → проверка кода
  → обновление password_hash
  → отзыв всех refresh токенов
  → return {"message": "Пароль изменён"}
2.3. Middleware и защита
app/main.py:

CORS (только для localhost:5173 в dev)
Rate limiting (slowapi)
CSRF protection (double-submit token)
Request ID для логирования
Exception handlers
Rate limits (комбинированный по IP и email):

/auth/register → 5 req/hour по IP
/auth/login → 10 req/15min по IP
/auth/verify-email → 5 попыток на код
/auth/forgot-password → 3 req/hour по email + 10 req/hour по IP
/auth/resend-verification → 3 req/hour по email
2.4. Frontend — страницы аутентификации
src/pages/auth:

RegisterPage.tsx — форма регистрации (email, password, confirm password, name)
VerifyEmailPage.tsx — ввод 6-значного кода, таймер повторной отправки (60 сек)
LoginPage.tsx — форма входа (email, password)
ForgotPasswordPage.tsx — запрос сброса пароля
ResetPasswordPage.tsx — ввод кода + новый пароль
Компоненты:

PasswordStrengthIndicator — индикатор сложности пароля
CodeInput — 6 отдельных инпутов для кода (автофокус, авто-переход)
Валидация:

Zod схемы для форм
react-hook-form для управления формами
Минимум 8 символов, буквы + цифры для пароля
2.5. Frontend — API клиент
src/lib/api.ts:

import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000',
  withCredentials: true, // для httpOnly cookies
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor для добавления CSRF token
api.interceptors.request.use((config) => {
  const csrfToken = localStorage.getItem('csrf_token');
  if (csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(config.method?.toUpperCase() || '')) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }
  return config;
});

// Interceptor для обработки 401 и автоматического refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      // Попытка refresh токена
      try {
        await api.post('/auth/refresh');
        return api.request(error.config);
      } catch (refreshError) {
        // Redirect на /login
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
src/lib/auth.ts:

register(email, password, name)
verifyEmail(email, code)
resendVerification(email)
login(email, password)
logout()
forgotPassword(email)
resetPassword(email, code, newPassword)
2.6. Frontend — Auth Store (Zustand)
src/stores/authStore.ts:

import create from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  setUser: (user: User) => void;
  clearUser: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      setUser: (user) => set({ user, isAuthenticated: true }),
      clearUser: () => set({ user: null, isAuthenticated: false }),
    }),
    { name: 'auth-storage' }
  )
);
2.7. Тестирование auth flow
backend/tests/test_auth.py:

test_register_success
test_register_duplicate_email
test_verify_email_success
test_verify_email_invalid_code
test_login_without_verification
test_login_success
test_refresh_token
test_logout
test_forgot_password
test_reset_password
frontend — ручное тестирование:

End-to-end флоу: регистрация → получение кода в Mailpit (http://localhost:8025) → верификация → вход → доступ к приложению
Фаза 3: Ядро трекера — Goals, Plans, Tasks (День 4-5)
3.1. Модели данных
backend/app/models/tracker.py:

class Goal(Base):
    __tablename__ = "goals"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    deadline = Column(DateTime)
    status = Column(String, default="active")  # active, completed, archived
    priority = Column(String, default="medium")  # low, medium, high
    created_at = Column(DateTime, default=datetime.utcnow)
    deleted_at = Column(DateTime, nullable=True)
    
    plans = relationship("Plan", back_populates="goal", cascade="all, delete-orphan")

class Plan(Base):
    __tablename__ = "plans"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    goal_id = Column(String, ForeignKey("goals.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, default="pending")  # pending, in_progress, completed
    order_index = Column(Integer, default=0)
    deleted_at = Column(DateTime, nullable=True)
    
    goal = relationship("Goal", back_populates="plans")
    tasks = relationship("Task", back_populates="plan", cascade="all, delete-orphan")

class Task(Base):
    __tablename__ = "tasks"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    plan_id = Column(String, ForeignKey("plans.id"), nullable=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, default="pending")  # pending, in_progress, completed
    priority = Column(String, default="medium")
    estimated_minutes = Column(Integer)
    due_date = Column(DateTime)
    tags_json = Column(Text)  # JSON array of tag IDs
    created_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)
    deleted_at = Column(DateTime, nullable=True)
    
    plan = relationship("Plan", back_populates="tasks")
    time_entries = relationship("TimeEntry", back_populates="task", cascade="all, delete-orphan")

class Tag(Base):
    __tablename__ = "tags"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    color = Column(String, default="#6366f1")  # hex color
Миграция:

alembic revision --autogenerate -m "Add goals, plans, tasks, tags"
alembic upgrade head
3.2. Backend API — Goals
app/api/goals.py:

GET /goals
  → пагинация (cursor-based), фильтр по status, deleted_at IS NULL
  → return {"items": [...], "next_cursor": ...}

POST /goals
  → title, description, deadline, priority
  → Idempotency-Key (опционально)
  → создание goal
  → return goal

GET /goals/{goal_id}
  → return goal с вложенными plans

PATCH /goals/{goal_id}
  → обновление полей
  → return goal

DELETE /goals/{goal_id}
  → soft delete (deleted_at = now)
  → return {"message": "Deleted"}

POST /goals/{goal_id}/breakdown
  → вызов LLM для разбивки цели на планы и задачи
  → Claude Sonnet 4.5
  → JSON Schema для structured output
  → создание plans и tasks
  → return {"goal": ..., "plans": [...], "tasks": [...]}
3.3. Backend API — Plans и Tasks
app/api/plans.py:

GET /plans?goal_id={goal_id}
  → фильтр по goal_id, deleted_at IS NULL
  → return plans

PATCH /plans/{plan_id}
  → обновление статуса, порядка
  → return plan

DELETE /plans/{plan_id}
  → soft delete
app/api/tasks.py:

GET /tasks
  → фильтры: status, priority, due_date_from, due_date_to, plan_id, tag_id
  → пагинация (cursor-based)
  → return {"items": [...], "next_cursor": ...}

POST /tasks
  → title, description, plan_id (опц.), priority, estimated_minutes, due_date, tags
  → Idempotency-Key
  → return task

GET /tasks/{task_id}
  → return task

PATCH /tasks/{task_id}
  → обновление полей, статуса
  → if status == "completed" → completed_at = now
  → return task

DELETE /tasks/{task_id}
  → soft delete

GET /tasks/today
  → задачи с due_date = сегодня + статус pending/in_progress
  → return tasks

GET /tasks/overdue
  → задачи с due_date < сегодня + статус pending/in_progress
  → return tasks
3.4. Frontend — Goals, Plans, Tasks UI
Страницы:

GoalsPage.tsx — список целей (карточки), кнопка “Новая цель”
GoalDetailPage.tsx — детали цели, список планов, кнопка “Разбить через AI”
TasksPage.tsx — список задач (таблица или карточки), фильтры, сортировка
KanbanPage.tsx — Kanban доска (колонки: Pending, In Progress, Completed)
Компоненты:

GoalCard — карточка цели (title, deadline, progress bar)
PlanCard — карточка плана (title, status, задачи)
TaskCard — карточка задачи (title, due_date, priority, tags)
TaskList — список задач (компактный вид)
KanbanBoard — доска с drag-and-drop (react-beautiful-dnd или dnd-kit)
TaskFilters — фильтры по status, priority, tags, due_date
QuickTaskInput — быстрый ввод задачи (Cmd+K или кнопка “+”)
Stores (Zustand + TanStack Query):

useGoalsStore — кэш целей
useTasksStore — кэш задач
TanStack Query для fetching, caching, pagination
Формы:

GoalForm — создание/редактирование цели (react-hook-form + zod)
TaskForm — создание/редактирование задачи
TagSelect — выбор тегов (multi-select с поиском)
Фаза 4: Pomodoro Timer и Time Entries (День 6)
4.1. Модель данных
backend/app/models/time_entry.py:

class TimeEntry(Base):
    __tablename__ = "time_entries"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    task_id = Column(String, ForeignKey("tasks.id"), nullable=False)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    started_at = Column(DateTime, nullable=False)
    ended_at = Column(DateTime, nullable=True)
    duration_sec = Column(Integer)  # вычисляется при ended_at
    note = Column(Text)
    
    task = relationship("Task", back_populates="time_entries")
Миграция:

alembic revision --autogenerate -m "Add time_entries"
alembic upgrade head
4.2. Backend API — Time Entries
app/api/time_entries.py:

POST /time-entries/start
  → task_id, started_at (default now)
  → создание time_entry (ended_at = null)
  → return time_entry

POST /time-entries/{entry_id}/stop
  → ended_at (default now)
  → вычисление duration_sec = (ended_at - started_at).total_seconds()
  → обновление time_entry
  → return time_entry

GET /time-entries
  → фильтры: task_id, date_from, date_to
  → пагинация
  → return {"items": [...], "next_cursor": ...}

GET /time-entries/stats
  → агрегированная статистика: total_time_sec по дням/неделям/месяцам
  → return {"daily": [...], "weekly": [...], "monthly": [...]}
4.3. Frontend — Pomodoro Timer
src/components/timer/PomodoroTimer.tsx:

Таймер с визуальным прогрессом (круговой или линейный)
Настройки: длительность работы (25 мин), короткий перерыв (5 мин), длинный перерыв (15 мин)
Состояния: idle, work, short_break, long_break
При старте таймера → POST /time-entries/start
При остановке → POST /time-entries/{id}/stop
Звуковое уведомление при завершении (опционально)
Интеграция с задачей: выбор задачи перед стартом
src/stores/timerStore.ts:

Состояние таймера: currentEntry, remainingSeconds, mode
Действия: startTimer(taskId), stopTimer(), pauseTimer(), skipBreak()
4.4. Frontend — Time Tracking Stats
src/components/stats/TimeStatsWidget.tsx:

Виджет на дашборде: “Сегодня отработано: X часов Y минут”
График времени по дням (недельный/месячный) — recharts или Chart.js
Группировка по задачам/тегам
Фаза 5: LLM интеграция через Polza.ai (День 7-8)
5.1. Модели данных
backend/app/models/llm.py:

class LLMInsight(Base):
    __tablename__ = "llm_insights"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    type = Column(String, nullable=False)  # goal_breakdown, daily_review, weekly_report, pattern_detection
    content = Column(Text)  # JSON или markdown
    status = Column(String, default="pending")  # pending, done, failed
    created_at = Column(DateTime, default=datetime.utcnow)
    context_json = Column(Text)  # контекст запроса (задачи, time_entries и т.д.)

class LLMUsage(Base):
    __tablename__ = "llm_usage"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    model = Column(String, nullable=False)
    prompt_tokens = Column(Integer)
    completion_tokens = Column(Integer)
    cost_kopecks = Column(Integer)  # стоимость в копейках
    latency_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)
    endpoint = Column(String)  # /goals/{id}/breakdown, /llm/chat, и т.д.
    status = Column(String, default="success")  # success, error
Миграция:

alembic revision --autogenerate -m "Add llm_insights and llm_usage"
alembic upgrade head
5.2. Backend — LLM Provider
backend/app/services/llm.py:

from abc import ABC, abstractmethod
from openai import AsyncOpenAI
from app.config import settings

class LLMProvider(ABC):
    @abstractmethod
    async def chat(
        self,
        messages: list[dict],
        model: str,
        json_schema: dict | None = None,
        stream: bool = False,
        **kwargs
    ):
        pass

class PolzaProvider(LLMProvider):
    def __init__(self):
        self.client = AsyncOpenAI(
            api_key=settings.POLZA_API_KEY,
            base_url=settings.POLZA_BASE_URL,
        )
    
    async def chat(self, messages, model, json_schema=None, stream=False, **kwargs):
        params = {
            "model": model,
            "messages": messages,
            "max_tokens": kwargs.get("max_tokens", settings.POLZA_MAX_TOKENS),
            "temperature": kwargs.get("temperature", 0.7),
        }
        
        if json_schema:
            params["response_format"] = {
                "type": "json_schema",
                "json_schema": json_schema,
            }
        
        if stream:
            return await self.client.chat.completions.create(**params, stream=True)
        else:
            return await self.client.chat.completions.create(**params)

# Singleton instance
llm_provider = PolzaProvider()
backend/app/services/llm_service.py:

from app.services.llm import llm_provider
from app.models.llm import LLMUsage
from app.config import settings
import time
import hashlib
import json

class LLMService:
    def __init__(self):
        self.provider = llm_provider
        self.cache = {}  # В продакшене — Redis
    
    async def call_with_logging(
        self,
        user_id: str,
        messages: list[dict],
        model: str,
        json_schema: dict | None = None,
        endpoint: str = "",
        **kwargs
    ):
        # Проверка бюджета
        await self._check_budget(user_id)
        
        # Кэширование
        cache_key = self._cache_key(model, messages, json_schema)
        if cache_key in self.cache:
            return self.cache[cache_key]
        
        # Вызов LLM
        start = time.time()
        try:
            response = await self.provider.chat(
                messages=messages,
                model=model,
                json_schema=json_schema,
                **kwargs
            )
            latency_ms = int((time.time() - start) * 1000)
            
            # Логирование
            usage = response.usage
            cost_kopecks = self._calculate_cost(model, usage.prompt_tokens, usage.completion_tokens)
            
            await self._log_usage(
                user_id=user_id,
                model=model,
                prompt_tokens=usage.prompt_tokens,
                completion_tokens=usage.completion_tokens,
                cost_kopecks=cost_kopecks,
                latency_ms=latency_ms,
                endpoint=endpoint,
                status="success",
            )
            
            # Кэширование
            result = response.choices[0].message.content
            self.cache[cache_key] = result
            
            return result
        except Exception as e:
            await self._log_usage(
                user_id=user_id,
                model=model,
                prompt_tokens=0,
                completion_tokens=0,
                cost_kopecks=0,
                latency_ms=int((time.time() - start) * 1000),
                endpoint=endpoint,
                status="error",
            )
            raise e
    
    def _calculate_cost(self, model: str, prompt_tokens: int, completion_tokens: int) -> int:
        # Цены в долларах за 1M токенов
        prices = {
            "grok-4-1-fast": {"input": 0.20, "output": 0.50},
            "anthropic/claude-sonnet-4-5-20250929": {"input": 3.00, "output": 15.00},
        }
        
        price = prices.get(model, {"input": 0, "output": 0})
        cost_usd = (prompt_tokens / 1_000_000 * price["input"]) + \
                   (completion_tokens / 1_000_000 * price["output"])
        
        # Конвертация в копейки (курс ~100 руб/$)
        cost_kopecks = int(cost_usd * 100 * 100)
        return cost_kopecks
    
    async def _check_budget(self, user_id: str):
        # Проверка дневного бюджета
        today_usage = await self._get_today_usage(user_id)
        if today_usage >= settings.POLZA_DAILY_BUDGET_RUB * 100:
            raise Exception("Daily budget exceeded")
    
    async def _get_today_usage(self, user_id: str) -> int:
        # Сумма cost_kopecks за сегодня
        # TODO: реализовать запрос к БД
        return 0
    
    async def _log_usage(self, **kwargs):
        # Создание записи в llm_usage
        # TODO: реализовать запись в БД
        pass
    
    def _cache_key(self, model: str, messages: list[dict], json_schema: dict | None) -> str:
        content = f"{model}:{json.dumps(messages)}:{json.dumps(json_schema)}"
        return hashlib.sha256(content.encode()).hexdigest()

llm_service = LLMService()
5.3. Промпты для LLM
prompts/goal_breakdown.md:

# Goal Breakdown Prompt

You are an expert productivity assistant. Your task is to break down a user's goal into actionable plans and tasks.

## Context
**Goal Title:** {{goal_title}}
**Goal Description:** {{goal_description}}
**Goal Deadline:** {{goal_deadline}}
**User Timezone:** {{user_timezone}}

## Instructions
1. Analyze the goal and create 3-5 high-level plans (milestones).
2. For each plan, create 3-10 specific, actionable tasks.
3. Estimate time for each task (in minutes).
4. Assign priority (low, medium, high) based on dependencies and importance.
5. Suggest due dates for tasks, considering the goal deadline.

## Output Format (JSON)
{
  "plans": [
    {
      "title": "Plan title",
      "description": "Plan description",
      "tasks": [
        {
          "title": "Task title",
          "description": "Task description",
          "estimated_minutes": 60,
          "priority": "high"
        }
      ]
    }
  ],
  "reasoning": "Brief explanation of the breakdown strategy"
}
prompts/daily_review.md:

# Daily Review Prompt

Analyze the user's productivity for today and provide actionable insights.

## Context
**Date:** {{date}}
**Completed Tasks:** {{completed_tasks_count}}
**Total Time Tracked:** {{total_time_minutes}} minutes
**Tasks:**
{{tasks_list}}

**Time Entries:**
{{time_entries_list}}

## Instructions
1. Summarize the day's accomplishments.
2. Identify patterns (e.g., most productive time of day, frequently delayed tasks).
3. Suggest improvements for tomorrow.
4. Highlight any overdue tasks or goals at risk.

## Output Format (Markdown)
### Summary
...

### Patterns
...

### Recommendations
...
prompts/chat_assistant.md:

# Chat Assistant Prompt

You are Chronos, a personal productivity assistant. You have access to the user's tasks, goals, time tracking data, and habits.

## Context
**Current Tasks:**
{{current_tasks}}

**Active Goals:**
{{active_goals}}

**Recent Time Entries:**
{{recent_time_entries}}

## Instructions
- Answer the user's question based on the provided context.
- Be concise, friendly, and actionable.
- If the user asks about their progress, provide specific numbers and insights.
- If the user asks for advice, give practical suggestions.

## User Question
{{user_question}}
5.4. Backend API — LLM Endpoints
app/api/llm.py:

POST /goals/{goal_id}/breakdown
  → загрузка цели из БД
  → формирование промпта из prompts/goal_breakdown.md
  → вызов Claude Sonnet 4.5 через llm_service
  → JSON Schema для structured output
  → валидация Pydantic
  → создание plans и tasks в БД
  → сохранение инсайта в llm_insights
  → return {"plans": [...], "tasks": [...], "insight_id": ...}

POST /llm/daily-review
  → загрузка задач и time_entries за сегодня
  → усечение контекста (макс. 50 задач, 100 time_entries)
  → формирование промпта из prompts/daily_review.md
  → вызов Grok 4.1 Fast
  → return {"summary": ..., "patterns": ..., "recommendations": ...}

POST /llm/chat
  → сообщение пользователя
  → загрузка контекста (текущие задачи, активные цели, статистика)
  → формирование промпта из prompts/chat_assistant.md
  → вызов Grok 4.1 Fast со стримингом
  → return SSE stream

GET /llm/insights
  → список инсайтов пользователя (пагинация)
  → фильтр по type
  → return {"items": [...], "next_cursor": ...}
5.5. Frontend — LLM Features
src/components/llm/GoalBreakdownButton.tsx:

Кнопка “Разбить через AI” на странице цели
Модальное окно с индикатором загрузки
После завершения — отображение созданных планов и задач
Возможность редактировать до сохранения
src/components/llm/DailyReviewWidget.tsx:

Виджет на дашборде: “Обзор дня от AI”
Кнопка “Сгенерировать обзор”
Отображение summary, patterns, recommendations
Markdown рендеринг (react-markdown)
src/components/llm/ChatAssistant.tsx:

Плавающая кнопка чата (правый нижний угол)
Модальное окно с историей сообщений
Инпут для ввода вопроса
Стриминг ответа от LLM (SSE)
Интеграция с задачами: “Покажи мои задачи на завтра”
src/stores/llmStore.ts:

Состояние чата: messages, isStreaming
Действия: sendMessage(text), clearChat()
Фаза 6: Habits, Analytics, Dashboard (День 9-10)
6.1. Модели данных — Habits
backend/app/models/habit.py:

class Habit(Base):
    __tablename__ = "habits"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    frequency = Column(String, default="daily")  # daily, weekly, custom
    streak = Column(Integer, default=0)
    last_done_at = Column(DateTime, nullable=True)
    
    logs = relationship("HabitLog", back_populates="habit", cascade="all, delete-orphan")

class HabitLog(Base):
    __tablename__ = "habit_logs"
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    habit_id = Column(String, ForeignKey("habits.id"), nullable=False)
    date = Column(Date, nullable=False)
    done = Column(Boolean, default=False)
    
    habit = relationship("Habit", back_populates="logs")
Миграция:

alembic revision --autogenerate -m "Add habits"
alembic upgrade head
6.2. Backend API — Habits
app/api/habits.py:

GET /habits
  → return habits пользователя

POST /habits
  → title, frequency
  → return habit

POST /habits/{habit_id}/log
  → date (default today), done (true/false)
  → обновление streak
  → return habit_log

GET /habits/{habit_id}/stats
  → статистика: streak, completion_rate, heatmap (date → done)
  → return {"streak": 5, "completion_rate": 0.8, "heatmap": {...}}
6.3. Frontend — Habits UI
src/components/habits/HabitTracker.tsx:

Список привычек с чекбоксами “Выполнено сегодня”
Отображение streak (огонёк + число дней)
Heatmap за последние 90 дней (react-calendar-heatmap)
src/pages/HabitsPage.tsx:

Полная страница привычек
Создание новой привычки
Статистика по каждой привычке
6.4. Dashboard
src/pages/DashboardPage.tsx:

Виджеты:
Задачи на сегодня (TaskList)
Просроченные задачи (TaskList с красным бейджем)
Активные цели (GoalCard)
Привычки (HabitTracker)
Статистика времени (TimeStatsWidget)
AI-инсайт дня (DailyReviewWidget)
Drag-and-drop для изменения порядка виджетов (react-grid-layout)
6.5. Analytics
src/pages/AnalyticsPage.tsx:

Графики:
Время по дням/неделям/месяцам (line chart)
Время по задачам (bar chart)
Время по тегам (pie chart)
Completion rate по дням (area chart)
Фильтры: период (неделя/месяц/год), теги
Экспорт данных (CSV, JSON, Markdown)
Backend:

GET /analytics/time-by-period
  → period (day, week, month), date_from, date_to
  → return aggregated time_entries

GET /analytics/time-by-task
  → top N задач по затраченному времени
  → return tasks with total_time_sec

GET /analytics/time-by-tag
  → распределение времени по тегам
  → return tags with total_time_sec

GET /analytics/export
  → format (csv, json, markdown)
  → date_from, date_to
  → return file download
Фаза 7: Полировка и UX (День 11-12)
7.1. Тёмная/светлая тема
src/contexts/ThemeContext.tsx:

Context для управления темой
useTheme() hook
Сохранение в localStorage
CSS переменные для цветов
Tailwind config:

darkMode: 'class'
Все компоненты с поддержкой dark:
7.2. Cmd+K — Command Palette
src/components/ui/CommandPalette.tsx:

Модальное окно с поиском (cmdk библиотека)
Быстрые действия:
“Новая задача”
“Новая цель”
“Начать таймер”
“Открыть чат с AI”
Навигация по страницам
Поиск задач по названию
Горячая клавиша: Cmd+K (Mac) или Ctrl+K (Windows)
7.3. Горячие клавиши
n — новая задача (когда не в инпуте)
t — начать/остановить таймер
g h — перейти на дашборд
g t — перейти к задачам
g k — перейти к Kanban
g g — перейти к целям
/ — фокус на поиск
src/hooks/useHotkeys.ts:

Custom hook для регистрации горячих клавиш
Отключение в инпутах/текстареа
7.4. Empty States и Onboarding
src/components/ui/EmptyState.tsx:

Красивые empty states для:
Нет задач
Нет целей
Нет привычек
Нет инсайтов
Иллюстрации (undraw.co или icons)
CTA кнопки (“Создать первую задачу”)
src/components/onboarding/OnboardingTour.tsx:

Интерактивный тур для новых пользователей (react-joyride)
Пошаговое объяснение интерфейса
Возможность пропустить
Сохранение состояния “тур пройден” в БД
7.5. Анимации и переходы
Framer Motion для анимаций
Плавные переходы между страницами
Skeleton loaders для загрузки данных
Toast notifications (sonner или react-hot-toast)
7.6. Адаптивный дизайн
Мобильная версия:
Hamburger menu
Упрощённая навигация
Touch-friendly элементы
Планшет:
2-колоночный layout
Десктоп:
Боковое меню
3-колоночный layout на дашборде
7.7. Accessibility (A11y)
Semantic HTML
ARIA labels
Keyboard navigation
Focus indicators
Screen reader support
Фаза 8: Тестирование и Документация (День 13)
8.1. Backend тесты
Покрытие ≥ 70% для:

app/services/auth.py
app/services/llm_service.py
app/api/auth.py
app/api/goals.py
app/api/tasks.py
app/api/time_entries.py
Инструменты:

pytest
pytest-asyncio
httpx (для тестирования FastAPI)
pytest-cov (покрытие)
Примеры:

# tests/test_auth.py
async def test_register_success(client, db):
    response = await client.post("/auth/register", json={
        "email": "test@example.com",
        "password": "Password123",
        "name": "Test User"
    })
    assert response.status_code == 200
    assert response.json()["message"] == "Код отправлен"

# tests/test_llm.py
async def test_goal_breakdown(client, db, mock_llm):
    # Создание цели
    goal = await create_test_goal(db)
    
    # Мок LLM ответа
    mock_llm.return_value = {
        "plans": [{"title": "Plan 1", "tasks": [{"title": "Task 1"}]}]
    }
    
    response = await client.post(f"/goals/{goal.id}/breakdown")
    assert response.status_code == 200
    assert len(response.json()["plans"]) == 1
8.2. Frontend тесты
E2E тесты (Playwright или Cypress):

Auth flow: регистрация → верификация → вход → выход
CRUD задач: создание → редактирование → удаление
Pomodoro: старт → остановка → сохранение time_entry
Goal breakdown через AI
Component тесты (Vitest + Testing Library):

TaskCard
GoalForm
PomodoroTimer
CommandPalette
8.3. Документация
README.md:

# Chronos — AI-Powered Time Management Tracker

## Features
- Goal tracking with AI-powered breakdown (Claude Sonnet 4.5)
- Task management with Kanban board
- Pomodoro timer and time tracking
- Daily/weekly AI insights (Grok 4.1 Fast)
- Habit tracking with heatmaps
- Chat assistant for productivity questions
- Dark/light theme
- Command palette (Cmd+K)

## Tech Stack
- **Frontend:** React + TypeScript + Vite + Tailwind + shadcn/ui
- **Backend:** FastAPI + SQLite + Alembic
- **LLM:** Polza.ai (Claude, Grok)
- **Deploy:** Docker Compose + Nginx

## Quick Start
1. Clone repo
2. Copy `.env.example` to `.env` and fill values
3. Run `docker-compose up`
4. Open http://localhost:5173
5. Check emails at http://localhost:8025 (Mailpit)

## Environment Variables
See `.env.example` for all required variables.

## Development
- Backend: `cd backend && uvicorn app.main:app --reload`
- Frontend: `cd frontend && npm run dev`

## Testing
- Backend: `cd backend && pytest`
- Frontend: `cd frontend && npm run test`

## License
MIT
.env.example:

# === Backend ===
DATABASE_URL=sqlite:////data/chronos.db
SECRET_KEY=your-secret-key-here-change-in-production
CORS_ORIGINS=http://localhost:5173

# === Email ===
EMAIL_PROVIDER=mailpit  # mailpit | smtp
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-email@example.com
SMTP_PASSWORD=your-password
SMTP_FROM=noreply@chronos.app

# === Polza.ai ===
POLZA_API_KEY=pza_xxxxxxxxxxxx
POLZA_BASE_URL=https://polza.ai/api/v1
POLZA_MODEL_DEFAULT=grok-4-1-fast
POLZA_MODEL_GOAL_BREAKDOWN=anthropic/claude-sonnet-4-5-20250929
POLZA_MODEL_DAILY_REVIEW=grok-4-1-fast
POLZA_MODEL_PATTERNS=grok-4-1-fast
POLZA_MODEL_CHAT=grok-4-1-fast
POLZA_MAX_TOKENS=2000
POLZA_TIMEOUT_SEC=60
POLZA_DAILY_BUDGET_RUB=100

# === Frontend ===
VITE_API_URL=http://localhost:8000
API Documentation:

Автогенерация через FastAPI: http://localhost:8000/docs (Swagger UI)
ReDoc: http://localhost:8000/redoc
Фаза 9: Деплой (опционально, после завершения v1)
9.1. Production docker-compose.yml
version: '3.8'
services:
  backend:
    build: ./backend
    restart: unless-stopped
    volumes:
      - ./data:/data
      - ./prompts:/app/prompts
      - ./backups:/backups
    env_file: .env
    ports:
      - "8000:8000"
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  frontend:
    build: ./frontend
    restart: unless-stopped
    ports:
      - "3000:80"

  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf
      - ./certs:/etc/letsencrypt
    depends_on:
      - backend
      - frontend
9.2. Nginx конфигурация
nginx/nginx.conf:

upstream backend {
    server backend:8000;
}

upstream frontend {
    server frontend:80;
}

server {
    listen 80;
    server_name chronos.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name chronos.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/chronos.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/chronos.yourdomain.com/privkey.pem;

    location /api/ {
        proxy_pass http://backend/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://frontend/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
9.3. SSL через Certbot
# На VPS
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d chronos.yourdomain.com
9.4. Backup скрипт
scripts/backup.sh:

#!/bin/bash
DATE=$(date +%F)
sqlite3 /data/chronos.db ".backup /backups/chronos-$DATE.db"

# Удаление бэкапов старше 7 дней
find /backups -name "chronos-*.db" -mtime +7 -delete
Cron: добавить в crontab на VPS:

0 2 * * * /path/to/backup.sh
9.5. Мониторинг
backend/app/api/health.py:

@router.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "database": "ok"  # проверка подключения к БД
    }

@router.get("/metrics")
async def metrics():
    # Prometheus-совместимые метрики
    return PlainTextResponse(
        "# HELP requests_total Total requests\n"
        "# TYPE requests_total counter\n"
        "requests_total{endpoint=\"/tasks\"} 1234\n"
    )
Резюме плана
Порядок реализации (13 дней для v1):
День 1-2: Инфраструктура (структура, Docker, SQLite, Alembic)
День 2-3: Аутентификация (backend + frontend, email verification)
День 4-5: Goals, Plans, Tasks (CRUD, Kanban)
День 6: Pomodoro Timer + Time Entries
День 7-8: LLM интеграция (Polza.ai, промпты, goal breakdown, chat)
День 9-10: Habits, Analytics, Dashboard
День 11-12: Полировка (тема, Cmd+K, анимации, A11y)
День 13: Тестирование и документация
Критерии готовности (DoD):
✅ docker-compose up запускает проект
✅ End-to-end флоу работает: регистрация → верификация → цель → AI-разбивка → задача → таймер → статистика
✅ Без верификации email доступ заблокирован
✅ Пароли хранятся в argon2id
✅ API ключ Polza.ai не утекает на фронт
✅ LLM-вызовы логируются с токенами и стоимостью в копейках
✅ Claude Sonnet 4.5 для goal breakdown, Grok 4.1 Fast для всего остального
✅ Стриминг чата работает
✅ Structured output валидируется (JSON Schema + Pydantic)
✅ SQLite в WAL-режиме на volume
✅ Тёмная/светлая тема, адаптив
✅ Пагинация на всех list-эндпоинтах
✅ Idempotency-Key для POST
✅ Soft delete для goals/plans/tasks
✅ Покрытие тестами ≥ 70%
✅ README с демо и инструкциями
✅ Нет секретов в репозитории

Что отложено на v2:
Telegram-бот (этап 7 из ТЗ)
Публичный деплой с HTTPS (этап 6 из ТЗ)
PWA, gamification, импорт (этап 8 из ТЗ)
OAuth (Google/GitHub)
Мобильные нативные приложения
Командная работа
Технические решения:
SQLite с WAL — простота, нулевые внешние зависимости
Polza.ai — единый API для всех LLM, русский шлюз
Grok 4.1 Fast — контекст 2M токенов, дёшево ($0.20/$0.50)
Claude Sonnet 4.5 — только для сложной разбивки целей
argon2id — стандарт для хэширования паролей
Alembic — управление миграциями, лёгкий переход на PostgreSQL
shadcn/ui — готовые компоненты, минимум кастомизации
Zustand + TanStack Query — простой стейт + умный кэш
Docker Compose — воспроизводимость, изоляция
Этот план покрывает все требования ТЗ для v1 и готов к реализации.
User approved. You can now start coding. Start with updating your todo list if applicable.



