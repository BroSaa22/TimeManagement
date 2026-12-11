<p align="center">
  <img src="frontend/public/og-image.svg" alt="Chronos" width="640">
</p>

<h1 align="center">Chronos</h1>

<p align="center">
  Планируйте день, расставляйте приоритеты и отслеживайте время в одном приложении.
</p>

<p align="center">
  <a href="https://chronossber.ru">Открыть Chronos</a> ·
  <a href="#быстрый-старт">Запустить локально</a> ·
  <a href="docs/deployment.md">Развёртывание</a>
</p>

## Возможности

| Раздел | Что можно сделать |
| --- | --- |
| Задачи и канбан | Планировать задачи, связывать их с целями и перемещать между статусами. |
| Матрица Эйзенхауэра | Распределять задачи по важности и срочности и запускать фокус прямо из карточки. |
| Pomodoro и обзор дня | Работать короткими сессиями с перерывами, привязывать фокус к задачам и видеть, сколько времени ушло за день. |
| Цели и привычки | Разбивать цели на шаги и отмечать выполнение привычек. |
| Колесо баланса | Оценивать сферы жизни, сравнивать записи и превращать следующий шаг в задачу. |
| AI-ассистент | Обсуждать задачи и цели, разбивать цели на шаги и искать актуальную информацию со ссылками на источники. |

## Быстрый старт

Понадобятся Git и Docker с Compose. Команды для PowerShell:

```powershell
git clone https://github.com/BroSaa22/TimeManagement.git
cd TimeManagement
$env:CHRONOS_DB_FILE = 'chronos-dev.db'
docker compose up --build -d
```

| Сервис | Адрес |
| --- | --- |
| Chronos | [127.0.0.1:5173](http://127.0.0.1:5173) |
| Письма с кодами (Mailpit) | [127.0.0.1:8025](http://127.0.0.1:8025) |
| Состояние API | [127.0.0.1:5173/api/health](http://127.0.0.1:5173/api/health) |

Создайте аккаунт и введите код из Mailpit в том же браузере. Для AI-функций скопируйте [`.env.example`](.env.example) в `.env` в корне проекта, задайте `POLZA_API_KEY` и перезапустите сервисы командой `docker compose up -d`. Остальные функции доступны сразу.

## Стек

| Слой | Технологии |
| --- | --- |
| [Клиент](frontend/) | React, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand, Recharts |
| [API и данные](backend/) | Python 3.13, FastAPI, SQLAlchemy, Alembic, SQLite |
| Сервисы | Docker Compose, Nginx, Caddy, Mailpit, Resend, Polza.ai |

## Документация

- [Разработка без Docker и проверка API](docs/development.md)
- [Развёртывание на сервере и обновление приложения](docs/deployment.md)
- [Требования к продукту](qwen/QWEN.md)
