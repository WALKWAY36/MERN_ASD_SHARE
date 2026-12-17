import fs from 'fs'
import path from 'path'
import { File } from '../models/index.js'
import { accessService } from '../services/accessService.js'
import { fileService } from '../services/fileService.js'
import { videoStreamTokenService } from '../services/videoStreamTokenService.js'
import { ApiError } from '../exceptions/apiError.js'

const CONTENT_TYPE = 'video/mp4'

function parseRangeHeader (rangeHeader, fileSize) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim())
  if (!match) return null

  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null

  let start
  let end

  if (rawStart === '') {
    // Суффиксный диапазон: bytes=-500 (последние 500 байт).
    const suffixLength = Number(rawEnd)
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return null
    start = Math.max(0, fileSize - suffixLength)
    end = fileSize - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? fileSize - 1 : Number(rawEnd)
    if (!Number.isInteger(start) || !Number.isInteger(end)) return null
  }

  if (start < 0 || end < start || start >= fileSize) return null
  if (end >= fileSize) end = fileSize - 1

  return { start, end }
}

function sendError (res, error, fallbackMessage) {
  if (res.headersSent) {
    res.end()
    return
  }
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: error.message })
  }
  console.error(fallbackMessage)
  return res.status(500).json({ error: fallbackMessage })
}

class VideoController {
  /**
   * Выдаёт короткоживущий токен на чтение потока конкретного файла.
   * Доступен только владельцу.
   */
  async issueStreamToken (req, res) {
    try {
      const file = await accessService.requireOwnedFile(req.params.fileId, req.user.id)
      const expiresIn = videoStreamTokenService.ttlSeconds
      res.set('Cache-Control', 'private, no-store')
      res.cookie('videoStream', videoStreamTokenService.issue(req.user.id, file._id), {
        httpOnly: true,
        secure: CONFIG.httpsEnabled,
        sameSite: 'lax',
        path: `/api/video/stream/${file._id}`,
        maxAge: expiresIn * 1000
      })
      return res.json({ expiresIn })
    } catch (e) {
      return sendError(res, e, 'Не удалось выдать токен на просмотр')
    }
  }

  async streamVideo (req, res) {
    try {
      const { fileId } = req.params

      // Пользователь определяется только по подписанному токену сессии
      // (Authorization или короткоживущий stream-токен), не по URL.
      const token = req.cookies.videoStream
      const payload = req.user ? { sub: req.user.id, fileId } : videoStreamTokenService.verify(token)
      if (!payload || payload.fileId !== String(fileId)) {
        throw ApiError.UnauthorizedError()
      }

      const file = await accessService.requireOwnedFile(fileId, payload.sub)

      const videoPath = fileService.getAnalysisVideoPath(file)
      if (!fs.existsSync(videoPath)) {
        throw ApiError.NotFound('Видео не найдено')
      }

      const stat = fs.statSync(videoPath)
      if (!stat.isFile()) {
        throw ApiError.NotFound('Видео не найдено')
      }
      const fileSize = stat.size
      const range = req.headers.range

      if (range) {
        const parsed = parseRangeHeader(range, fileSize)
        if (!parsed) {
          res.setHeader('Content-Range', `bytes */${fileSize}`)
          return res.status(416).json({ error: 'Range Not Satisfiable' })
        }

        const { start, end } = parsed
        const chunksize = end - start + 1

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': CONTENT_TYPE,
          'Cache-Control': 'private, no-store'
        })

        const stream = fs.createReadStream(videoPath, {
          start,
          end,
          highWaterMark: 64 * 1024
        })
        stream.on('error', () => {
          console.error('Video stream read failed')
          res.destroy()
        })
        return stream.pipe(res)
      }

      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': CONTENT_TYPE,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, no-store'
      })

      const stream = fs.createReadStream(videoPath)
      stream.on('error', () => {
        console.error('Video stream read failed')
        res.destroy()
      })
      return stream.pipe(res)
    } catch (error) {
      return sendError(res, error, 'Ошибка чтения видео')
    }
  }

  async getVideoMetadata (req, res) {
    try {
      const { fileId } = req.params
      const file = await accessService.requireOwnedFile(fileId, req.user.id)
      const videoPath = fileService.getAnalysisVideoPath(file)

      if (!fs.existsSync(videoPath)) {
        throw ApiError.NotFound('Видео не найдено')
      }

      const { execFile } = require('child_process')
      execFile(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          videoPath
        ],
        (error, stdout) => {
          if (error) {
            return res.json({
              duration: 0,
              size: file.size,
              mimeType: CONTENT_TYPE
            })
          }

          return res.json({
            duration: parseFloat(stdout),
            size: file.size,
            mimeType: CONTENT_TYPE,
            name: file.name
          })
        }
      )
    } catch (error) {
      return sendError(res, error, 'Ошибка получения метаданных')
    }
  }
}

const videoController = new VideoController()

export { videoController }
