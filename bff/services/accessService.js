import { File } from '../models/index.js'
import { ApiError } from '../exceptions/apiError.js'
import { authMiddleware } from '../middleware/auth.middleware.js'
import { assertUserIdentifier } from './pathSecurity.js'

/**
 * Единая точка проверки прав на объекты.
 *
 * Пользователь всегда берётся из проверенной сессии (req.user), а не из
 * тела/query/URL запроса. Для чужого объекта возвращается 404, чтобы не
 * раскрывать факт его существования.
 */

export function requireSession (req, res, next) {
  if (!/^Bearer [^ ]+$/i.test(req.headers.authorization || '')) {
    return next(ApiError.UnauthorizedError())
  }
  return authMiddleware(req, res, error => {
    if (error) return next(error)
    try {
      assertUserIdentifier(req.user?.id)
    } catch {
      return next(ApiError.UnauthorizedError())
    }
    return next()
  })
}

class AccessService {
  async findOwnedFile (fileId, userId) {
    if (!fileId || typeof fileId !== 'string' || !userId) return null
    return File.findOne({ where: { _id: fileId, user: userId } })
  }

  async requireOwnedFile (fileId, userId) {
    const file = await this.findOwnedFile(fileId, userId)
    if (!file) {
      throw ApiError.NotFound('Файл не найден')
    }
    return file
  }

  async requireOwnedDirectory (dirId, userId) {
    const directory = await this.requireOwnedFile(dirId, userId)
    if (directory.type !== 'dir') {
      throw ApiError.BadRequest('Родительский каталог не найден')
    }
    return directory
  }

  isOwner (file, userId) {
    return Boolean(file && userId && String(file.user) === String(userId))
  }

  /**
   * Проверка доступа к заданию анализа: задание всегда привязано к файлу,
   * а файл — к владельцу.
   */
  async requireOwnedAnalysisJob (fileId, userId) {
    return this.requireOwnedFile(fileId, userId)
  }
}

const accessService = new AccessService()

export { accessService }
