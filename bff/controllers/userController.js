import { ApiError } from '../exceptions/apiError.js'
import { userService } from '../services/userService.js'
import { validationResult } from 'express-validator'
import { fileURLToPath } from 'url'
import path, { dirname } from 'path'
import { cookieOptions, clearStreams } from './sessionCookies.js'
import { refreshSeconds } from '../services/refreshLifetime.js'

function setRefreshCookie (res, token) {
  res.cookie('refreshToken', token, { ...cookieOptions(), maxAge: refreshSeconds * 1000 })
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

class UserController {
  async registration (req, res, next) {
    try {
      const errors = validationResult(req)
      if (!errors.isEmpty()) {
        return next(ApiError.BadRequest('Ошибка при валидации', errors.array().map(({ value, ...error }) => error)))
      }

      const { email, password, date, gender } = req.body
      const userData = await userService.registration(
        email,
        password,
        date,
        gender
      )
      setRefreshCookie(res, userData.refreshToken)
      return res.json(userData)
    } catch (e) {
      next(e)
    }
  }

  async login (req, res, next) {
    try {
      const { email, password } = req.body ?? {}
      const userData = await userService.login(email, password)
      setRefreshCookie(res, userData.refreshToken)
      return res.json(userData)
    } catch (e) {
      next(e instanceof ApiError ? e : new Error('Непредвиденная ошибка'))
    }
  }

  async logout (req, res, next) {
    try {
      const refreshToken = req.cookies?.refreshToken
      const token = await userService.logout(refreshToken)
      clearStreams(req, res)
      res.clearCookie('refreshToken', cookieOptions())
      return res.json(token)
    } catch (e) {
      next(e)
    }
  }

  async activate (req, res, next) {
    try {
      const activationLink = req.params.link
      await userService.activate(activationLink)
      const pathSuccessPage = path.join(
        __dirname,
        '../',
        'public',
        'success.html'
      )
      res.sendFile(pathSuccessPage)
    } catch (e) {
      next(e)
    }
  }

  async refresh (req, res, next) {
    try {
      const refreshToken = req.cookies?.refreshToken
      const userData = await userService.refresh(refreshToken)
      setRefreshCookie(res, userData.refreshToken)
      return res.json(userData)
    } catch (e) {
      next(e)
    }
  }

  async getUsers (req, res, next) {
    try {
      res.json(['123', '456'])
    } catch (e) {
      next(e)
    }
  }
}

const userController = new UserController()
export { userController }
