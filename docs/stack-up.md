# Подъём стека asdshare-local

Сборка: `main` → `784b746` (17.12.2026)

## Что изменилось относительно 033ff52

| Файл | Что сделано |
|---|---|
| `bff/middleware/errorMiddleware.js` | Guard `res.headersSent` → `next(err)`; `ApiError` отвечает своим статусом и полем `errors`; любая другая ошибка → только 500 `{ message: 'Непредвиденная ошибка' }` |
| `bff/controllers/userController.js` | Очистка `videoStream` при logout; `req.body ?? {}` на login без email; `errors.array()` → `error` без `value`; catch превращает не-ApiError в `Error('Непредвиденная ошибка')`; убран `console.log('refresh req.cookies')` |
| `bff/controllers/sessionCookies.js` | Новый: `cookieOptions()` и `clearStreams()` (очистка `videoStream` по исходному Path) |
| `bff/utils/logoutCookie.js` | Новый: `clearStreamCookie(res, fileId)` |
| `bff/services/refreshLifetime.js` | Восстановлен (`refreshSeconds = 30*24*60*60`) |
| `bff/config/config.js` | `STREAM_TOKEN_SECRET`, `ML_SERVICE_TOKEN`, `CORS_ALLOWED_ORIGINS` через `process.env` |
| `bff/index.js` | CORS-allowlist строится из `CONFIG.CORS_ALLOWED_ORIGINS` + 7 исходных origin |
| `docker-compose.yml` | Секция `bff`: `STREAM_TOKEN_SECRET`, `ML_SERVICE_TOKEN`, `CORS_ALLOWED_ORIGINS` |
| `frontend/src/config.js` | Единый `API_URL = process.env.API_URL || 'http://localhost:3000'` (nginx `/api` → BFF) |
| `frontend/src/**` | Убраны все `console.log`/`console.error`; реализованы `downloadReport` и `shareResults` в VideoAnalyticsModal; обработка ошибок плеера в VideoPlayerModal |
| `bff/tests/error-handling.test.mjs` | Регрессия errorMiddleware (3 кейса, зелёная) |
| `bff/tests/logout-cookie.test.js` | Регрессия очистки cookie `videoStream` (зелёная) |
| `sawfish/OWNERS.md` | Владелец сборки auth-интеграции: Вова |

## Запуск стека

### 1. Требования

- Docker Desktop (Windows), включён Virtualization в BIOS
- Node 24+ (только для локальных прогонов тестов)

### 2. Подъём

```powershell
cd C:\Users\vladv\Desktop\VSU\Mag\DIPLOV\ASD_SHARE
docker compose up -d
```

Ожидаемые сервисы:

| Сервис | Порт | Статус |
|---|---|---|
| `asd_share-bff-1` | 5000 | должен быть `Running` |
| `asd_share-frontend-1` | 80 (хост: `3000`) | должен быть `Running` |
| `asd_share-ml-service-1` | 5010 | должен быть `Running` |

### 3. Проверка

```powershell
# BFF отвечает
curl http://localhost:5000/api/auth/login -X POST -H 'Content-Type: application/json' `
  -d '{"email":"admin@mail.ru","password":"!oRka12*"}'

# Фронтенд
open http://localhost:3000
```

Лог BFF: `docker logs --tail 30 asd_share-bff-1`
(должно быть: `DB is start`, `Server started on port 5000`, `CONFIG.SUPERUSER_LOGIN admin@mail.ru`)

### 4. Локальные значения env (dev)

В `docker-compose.yml` секция `bff` заданы placeholder-значения:

```
STREAM_TOKEN_SECRET=stream-token-secret
ML_SERVICE_TOKEN=ml-service-token
CORS_ALLOWED_ORIGINS=http://localhost:3000
```

Это **placeholder-значения для локальной интеграции**. Для продакшена — реальные секреты.
Риск по секретам/.env согласовывается со Станиславом.

## Чек-лист для Ани (UI-прогон)

### Вход

1. Открыть `http://localhost:3000`
2. Войти `admin@mail.ru` / `!oRka12*`
3. Ожидаемо: 200, `access_token`, cookie `refreshToken`

### Стрим видео

4. Открыть файл-видео в списке
5. Плеер должен загрузиться (`onLoadedMetadata` снимает `isLoading`)
6. Нажать «Анализ» → статус `analyzing` → `completed`

### Аналитика

7. Открыть VideoAnalyticsModal
8. Проверить: метрики, `ml_insights`, `preliminary_annotation`
9. Кнопка «Скачать отчёт» → файл `report-<id>.json` скачивается
10. Кнопка «Поделиться» → результаты в буфере обмена

### Выход (очистка cookie)

11. Нажать «Выйти»
12. Ожидаемо: 200, cookie `videoStream` очищен по Path `/api/video/stream/<id>`
13. Ожидаемо: cookie `refreshToken` очищен
14. Новый вход → авторизация с нуля

### Ошибки

15. Неверный email → 400, поле `errors` с валидацией
16. Истёкшая сессия → 401, `message: 'Сессия истекла'`
17. Неизвестный эндпоинт → 500, `{ message: 'Непредвиденная ошибка' }`

### Что не должно сломаться (P0)

- Вход/выход
- Стрим видео
- Анализ и аналитика
- Очистка cookie при logout
- Ошибки API отвечают статусом и текстом

## Примечания

- `console.log`/`console.error` во фронтенде полностью убраны
- Все API-вызовы фронтенда идут через `API_URL` из `frontend/src/config.js`
- Тесты BFF: `node --test tests/error-handling.test.mjs`, `node --test tests/logout-cookie.test.js`
