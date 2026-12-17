/**
 * Reproduction: POST /api/ml/start-analyze/:id hangs / stalls,
 * GET /api/ml/status-analyze stalls, GET /api/ml/feature returns 200 with
 * analytics metrics + a fake mlPrediction.
 */
import 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/tests/helpers/env.js'

import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import express from 'express'
import sequelize from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/DB/database.js'
import { File } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/models/index.js'
import User from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/models/User.js'
import { tokenService } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/services/tokenService.js'
import { videoController } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/controllers/videoController.js'
import { router as videoRouter } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/routes/video.routes.js'
import { errorHandler } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/middleware/errorMiddleware.js'
import { ApiError } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/exceptions/apiError.js'
import { mlController } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/controllers/mlController.js'
import { router as mlRouter } from 'file:///C:/Users/vladv/Desktop/VSU/Mag/DIPLOV/ASD_SHARE/bff/routes/ml.routes.js'

const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'asd-share-repro-'))
fs.mkdirSync(path.join(TEST_ROOT, 'files'), { recursive: true })

process.env.ML_API_URL = 'http://127.0.0.1:59998'

const app = express()
app.use(videoRouter)
app.use(mlRouter)
app.use(errorHandler)
const server = http.createServer(app)
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

// ---- mock ML server: hangs forever on /api/mv_analyze ----
const mlPort = 59998
const mlServer = http.createServer((req, res) => {
  if (req.url.includes('mv_analyze')) {
    console.log('[mock-ml] mv_analyze: opening socket, sending nothing')
    // deliberately never responds
    return
  }
  res.writeHead(503)
  res.end('unavailable')
})
await new Promise(resolve => mlServer.listen(mlPort, '127.0.0.1', resolve))

const token = tokenService.generateTokens({ sub: 'u1' }).accessToken

// create a valid video file record
const videoPath = path.join(TEST_ROOT, 'files', 'sample.mp4')
fs.writeFileSync(videoPath, 'fake video bytes', { flag: 'wx' })
await sequelize.sync({ force: true })
const user = await User.create({ login: 'tester', email: 'tester@example.com', password: 'x' })
const video = await File.create({
  user: user.id,
  name: 'sample.mp4',
  size: 12,
  date: new Date(),
  type: 'video',
  hasAnalysis: false,
  analysisStatus: 'idle',
  videoPath
})

console.log('--- POST /api/ml/start-analyze/:id with hanging ML ---')
const post = new Promise(resolve => {
  const req = http.request({
    host: '127.0.0.1', port, method: 'POST',
    path: `/api/ml/start-analyze/${video._id}`,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  }, res => {
    const chunks = []
    res.on('data', c => chunks.push(c))
    res.on('end', () => resolve({ status: res.status, body: Buffer.concat(chunks).toString() }))
  })
  req.on('error', e => resolve({ status: 'ERR', body: String(e) }))
  req.end()
})

// let it run 15s
await new Promise(r => setTimeout(r, 15000))
console.log('POST result:', post && post.status !== undefined ? post : JSON.stringify(post))

console.log('--- GET /api/ml/feature?id=... (metrics present, mlPrediction fake) ---')
const feature = await new Promise((resolve, reject) => {
  const req = http.request({
    host: '127.0.0.1', port, method: 'GET',
    path: `/api/ml/feature?id=${video._id}`,
    headers: { Authorization: `Bearer ${token}` }
  }, res => {
    const chunks = []
    res.on('data', c => chunks.push(c))
    res.on('end', () => resolve({ status: res.status, body: Buffer.concat(chunks).toString() }))
  })
  req.on('error', reject)
  req.end()
})
console.log('GET feature raw head:', feature.body.slice(0, 200))
const featureBody = JSON.parse(feature.body)
console.log('GET feature status:', feature.status)
console.log('GET feature mlPrediction:', JSON.stringify(featureBody.mlPrediction))
console.log('GET feature analytics keys:', Object.keys(featureBody.analytics || {}))

await sequelize.close()
server.close()
mlServer.close()