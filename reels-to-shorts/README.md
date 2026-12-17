# reels-to-shorts

Публикует ваши видео из Instagram на YouTube. Очередь начинается с https://www.instagram.com/p/DeG-HiyBBO1/ включительно, затем идут более новые видео. За запуск не больше 5. Уже залитые записаны в `data/posted.json`.

Cursor Automation из этого сеанса не создаётся. Её нужно сохранить в [Automations](https://cursor.com/automations/new):

- Триггер: по расписанию, cron `0 11 * * *` (19:00 по Макасару).
- Репозиторий: `ArthurCher/MDS`.
- Секреты окружения уже должны называться `IG_ACCESS_TOKEN` и `YOUTUBE_OAUTH_TOKEN_JSON`.
- Промпт:

```text
Запусти node reels-to-shorts/scripts/publish-due.mjs
Не печатай секреты. Если изменился только reels-to-shorts/data/posted.json, закоммить и запушь этот файл.
Если скрипт завершился с ошибкой, ничего не коммить и перескажи error и detail.
```

## Что нужно заранее

Секреты задаются в окружении агента, не в git и не в чате.

Instagram, только ваш профессиональный аккаунт:

- `IG_ACCESS_TOKEN` — долгоживущий токен с правами `instagram_basic`, `pages_show_list`, `pages_read_engagement`.
- `IG_USER_ID` — необязателен: скрипт берёт id из страниц Facebook, если аккаунт один.
- Токен Meta живёт около 60 дней и сам не обновляется.

YouTube, только ваш канал. Секрет `YOUTUBE_OAUTH_TOKEN_JSON` со scope `https://www.googleapis.com/auth/youtube.upload`. Текущий `GOOGLE_OAUTH_TOKEN_JSON` для этого не подходит: у него только Search Console.

Либо три отдельные переменные:

- В Google Cloud включите YouTube Data API v3.
- Создайте OAuth-клиент и добавьте redirect URI `http://127.0.0.1:53682/callback`.
- Пока приложение в статусе Testing, добавьте свой Google-аккаунт в test users.
- На своей машине выполните:

```bash
YOUTUBE_CLIENT_ID="..." YOUTUBE_CLIENT_SECRET="..." node scripts/youtube-oauth.mjs
```

В браузере войдите как `artur.cheremisin@gmail.com`. Скрипт напечатает JSON. Его целиком положите в секрет `YOUTUBE_OAUTH_TOKEN_JSON`. В чат не отправляйте. `GOOGLE_OAUTH_TOKEN_JSON` не заменяйте.

## Ограничения

- Чужие посты не читаются и не скачиваются.
- Фото и карусели пропускаются с причиной `not_a_video`. `#Shorts` добавляется только к Reels.
- Если в ролике лицензионное аудио, Instagram не отдаёт файл. Причина: `media_url_missing`.
- Ищется якорь среди 500 последних медиа. Видео длиннее 3 минут YouTube не пометит как Shorts.
- На стандартной квоте YouTube одна загрузка стоит 1600 единиц из 10000 в сутки.

## Проверка

```bash
npx --yes "@grok/agent-sdk@0.8.0" validate --dir .
npx --yes "@grok/agent-sdk@0.8.0" tool call list_new_reels --dir . --input '{}'
```

Без переменных `list_new_reels` отвечает `missing_env` и сеть не вызывает. В dev расписание само не срабатывает: `POST /v1/dev/schedules/daily`.
