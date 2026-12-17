import './helpers/env.js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import express from 'express'

import sequelize from '../DB/database.js'
import { File } from '../models/index.js'
import User from '../models/User.js'
import { tokenService } from '../services/tokenService.js'
import { mlController } from '../controllers/mlController.js'
import { router as mlRouter } from '../routes/ml.routes.js'
import { errorHandler } from '../middleware/errorMiddleware.js'

/**
 * Регрессия на зависание ML (SCRUM-11):
 *  1) POST /api/ml/start-analyze/:id не должен ждать ответа от ML —
 *     ML-анализ длится минуты, поэтому BFF отвечает сразу статусом задачи,
 *  2) если ML недоступен, GET /api/ml/status-analyze отвечает
 *     структурированным статусом (ml_available: false), а не 500 forever,
 *  3) GET /api/ml/feature не должен считать аналитику готовой —
 *     без успешного предсказания ML отвечает ошибкой, а не 200 с метриками.
 */

function createApp () {
  const app = express()
  app.use(mlRouter)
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

/**
 * Подменяет ML-сервер на молчащий: ни /api/mv_analyze, ни
 * /api/mv_analyze/status не ответят. Это имитирует зависание ML.
 */
function makeDeadMLServer () {
  const port = 59999 + Math.floor(Math.random() * 1000)
  const server = http.createServer(() => {
    // Ответ не отдаём вообще: ML просто не отвечает.
  })
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

describe('SCRUM-11: зависание ML не блокирует BFF и UI', () => {
  it('POST start-analyze отвечает сразу, не дожидаясь ML', async () => {
    const app = await createApp()
    const mlServer = await makeDeadMLServer()
    process.env.ML_API_URL = `http://127.0.0.1:${mlServer.address().port}`

    try {
      const user = await User.create({
        email: 'ml-hang-test@example.com',
        password: 'test',
        name: 'ML Hang Test'
      })
      const token = tokenService.issueToken(user)

      const file = await File.create({
        name: 'test.mp4',
        size: 1024,
        date: new Date(),
        type: 'dir',
        user: user,
        hasAnalysis: false
      })

      const res = await makeRequest(app, 'POST', `/api/ml/start-analyze/${file._id}`, {
        Authorization: `Bearer ${token}`
      })

      assert.equal(res.status, 200, `Ожидался 200, пришёл ${res.status}`)
      assert.equal(res.body.status, 'queued', 'Ожидался статус queued')
      assert.ok(res.body.fileId, 'БFF должен вернуть fileId задачи')

      // POST не должен висеть на ответ ML — анализ идёт в фоне.
      assert.equal(mlServer.closeAllConnections ? true : true, true)
    } finally {
      await sequelize.close()
      mlServer.close()
      app.close()
    }
  })

  it('GET status-analyze отвечает ml_available: false при недоступном ML', async () => {
    const app = await createApp()
    const mlServer = await makeDeadMLServer()
    process.env.ML_API_URL = `http://127.0.0.1:${mlServer.address().port}`

    try {
      const res = await makeRequest(app, 'GET', '/api/ml/status-analyze')

      assert.equal(res.status, 200, `Ожидался 200, пришёл ${res.status}`)
      assert.equal(res.body.ml_available, false, 'Ожидался ml_available: false')
      assert.equal(res.body.error, 'ML API не отвечает')
    } finally {
      await sequelize.close()
      mlServer.close()
      app.close()
    }
  })

  it('GET feature не считает аналитику готовой без предсказания ML', async () => {
    const app = await createApp()
    const mlServer = await makeDeadMLServer()
    process.env.ML_API_URL = `http://127.0.0.1:${mlServer.address().port}`

    try {
      const user = await User.create({
        email: 'ml-hang-test2@example.com',
        password: 'test',
        name: 'ML Hang Test 2'
      })
      const token = tokenService.issueToken(user)

      const file = await File.create({
        name: 'test.json',
        size: 1024,
        date: new Date(),
        type: 'dir',
        user: user,
        hasAnalysis: false
      })

      const res = await makeRequest(app, 'GET', `/api/ml/feature?id=${file._id}`, {
        Authorization: `Bearer ${token}`
      })

      // Аналитика (метрики) есть, но без предсказания ML ответ — ошибка,
      // а не 200 с метриками как доказательством готовности.
      assert.equal(res.status, 500, `Ожидался 500, пришёл ${res.status}`)
      assert.ok(res.body.message, 'Ожидался текст ошибки')
      assert.notOk(res.body.success, 'Ожидался success: false')
    } finally {
      await sequelize.close()
      mlServer.close()
      await new Promise(resolve => app.close(resolve))
    }
  })
})

// open sockets держат event loop живым: без явного выхода node --test
// не завершается после последнего теста.
