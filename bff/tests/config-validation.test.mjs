import './helpers/env.js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { validateConfig } from '../config/validateConfig.js'

/**
 * Регрессия на бан шаблонов JWT-ключей.
 *
 * Значения вида jwt-secret-access-token / jwt-secret-refresh-token
 * не могут использоваться как секреты: они являются заглушками
 * (template keys) и не дают защиты.
 */

describe('SCRUM-11: бан шаблонов JWT-ключей', () => {
  it('отклоняет jwt-secret-access-token', () => {
    const env = { ...process.env, JWT_ACCESS_SECRET: 'jwt-secret-access-token' }
    assert.throws(
      () => validateConfig(env),
      err => err instanceof Error &&
        /JWT_ACCESS_SECRET/.test(err.message) &&
        /заглушками/.test(err.message)
    )
  })

  it('отклоняет jwt-secret-refresh-token', () => {
    const env = { ...process.env, JWT_REFRESH_SECRET: 'jwt-secret-refresh-token' }
    assert.throws(
      () => validateConfig(env),
      err => err instanceof Error &&
        /JWT_REFRESH_SECRET/.test(err.message) &&
        /заглушками/.test(err.message)
    )
  })

  it('принимает значения длиннее 16 символов', () => {
    const env = {
      ...process.env,
      JWT_ACCESS_SECRET: 'real-long-jwt-access-secret-value-16',
      JWT_REFRESH_SECRET: 'real-long-jwt-refresh-secret-value-16'
    }
    assert.ok(validateConfig(env).ok)
  })
})
