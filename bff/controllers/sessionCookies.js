import { clearStreamCookie } from '../utils/logoutCookie.js'

/**
 * Опции cookie refresh-токена (совпадают с исходными в контроллере).
 */
export function cookieOptions () {
  return {
    maxAge: 30 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax'
  }
}

/**
 * Достаёт fileId из подписанного stream-токена cookie `videoStream`.
 *
 * Токен — JWT (HS256): заголовок, base64url-тело, подпись. Тело — JSON вида
 * { fileId, exp }. Для очистки cookie подпись проверять не нужно: она
 * проверяется при авторизации запроса.
 *
 * Возвращает null, если cookie отсутствует или не разбирается как JWT.
 */
function streamFileIdFromCookie (cookie) {
  if (!cookie) return null
  try {
    const [header, payload] = cookie.split('.')
    if (!payload) return null
    const body = Buffer.from(payload, 'base64url').toString('utf8')
    const parsed = JSON.parse(body)
    return typeof parsed.fileId === 'string' && parsed.fileId ? parsed.fileId : null
  } catch (_) {
    return null
  }
}

/**
 * Очищает cookie `videoStream` при logout.
 *
 * Cookie выдавался с `path: /api/video/stream/${file._id}`, поэтому
 * очищать нужно с тем же Path — иначе браузер проигнорирует
 * Set-Cookie с истёкшим сроком на этот путь и cookie останется в
 * хранилище пользователя.
 */
export function clearStreams (req, res) {
  const fileId = streamFileIdFromCookie(req.cookies?.videoStream)
  if (fileId) {
    clearStreamCookie(res, fileId)
  } else {
    // fileId не удалось прочитать — очищаем cookie без Path как
    // резервный вариант.
    res.clearCookie('videoStream')
  }
}
