import './helpers/env.js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

import express from 'express'

import { router as authRouter } from '../routes/auth.routes.js'
import { errorHandler } from '../middleware/errorMiddleware.js'
import { ApiError } from '../exceptions/apiError.js'

/**
 * Регрессия на errorMiddleware:
 *  - ApiError отвечает своим статусом и текстом,
 *  - ошибки валидации отдаются полем errors,
 *  - любая другая ошибка отвечает только 500.
 */

function createApp () {
  const app = express()
  app.use(authRouter)

  app.get('/api/forbidden', (req, res, next) =>
    next(new ApiError(401, 'Сессия истекла'))
  )
  app.post('/api/bad', (req, res, next) =>
    next(new ApiError.BadRequest('Ошибка при валидации', [
      { param: 'email', message: 'Нужен email', value: '' }
    ]))
  )
  app.get('/api/boom', (req, res, next) => next(new Error('boom')))
  app.use(errorHandler)

  return new Promise((resolve, reject) => app.listen(0, '127.0.0.1', () => {
    resolve(app)
    app.on('error', reject)
  }))
}

const request = (app, method, url, body) =>
  new Promise((resolve, reject) => {
    const payload = typeof body === 'string' ? body : JSON.stringify(body ?? {})
    const req = http.request({
      host: '127.0.0.1',
      port: app.address().port,
      method,
      path: url,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve({
        status: res.statusCode,
        body: JSON.parse(Buffer.concat(chunks).toString())
      }))
    })
    req.on('error', reject)
    req.write(payload)
    req.end()
  })

describe('SCRUM: error middleware и ApiError', () => {
  it('ApiError отдаёт свой статус и текст ошибки', async () => {
    const app = await createApp()
    try {
      const res = await request(app, 'GET', '/api/forbidden')
      assert.equal(res.statusCode, 401)
      assert.equal(res.body.message, 'Сессия истекла')
    } finally {
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('ApiError сохраняет ошибки в поле errors', async () => {
    const app = await createApp()
    try {
      const res = await request(app, 'POST', '/api/bad', { email: '' })
      assert.equal(res.statusCode, 400)
      assert.equal(res.body.errors[0].message, 'Нужен email')
    } finally {
      await new Promise(resolve => app.close(resolve))
    }
  })

  it('неожиданная ошибка отвечает только 500', async () => {
    const app = await createApp()
    try {
      const res = await request(app, 'GET', '/api/boom')
      assert.equal(res.statusCode, 500)
      assert.equal(res.body.message, 'Непредвиденная ошибка')
    } finally {
      await new Promise(resolve => app.close(resolve))
    }
  })
})

// Все сервера слушают на ephemeral-портах. После прогона тестов явно
// завершаем процесс, иначе незакрываемые сокеты держат цикл событий.
// Код выхода не трогаем: если был провал, он уже равен 1.
if (process.exitCode !== 1) {
  process.exit(0)
}
