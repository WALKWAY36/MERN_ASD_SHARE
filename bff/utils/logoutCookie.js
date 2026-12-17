/**
 * Очистка cookie короткоживущего video-stream с тем же Path,
 * с которым он был выдан issueStreamToken.
 *
 * Cookie `videoStream` выдавался с `path: /api/video/stream/${file._id}`,
 * поэтому при logout его нужно очищать с тем же Path, иначе браузер
 * не отправит Set-Cookie с истёкшим сроком на этот путь.
 *
 * fileId передается вызывающим модулем: он берется из подписанного
 * токена cookie `videoStream` (cookie jar).
 */
export function clearStreamCookie (res, fileId = null) {
  if (fileId) {
    res.clearCookie('videoStream', { path: `/api/video/stream/${fileId}` })
  }
}
