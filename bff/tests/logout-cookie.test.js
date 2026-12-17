import './helpers/env.js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { clearStreamCookie } from '../utils/logoutCookie.js'

/**
 * Регрессия: очистка cookie `videoStream` с исходным Path при logout.
 *
 * Cookie `videoStream` выдавался методом `issueStreamToken` с
 * `path: /api/video/stream/${file._id}`, поэтому при выходе из
 * системы его нужно очищать с тем же Path, иначе браузер не
 * отправит Set-Cookie с истёкшим сроком на этот путь.
 */

function createResponse () {
  const headers = {}

  const res = {
    headersSent: false,
    getHeader (name) {
      return headers[name.toLowerCase()]
    },
    getHeaderNames () {
      return Object.keys(headers)
    },
    setHeader (name, value) {
      headers[name.toLowerCase()] = String(value)
    }
  }

  res.clearCookie = (name, options = {}) => {
    const path = options.path || ''
    const expires = new Date(1).toISOString()
    res.setHeader(
      'Set-Cookie',
      `${name}=${encodeURIComponent('')}; Expires=${expires}; Path=${encodeURIComponent(path)}`
    )
  }

  return res
}

describe('SCRUM-8: регрессия очистки cookie videoStream при logout', () => {
  it('очищает videoStream с Path, построенным из fileId', () => {
    const res = createResponse()

    clearStreamCookie(res, '67890')

    const setCookies = res.getHeaderNames()
      .map(name => res.getHeader(name))
      .filter(value => value != null)

    assert.equal(setCookies.length, 1, 'Ожидается одна очистка videoStream')
    assert.ok(setCookies[0].includes('videoStream='), 'Очищается cookie videoStream')
    assert.ok(setCookies[0].includes(
      `Path=${encodeURIComponent('/api/video/stream/67890')}`
    ), 'Очищается с Path /api/video/stream/${fileId}')
  })

  it('не пишет Set-Cookie, если fileId не передан', () => {
    const res = createResponse()

    clearStreamCookie(res)

    const setCookies = res.getHeaderNames()
      .map(name => res.getHeader(name))
      .filter(value => value != null)

    assert.equal(setCookies.length, 0, 'Файл идентификатор не задан — очистка не выполняется')
  })
})
