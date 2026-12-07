# Chronos

Личный рабочий инструмент для планирования, самоанализа и развития карьеры. Клиент на React и Vite, API на FastAPI, данные в SQLite. Текущие требования описаны в [QWEN.md](qwen/QWEN.md).

- На обзоре есть Pomodoro с коротким и длинным перерывами, звуковым сигналом и учётом фокуса. Таймер доступен и при переходе в другие разделы.
- В колесе баланса можно сохранить оценки восьми сфер, сравнить их с прошлой отметкой и вынести следующий шаг в задачи.
- Матрица Эйзенхауэра показывает задачи по важности и срочности. Из карточки задачи можно перейти к её таймеру или отметить её выполненной.

## Локальный запуск

Для новых обновлений используйте локальную ветку `develop`. Для проверки держите отдельную базу `chronos-dev.db` и Mailpit. Ветка `main` предназначена для одобренных выпусков. Публикация запускается вручную после проверки конкретного коммита.

В PowerShell запустите Docker Compose из корня проекта:

```powershell
$env:CHRONOS_DB_FILE = 'chronos-dev.db'
docker compose up --build -d
```

- Приложение — http://127.0.0.1:5173
- Письма с кодами — http://127.0.0.1:8025
- Состояние API — http://127.0.0.1:5173/api/health

Для разработки без Docker установите Python 3.13, Node.js и Mailpit. Запустите Mailpit с веб-портом 8025 и SMTP-портом 1025. В PowerShell из корня проекта настройте API:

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

## Публикация chronossber.ru

1. Соберите одобренный коммит локально и проверьте вход, сохранение задачи, AI-чат и `/api/health`. Сохраните сборку и её номер коммита.
2. Перед выпуском на действующий сайт проверьте ту же сборку в отдельном защищённом предпросмотре с отдельной базой. Для изменений схемы отрепетируйте миграцию на копии и проверьте, что предыдущая версия приложения продолжает работать с новой схемой.
3. Для выпуска без остановки нужны два экземпляра за прокси. Запустите новую версию рядом с действующей, проверьте её здоровье и работоспособность, затем переключите трафик. Сохраните предыдущую версию и её файлы для отката. На время переключения обе версии должны обслуживать те же пользовательские данные и сессии, а клиентские файлы предыдущей версии должны оставаться доступными.
4. После переключения проверьте HTTPS, вход, сохранение задачи и AI-чат. Если проверка не проходит, верните трафик на предыдущий экземпляр. Для миграций, несовместимых с предыдущей версией, заранее требуется отдельный порядок выпуска.

### Рег.ру «Хост‑0»

На виртуальном хостинге Chronos запускается через Passenger и Python 3.13. WSGI-адаптер [scripts/passenger_app.py](scripts/passenger_app.py) обслуживает сборку Vite, маршруты `/api` и аватары. Для адаптера требуется `a2wsgi==1.10.10` в виртуальном окружении приложения.

Каталог приложения на сервере — `~/chronos-production`. В нём находятся рабочая база `chronos.db`, настройки `settings.json` и каталог аватаров `backend/static/avatars`. В публичном каталоге `~/www/chronossber.ru` Passenger загружает `passenger_wsgi.py`. Apache закрывает прямой доступ к этому файлу. Для действующего единственного экземпляра команда `touch ~/www/chronossber.ru/.restart-app` инициирует перезапуск, при котором возможен краткий перерыв. Перед выпуском с требованием непрерывной доступности подготовьте второй экземпляр и возможность переключить трафик.

Если Chrome показывает ошибку сертификата, проверьте HTTPS на основном домене и на `www`. Красный экран Google Safe Browsing проверяется владельцем домена в отчёте «Проблемы безопасности» Google Search Console. [Справка Google](https://support.google.com/webmasters/answer/9044101?hl=ru)

### Docker Compose на отдельном сервере

На сервере нужен Docker Compose и открытые порты 80 и 443. В DNS Reg.ru направьте A-запись `chronossber.ru` на IP сервера и настройте `www` как CNAME на основной домен. Если у домена есть AAAA-записи, они также должны вести на сервер.

Если на сервере уже есть приложение, сохраните копию базы SQLite и каталога аватаров. Проверьте копию базы через `PRAGMA integrity_check`. Рабочая база Compose — `data/chronos.db`, каталог аватаров — `backend/static/avatars`. При переносе живой базы используйте SQLite Backup API, чтобы сохранить записи из WAL.

Создайте на сервере `backend/.env` по [примеру](backend/.env.example). Для `SECRET_KEY` используйте случайное значение длиной не менее 32 символов, например сгенерированное `openssl rand -hex 32`. Укажите SMTP Resend:

```dotenv
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_USER=resend
SMTP_FROM=Chronos <noreply@chronossber.ru>
```

В `SMTP_PASSWORD` поместите новый ключ Resend с разрешением на отправку для домена. В кабинете Resend откройте `chronossber.ru` и перенесите в DNS Reg.ru записи, которые показывает карточка домена. Для текущей настройки это TXT `resend._domainkey` и CNAME `rsend` и `send`. Проверяйте значения в кабинете Resend. Действующий ключ отзывают после проверки, что новый обслуживает рабочее приложение. [Настройка SMTP Resend](https://resend.com/docs/send-with-smtp) · [Подтверждение домена](https://resend.com/docs/dashboard/domains/introduction)

```sh
docker compose -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.prod.yml up --build --wait --wait-timeout 120
docker compose -f docker-compose.prod.yml ps
curl --fail https://chronossber.ru/api/health
curl --fail --head https://chronossber.ru/login
curl --head https://www.chronossber.ru/login
```

Caddy выдаст сертификаты после того, как DNS укажет на сервер. Перед переключением проверьте, какой процесс слушает порты 80 и 443. Если их занимает Nginx, проверьте, какие домены он обслуживает, и перенесите маршрутизацию до освобождения портов под Caddy. Если выпуск сертификата не прошёл, посмотрите журнал `docker compose -f docker-compose.prod.yml logs gateway`.

Проверка API должна вернуть `{"status":"healthy"}`. Страница входа должна открываться по HTTPS с действительным сертификатом, а `www` должен перенаправлять на основной домен. Через тестовый ящик проверьте регистрацию, новый вход и сброс пароля, затем сопоставьте письма со статусами доставки в Resend.

Храните `backend/.env` на сервере с правами `600`. Ключи SMTP, Polza и подписи сессий нужны только FastAPI. В переменных `VITE_*` храните только публичные настройки. Браузер получает минифицированный JavaScript и видит адреса запросов. В режиме production документация API и исходные карты отключены, личные данные доступны через сессию, а сессионные токены передаются в cookies с флагами `HttpOnly`, `Secure` и `SameSite=Lax`.

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://chronossber.ru/api/openapi.json  # 404
curl -s -o /dev/null -w '%{http_code}\n' https://chronossber.ru/api/tasks        # 401
curl -s -o /dev/null -w '%{http_code}\n' https://chronossber.ru/.env             # 404
```
