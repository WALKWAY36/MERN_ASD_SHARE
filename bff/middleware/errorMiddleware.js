import { ApiError } from "../exceptions/apiError.js"

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err)
    }
    if (err instanceof ApiError) {
        return res.status(err.status).json({ message: err.message, errors: err.errors })
    }
    return res.status(500).json({ message: 'Непредвиденная ошибка' })
}

export { errorHandler }