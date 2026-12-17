import jwt from 'jsonwebtoken'


/**
 * Короткоживущие токены для <video>/Range-запросов.
 *
 * Браузерный <video> не умеет отправлять заголовок Authorization, поэтому
 * для потока выдаётся отдельный токен, привязанный к конкретному файлу и
 * пользователю и живущий несколько минут.
 */
const STREAM_SCOPE = 'video-stream'
const STREAM_TTL_SECONDS = 300

class VideoStreamTokenService {
  issue (userId, fileId) {
    return jwt.sign(
      { sub: String(userId), fileId: String(fileId), scope: STREAM_SCOPE },
      process.env.STREAM_TOKEN_SECRET,
      { expiresIn: STREAM_TTL_SECONDS }
    )
  }

  verify (token) {
    try {
      const payload = jwt.verify(token, process.env.STREAM_TOKEN_SECRET)
      if (!payload || payload.scope !== STREAM_SCOPE) return null
      return payload
    } catch (e) {
      return null
    }
  }

  get ttlSeconds () {
    return STREAM_TTL_SECONDS
  }
}

const videoStreamTokenService = new VideoStreamTokenService()

export { videoStreamTokenService, STREAM_TTL_SECONDS }
export default videoStreamTokenService
