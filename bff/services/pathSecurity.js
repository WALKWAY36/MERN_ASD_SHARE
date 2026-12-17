import fs from 'fs'
import path from 'path'
import { ApiError } from '../exceptions/apiError.js'

/**
 * Единый слой проверки путей.
 *
 * Все операции с файловой системой, которые затрагивают пользовательские
 * данные, должны проходить через этот модуль. Он гарантирует, что итоговый
 * путь остаётся внутри каталога-владельца, а также отсекает имена, которые
 * могут привести к выходу за пределы каталога или к неоднозначности на
 * разных файловых системах.
 */

export const MAX_NAME_LENGTH = 255

// Символы, запрещённые в Windows и опасные при склейке путей.
const FORBIDDEN_NAME_CHARS = /[\u0000-\u001f<>:"|?*\\/]/
// Зарезервированные имена устройств Windows (CON, NUL, COM1, ...).
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isWindows = () => process.platform === 'win32'

function badPath (message = 'Недопустимый путь') {
  return ApiError.BadRequest(message)
}

function comparablePath (value) {
  const resolved = path.resolve(value)
  return isWindows() ? resolved.toLowerCase() : resolved
}

/**
 * Проверяет, что target находится внутри base (или совпадает с ним).
 * Сравнение регистронезависимо на Windows.
 */
export function isPathInside (baseDir, targetPath) {
  const base = comparablePath(baseDir)
  const target = comparablePath(targetPath)
  const relative = path.relative(base, target)
  if (relative === '') return true
  if (path.isAbsolute(relative)) return false
  return relative !== '..' && !relative.startsWith(`..${path.sep}`)
}

function assertInside (baseDir, targetPath) {
  if (!isPathInside(baseDir, targetPath)) {
    throw badPath('Путь выходит за пределы каталога пользователя')
  }
}

/**
 * Проверяет имя файла/каталога, которое приходит от пользователя.
 * Разделители пути, `..`, управляющие символы, зарезервированные имена
 * Windows и завершающие точки/пробелы запрещены.
 */
export function sanitizeEntryName (name, { maxLength = MAX_NAME_LENGTH } = {}) {
  if (typeof name !== 'string') {
    throw badPath('Недопустимое имя файла')
  }
  if (name.length === 0) {
    throw badPath('Имя файла не может быть пустым')
  }
  if (name !== name.trim()) {
    throw badPath('Имя файла не может начинаться или заканчиваться пробелом')
  }
  if (Buffer.byteLength(name, 'utf8') > maxLength) {
    throw badPath('Слишком длинное имя файла')
  }
  if (name === '.' || name === '..') {
    throw badPath('Недопустимое имя файла')
  }
  if (FORBIDDEN_NAME_CHARS.test(name)) {
    throw badPath('Имя файла содержит недопустимые символы')
  }
  if (/[. ]$/.test(name)) {
    throw badPath('Имя файла не может заканчиваться точкой или пробелом')
  }
  if (name.toLowerCase() === '.uploads' || WINDOWS_RESERVED_NAME.test(name)) {
    throw badPath('Зарезервированное имя файла')
  }
  return name
}

export function assertUuid (value, message = 'Некорректный идентификатор') {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw badPath(message)
  }
  return value
}

export function assertUserIdentifier (userId) {
  return assertUuid(userId, 'Некорректный идентификатор пользователя')
}

function lstatOrNull (target) {
  try {
    return fs.lstatSync(target)
  } catch (e) {
    return null
  }
}

/**
 * Проверяет, что файл существует и является регулярным файлом.
 * Возвращает null, если файла нет.
 */
export function assertFileExists (filePath) {
  const stat = lstatOrNull(filePath)
  if (!stat) return null
  if (stat.isDirectory()) return null
  if (!stat.isFile()) return null
  return stat
}

/**
 * Проверяет, что каталог существует и является каталогом.
 * Возвращает null, если каталога нет.
 */
export function assertDirectoryExists (dirPath) {
  const stat = lstatOrNull(dirPath)
  if (!stat || !stat.isDirectory()) return null
  return stat
}
