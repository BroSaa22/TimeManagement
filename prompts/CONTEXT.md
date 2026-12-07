# Chronos — контекст проекта (MVP, 24ч)

## Стек
- Backend: FastAPI + SQLite(WAL) + SQLAlchemy + Alembic, Python 3.13
- Frontend: React+TS+Vite+Tailwind+Zustand+TanStack Query
- LLM: Polza.ai (OpenAI-совместимый). openai/gpt-4o-mini (дефолт), anthropic/claude-3-5-sonnet (premium)
- Email: Mailpit (dev, http://localhost:8025)
- Docker Compose (пока не используется для локального запуска)

## Структура
/backend/app (api, models, schemas, services, utils, llm), /backend/alembic
/frontend/src (pages, components, stores, lib)
/prompts (SPEC.md — полное ТЗ, CONTEXT.md — этот файл)
/backend/data/chronos.db (SQLite)

## LLM модуль (backend/app/llm/)
- **base.py** — LLMProvider ABC, ModelRouter (endpoint → model)
- **polza.py** — PolzaProvider (AsyncOpenAI + httpx proxy)
- **service.py** — LLMService (кэш, бюджет, rate limit, логирование)
- **cache.py** — SQLite кэш с TTL 24ч, хэш-инвалидация
- **prompts.py** — load_prompt() из prompts/*.md
- **pricing.py** — цены моделей USD/1M tokens, USD_TO_RUB
- **schemas.py** — JSON Schema для structured output
- **Миграция 003** — llm_cache table + new llm_usage columns

### Оптимизации (Фаза 1)
- ✅ SQLite-кэш с TTL 24ч (hash: model+messages+schema+max_tokens)
- ✅ JSON Schema strict для goal breakdown (no more extract_json)
- ✅ Промпты загружаются из prompts/*.md (не хардкод)
- ✅ max_tokens лимиты: breakdown=1200, daily=400, chat=800
- ✅ Бюджет-чек: POLZA_DAILY_BUDGET_RUB + LLM_DAILY_CALL_LIMIT
- ✅ Rate limiting: 20 вызовов/день (настраивается)
- ✅ USD→RUB конвертация в логах (USD_TO_RUB=95)
- ✅ Model routing через .env (дефолт gpt-4o-mini)
- ✅ Context compression для chat (pending/in_progress tasks)

## Как запускать локально
- Backend: `cd backend && venv\Scripts\activate && uvicorn app.main:app --reload --port 8000`
- Frontend: `cd frontend && npm run dev` → http://localhost:5173
- Swagger: http://localhost:8000/docs
- Миграция LLM: `alembic upgrade head` (применит миграцию 003 для кэша и новых колонок)
- Mailpit: http://localhost:8025 (нужен `docker compose --profile dev up -d mailpit`)

## Статус

### Backend
✅ каркас, config, database, main
✅ миграции 001 (auth) + 002 (tracker) + 003 (llm optimization), БД создана
✅ auth (argon2, JWT, коды), email (mock), auth API
✅ tracker модели + CRUD API (goals, plans, tasks, tags, time_entries)
✅ LLM модуль v2 (оптимизированный: кэш, бюджет, rate limit, JSON Schema)
✅ habits API, analytics API
✅ uvicorn запускается, /docs открывается

### Frontend
✅ конфиги, зависимости, main.tsx, App.tsx, index.css
✅ api.ts, authStore.ts, QueryClientProvider
✅ LoginPage, RegisterPage, VerifyEmailPage
✅ ProtectedRoute + роутер
✅ auth flow работает end-to-end (register → mock-email → verify)
✅ TasksPage (реальная)
✅ GoalsPage (реальная)
✅ KanbanPage (dnd-kit, 3 колонки, useDroppable исправлен)
✅ GoalBreakdownButton (в GoalsPage)
🔄 Kanban drag-and-drop не протестирован
⬜ Timer (Pomodoro + time-entries)
⬜ LLM UI (ChatAssistant, DailyReviewWidget)
⬜ Dashboard (виджеты)
⬜ HabitsPage
⬜ тёмная тема
⬜ Dockerfile
⬜ README
⬜ тесты

## Правила работы с агентом
1. Отвечай ТОЛЬКО кодом. Никаких объяснений, вступлений, извинений.
2. Изменения в существующих файлах — только unified diff.
3. Новые файлы — только содержимое, без markdown-обёрток.
4. Не читай файлы, которые я не указал явно.
5. Одна задача = одно сообщение. Максимум 200 строк на ответ.
6. Если задача непонятна — ответь одной строкой: "Уточни: <что>".
7. Не пересказывай содержимое CONTEXT.md, просто выполняй задачу.
8. Полное ТЗ в prompts/SPEC.md — не читай, если не сказано явно.