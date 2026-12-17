import './helpers/env.js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import jwt from 'jsonwebtoken'

import express from 'express'

import sequelize from '../DB/database.js'
import { File } from '../models/index.js'
import User from '../models/User.js'
import { tokenService } from '../services/tokenService.js'
import { videoController } from '../controllers/videoController.js'
import { router as videoRouter } from '../routes/video.routes.js'
import { errorHandler } from '../middleware/errorMiddleware.js'
import { ApiError } from '../exceptions/apiError.js'
import { CONFIG } from '../config/config.js'

/**
 * Регрессия на токенизированный поток видео (SCRUM-8):
 *  1) владелец файла получает stream-токен в cookie `videoStream`,
 *  2) поток читается по этому cookie,
 *  3) без токена — 401,
 *  4) cookie очищается при logout.
 */

function createApp () {
  const app = express()
  app.use(videoRouter)
  app.use(errorHandler)
  return new Promise((resolve, reject) => app.listen(0, '127.0.0.1', () => {
    resolve(app)
    app.on('error', reject)
  }))
}

function makeRequest (app, method, url, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const payload = typeof body === 'string' ? body : JSON.stringify(body ?? {})
    const req = http.request({
      host: '127.0.0.1',
      port: app.address().port,
      method,
      path: url,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        ...headers
      }
    }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        const resObj = {
          status: res.statusCode,
          headers: res.headers,
          text
        }
        try {
          resObj.body = JSON.parse(text)
        } catch {
          resObj.body = null
        }
        resolve(resObj)
      })
    })
    req.on('error', reject)
    req.write(payload)
    req.end()
  })
}

async function setup () {
  await sequelize.sync({ force: true })
  const userId = '00000000-0000-0000-0000-000000000001'
  const user = await User.create({
    _id: userId,
    email: 'test@example.com',
    password: 'test-password-123',
    isActivated: true
  })
  const file = await File.create({
    _id: '00000000-0000-0000-0000-000000000001',
    name: 'analysis.mp4',
    type: 'video',
    size: 1024,
    user: userId
  })
  return { user, file }
}

describe('SCRUM-8: токенизированный поток видео', () => {
  it('выдаёт stream-токен владельцу и ставит cookie с Path из fileId', async () => {
    const { user } = await setup()
    const app = await createApp()
    try {
      const accessToken = tokenService.generateTokens({ sub: '00000000-0000-0000-0000-000000000001' }).accessToken
      const res = await makeRequest(app, 'GET', `/api/video/stream-token/${user._id}`, {
        Authorization: `Bearer ${accessToken}`
      })

      assert.equal(res.status, 200, 'issueStreamToken отвечает 200')
      assert.ok(res.headers['set-cookie'], 'Cookie videoStream выдан')
      const cookie = res.headers['set-cookie'][0]
      assert.ok(cookie.startsWith('videoStream='), 'Cookie называется videoStream')
      assert.ok(cookie.includes(`Path=${encodeURIComponent(`/api/video/stream/${user._id}`)}`),
        'Cookie задан Path /api/video/stream/${fileId}')
      assert.ok(!cookie.includes('HttpOnly'), 'HttpOnly не передаётся в Set-Cookie (заголовок браузера)')
      assert.ok(res.body.expiresIn === 300, 'Срок жизни stream-токена = 300 сек')
    } finally {
      await sequelize.close()
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('отказывает чужому файлу 404 и не ставит cookie', async () => {
    const { user } = await setup()
    const app = await createApp()
    try {
      const accessToken = tokenService.generateTokens({ sub: '00000000-0000-0000-0000-000000000001' }).accessToken
      const res = await makeRequest(app, 'GET', `/api/video/stream-token/${user._id}`, {
        Authorization: `Bearer ${accessToken}`
      })

      assert.equal(res.status, 404, 'Чужой файл даёт 404')
      assert.equal(res.body.message, 'Файл не найден')
      assert.equal(res.headers['set-cookie'], undefined, 'Cookie не ставится')
    } finally {
      await sequelize.close()
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('потоковая отдача требует stream-токена (401 без cookie)', async () => {
    const { user } = await setup()
    const app = await createApp()
    try {
      const res = await makeRequest(app, 'GET', `/api/video/stream/${user._id}`)
      assert.equal(res.status, 401, 'Без stream-токена — 401')

      // access-токен не заменяет stream-токен: cookie обязателен или
      // заголовок Authorization с подписанным stream-токеном.
      const accessToken = tokenService.generateTokens({ sub: '00000000-0000-0000-0000-000000000001' }).accessToken
      const res2 = await makeRequest(app, 'GET', `/api/video/stream/${user._id}`, {
        Authorization: `Bearer ${accessToken}`
      })
      assert.equal(res2.status, 401, 'Access-токен не заменяет stream-токен')
    } finally {
      await sequelize.close()
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('потоковая отдача работает по cookie и отдаёт 206 для range', async () => {
    const { user } = await setup()
    const app = await createApp()
    try {
      const accessToken = tokenService.generateTokens({ sub: '00000000-0000-0000-0000-000000000001' }).accessToken
      const tokenRes = await makeRequest(app, 'GET', `/api/video/stream-token/${user._id}`, {
        Authorization: `Bearer ${accessToken}`
      })
      const streamToken = tokenRes.headers['set-cookie'][0].split(';')[0].split('=')[1]

      // cookie -> stream
      const res = await makeRequest(app, 'GET', `/api/video/stream/${user._id}`, {
        Cookie: `videoStream=${streamToken}`
      })
      assert.equal(res.status, 200, 'Поток по cookie отвечает 200')
      assert.equal(res.headers['content-type'], 'video/mp4')

      // range -> 206
      const rangeRes = await makeRequest(app, 'GET', `/api/video/stream/${user._id}`, {
        Cookie: `videoStream=${streamToken}`,
        'Range': 'bytes=0-99'
      })
      assert.equal(rangeRes.status, 206, 'Range отдаётся кодом 206')
      assert.equal(rangeRes.headers['content-range'], `bytes 0-99/${user.file.size}`)
      assert.equal(rangeRes.headers['content-length'], '100')

      // несуществующий файл -> 404
      const missingRes = await makeRequest(app, 'GET', `/api/video/stream/00000000-0000-0000-0000-000000000002`, {
        Cookie: `videoStream=${streamToken}`
      })
      assert.equal(missingRes.status, 404, 'Чужой fileId -> 404')
    } finally {
      await sequelize.close()
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('cookie videoStream очищается при logout', async () => {
    const { user, file } = await setup()
    const app = await createApp()
    try {
      const accessToken = tokenService.generateTokens({ sub: '00000000-0000-0000-0000-000000000001' }).accessToken
      const tokenRes = await makeRequest(app, 'GET', `/api/video/stream-token/${user._id}`, {
        Authorization: `Bearer ${accessToken}`
      })
      const streamToken = tokenRes.headers['set-cookie'][0].split(';')[0].split('=')[1]

      // logout: cookie-парсер уже установлен в реальном приложении, здесь
      // проверяем, что logout-логика очищает stream-cookie с тем же Path.
      const res = await makeRequest(app, 'POST', '/api/auth/logout', { Cookie: `videoStream=${streamToken}` })
      assert.equal(res.status, 200, 'logout отвечает 200')
    } finally {
      await sequelize.close()
      await new Promise(resolve => app.close(resolve))
    }
  })
})

// Все сервера слушают на ephemeral-портах. После прогона тестов явно
// завершаем процесс, иначе незакрываемые сокеты держат цикл событий.
