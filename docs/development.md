# Локальная разработка

Для разработки без Docker установите Python 3.13, Node.js 22 и Mailpit. Запустите Mailpit с веб-портом 8025 и SMTP-портом 1025. В PowerShell из корня проекта настройте API:

```powershell
Set-Location backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:APP_ENV = 'development'
$env:DATABASE_URL = 'sqlite:///./data/chronos-dev.db'
$env:SECRET_KEY = 'local-chronos-development-only'
$env:EMAIL_PROVIDER = 'mailpit'
$env:MAILPIT_HOST = '127.0.0.1'
$env:MAILPIT_PORT = '1025'
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Во втором терминале из корня проекта:

```powershell
Set-Location frontend
npm ci
npm run dev
```

В браузере открывайте адрес Vite. Vite проксирует `/api` и `/static` на FastAPI. Для проверки сборки клиента запустите `npm run build` из каталога `frontend`. Ключ `POLZA_API_KEY` нужен только для AI-функций.

### Проверка AI-ассистента

Чат использует DeepSeek V4.1 Flash 1017. Если в локальном `backend/.env` уже задана другая модель, укажите `POLZA_MODEL_CHAT=deepseek/deepseek-v4.1-flash-1017` или переопределите переменную в терминале запуска.

1. Создайте тестовую задачу и спросите ассистента, с чего начать. Обычный ответ учитывает ваши задачи и цели.
2. Отметьте «Поиск в интернете» и задайте вопрос об актуальной информации. Проверьте ответ и ссылки на источники. В этом режиме Polza получает вопрос без контекста задач и целей.

Поиск Polza стоит 0,50 ₽ за успешный поиск плюс токены. Обычный чат использует только токены. [Документация Polza](https://polza.ai/docs/gaidy/web-search.md)

Из корня проекта запустите `backend\.venv\Scripts\python.exe scripts/check_local_chat.py` для проверки API на временной базе с имитацией Polza. Скрипт проверяет авторизацию, оба режима чата, источники и лимит запросов без обращения к внешнему API.

### Реальные письма через Resend

Для локальной проверки сохраните настройки Resend в `backend/.env` и установите `$env:EMAIL_PROVIDER = 'smtp'` перед запуском Uvicorn или Docker Compose. Для тестов через Mailpit выберите `EMAIL_PROVIDER=mailpit`. Используйте свой email и вводите код в том же браузере, в котором начали регистрацию.
