# Ответ на SCRUM-11 (Алексей)

Сборка: `784b746` (17.12.2026)
Файл инструкций: `docs/stack-up.md`

## Что закрыто

1. **FAIL «Revoked access denied after logout and rotation»** — регрессия
   `bff/tests/logout-cookie.test.js` (2 tests, 2 pass, 0 fail). Причина: при logout
   cookie `videoStream` не очищался по тому же `Path`, с которым был выдан
   (`/api/video/stream/<id>`). Теперь очистка идёт через новый хелпер
   `bff/controllers/sessionCookies.js` (`clearStreams`).
2. **500 на login с отсутствующим email** — `bff/controllers/userController.js`:
   `req.body ?? {}`, валидация отдаётся полем `errors`, не-ApiError в catch
   превращается в `Error('Непредвиденная ошибка')`.
3. **3 блокера на asdshare-local** (см. ниже).

## Новый SHA / сборка

```
784b746 Integrations: errorMiddleware, cookie cleanup, env/BFF, single API_URL, UI fixes
```

Док-коммит с инструкциями: `390f29e Docs: stack-up instructions and Aня's UI checklist`
файл `docs/stack-up.md`.

## Инструктаж по подъёму стека

См. `docs/stack-up.md`:

```powershell
cd C:\Users\vladv\Desktop\VSU\Mag\DIPLOV\ASD_SHARE
docker compose up -d
```

Ожидаемо `Running`: `asd_share-bff-1:5000`, `asd_share-frontend-1:8443`,
`asd_share-ml-service-1:5010`. Проверка входа —
`admin@mail.ru` / `!oRka12*`.

## Чек-лист для Ани

См. `docs/stack-up.md` — раздел «Чек-лист для Ани (UI-прогон)»: вход, стрим,
аналитика (скачивание и шеринг), выход с очисткой cookie, ошибки API, и что
не должно сломаться (P0).

## Что требует решения

- **Секреты/.env**: в `docker-compose.yml` секция `bff` стоят
  placeholder-значения (`stream-token-secret`, `ml-service-token`,
  `CORS_ALLOWED_ORIGINS`). Риск по секретам согласовывается со Станиславом.
