# reels-to-shorts

Публикует новые Reels вашего профессионального Instagram на ваш YouTube как публичные Shorts.

Расписание: каждый день в 09:00 по Макасару (01:00 UTC). За один день загружается не больше 5 роликов. Первый успешный запуск только запоминает уже существующие Reels и ничего не заливает.

## Что нужно заранее

Секреты задаются в окружении агента, не в git и не в чате.

Instagram, только ваш профессиональный аккаунт, привязанный к странице Facebook:

- `IG_USER_ID` — числовой id этого аккаунта Instagram.
- `IG_ACCESS_TOKEN` — долгоживущий токен, который читает `GET /{IG_USER_ID}/media`.
- `IG_GRAPH_HOST` — `graph.facebook.com` (по умолчанию) или `graph.instagram.com`.

Права для входа через Facebook: `instagram_basic`, `pages_show_list`, `pages_read_engagement`. Токен Meta живёт около 60 дней, агент его сам не обновляет.

YouTube, только ваш канал:

- В Google Cloud включите YouTube Data API v3.
- Создайте OAuth-клиент и добавьте redirect URI `http://127.0.0.1:53682/callback`.
- Пока приложение в статусе Testing, добавьте свой Google-аккаунт в test users.
- На своей машине выполните:

```bash
YOUTUBE_CLIENT_ID="..." YOUTUBE_CLIENT_SECRET="..." node scripts/youtube-oauth.mjs
```

Скопируйте напечатанный `YOUTUBE_REFRESH_TOKEN` в секрет. В чат его не отправляйте.

## Ограничения

- Чужие Reels не читаются и не скачиваются.
- Если в ролике лицензионное аудио, Instagram не отдаёт файл. Такой Reel пропускается с причиной `media_url_missing`.
- Смотрятся 25 последних медиа. Ролик длиннее 3 минут YouTube не пометит как Shorts.
- На стандартной квоте YouTube одна загрузка стоит 1600 единиц из 10000 в сутки.

## Проверка

```bash
npx --yes "@grok/agent-sdk@0.8.0" validate --dir .
npx --yes "@grok/agent-sdk@0.8.0" tool call list_new_reels --dir . --input '{}'
```

Без переменных `list_new_reels` отвечает `missing_env` и сеть не вызывает. В dev расписание само не срабатывает: `POST /v1/dev/schedules/daily`.
