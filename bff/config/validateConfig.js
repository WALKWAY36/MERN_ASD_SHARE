/**
 * Проверка конфигурации при старте.
 *
 * Секреты не имеют значений по умолчанию: без них сетевой запуск BFF
 * прекращается. Сообщение об ошибке содержит только имена переменных и
 * никогда — сами значения.
 */

const REQUIRED_VARIABLES = [
  'STREAM_TOKEN_SECRET', 'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'ML_SERVICE_TOKEN',
  'FILE_PATH',
  'STATIC_PATH',
  'DB_PATH',
  'DATASET_DIR',
  'CORS_ALLOWED_ORIGINS'
]

const SECRET_MIN_LENGTH = 16

const SECRET_VARIABLES = ['STREAM_TOKEN_SECRET', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'ML_SERVICE_TOKEN']

const PLACEHOLDER_VALUES = new Set([
  'changeme',
  'change-me',
  'change_me',
  'secret',
  'password',
  'jwt-secret-access-token',
  'jwt-secret-refresh-token',
  'your-secret',
  'test'
])

function isPlaceholder (value) {
  const normalized = String(value).trim().toLowerCase()
  return (
    normalized.startsWith('<') ||
    normalized.startsWith('your-') ||
    PLACEHOLDER_VALUES.has(normalized)
  )
}

function validateConfig (env = process.env) {
  const missing = REQUIRED_VARIABLES.filter(name => {
    const value = env[name]
    return value === undefined || String(value).trim() === ''
  })

  if (missing.length > 0) {
    throw new Error(
      `Ошибка конфигурации: не заданы обязательные переменные окружения: ${missing.join(', ')}. ` +
        'Скопируйте .env.example в .env и заполните значения.'
    )
  }

  if (!['local', 'production'].includes(env.APP_ENV) ||
      !['true', 'false'].includes(env.HTTPS_ENABLED) ||
      !['true', 'false'].includes(env.TRUST_PROXY) ||
      (env.APP_ENV === 'production' && env.HTTPS_ENABLED !== 'true')) {
    throw new Error('Check APP_ENV, HTTPS_ENABLED and TRUST_PROXY. Production requires HTTPS.')
  }
  if (new Set(SECRET_VARIABLES.map(key => env[key])).size !== SECRET_VARIABLES.length) {
    throw new Error('Service and signing secrets must be distinct')
  }
  const weak = SECRET_VARIABLES.filter(name => {
    const value = String(env[name]).trim()
    return value.length < SECRET_MIN_LENGTH || isPlaceholder(value)
  })

  if (weak.length > 0) {
    throw new Error(
      `Ошибка конфигурации: секреты должны быть заданы в окружении, иметь длину не менее ${SECRET_MIN_LENGTH} символов и не быть заглушками: ${weak.join(', ')}.`
    )
  }

  const hasSuperuserLogin = Boolean(env.SUPERUSER_LOGIN && String(env.SUPERUSER_LOGIN).trim())
  const superuserPass = env.SUPREUSER_PASS || env.SUPERUSER_PASS
  const hasSuperuserPass = Boolean(superuserPass && String(superuserPass).trim())
  if (hasSuperuserLogin !== hasSuperuserPass) {
    throw new Error(
      'Ошибка конфигурации: SUPERUSER_LOGIN и SUPREUSER_PASS должны быть заданы вместе либо отсутствовать оба.'
    )
  }

  const origins = String(env.CORS_ALLOWED_ORIGINS)
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)

  if (origins.length === 0) {
    throw new Error('Ошибка конфигурации: CORS_ALLOWED_ORIGINS не должен быть пустым.')
  }

  if (origins.includes('*')) {
    throw new Error(
      'Ошибка конфигурации: CORS_ALLOWED_ORIGINS не должен содержать "*" вместе с credentials.'
    )
  }

  const invalidOrigins = origins.filter(origin => {
    try {
      const url = new URL(origin)
      return url.origin !== origin || origin.includes('*') ||
        !(url.protocol === 'https:' || (env.APP_ENV === 'local' && url.protocol === 'http:'))
    } catch { return true }
  })
  if (invalidOrigins.length > 0) {
    throw new Error(
      'Ошибка конфигурации: CORS_ALLOWED_ORIGINS должен содержать источники вида http(s)://host[:port].'
    )
  }

  return { ok: true, corsOrigins: origins }
}

export { validateConfig, REQUIRED_VARIABLES, SECRET_MIN_LENGTH }
