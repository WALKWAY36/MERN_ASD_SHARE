import fs from 'fs'
import os from 'os'
import path from 'path'

/**
 * Тестовое окружение должно быть задано до импорта приложения,
 * поэтому этот модуль импортируется первым в каждом тестовом файле.
 */
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'asd-share-tests-'))


fs.mkdirSync(path.join(TEST_ROOT, 'files'), { recursive: true })
fs.mkdirSync(path.join(TEST_ROOT, 'static'), { recursive: true })
fs.mkdirSync(path.join(TEST_ROOT, 'dataset'), { recursive: true })

process.env.STREAM_TOKEN_SECRET = 'test-only-stream-secret-value'
process.env.DOTENV_CONFIG_PATH = path.join(TEST_ROOT, 'no-dotenv')
process.env.APP_ENV = 'local'
process.env.HTTPS_ENABLED = 'false'
process.env.TRUST_PROXY = 'false'
process.env.NODE_ENV = 'test'
process.env.SERVER_PORT = '0'
process.env.JWT_ACCESS_SECRET = 'test-only-jwt-access-secret-value'
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-value'
process.env.ML_SERVICE_TOKEN = 'test-only-ml-service-token-value'
process.env.FILE_PATH = path.join(TEST_ROOT, 'files')
process.env.STATIC_PATH = path.join(TEST_ROOT, 'static')
process.env.DB_PATH = ':memory:'
process.env.DATASET_DIR = path.join(TEST_ROOT, 'dataset')
process.env.CORS_ALLOWED_ORIGINS = 'http://allowed.example'
process.env.ML_API_URL = 'http://127.0.0.1:59999'

export { TEST_ROOT }
