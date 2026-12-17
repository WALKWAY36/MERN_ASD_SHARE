import fetch from 'node-fetch'

// Таймаут опроса глобального статуса ML. Без него поллинг в UI висит на 500 forever.
const STATUS_TIMEOUT_MS = 10000

const ML_DOWN = {
  ml_available: false,
  is_analyzing: false,
  progress: 0,
  current_video: null,
  error: 'ML API не отвечает'
}

class MLservice {
  ML_API_URL = process.env.ML_API_URL || 'https://127.0.0.1:5010'

  // Живые ML-задачи: fileId -> состояние задачи.
  jobs = new Map()

  // Очистка завершённых и упавших задач.
  _cleanupTimer = null

  constructor () {
    this._cleanupTimer = setInterval(() => {
      const now = Date.now()
      for (const [fileId, job] of this.jobs) {
        if (job.resolved && now - job.startedAt > 60000) {
          this.jobs.delete(fileId)
        }
      }
    }, 5000)
  }

  destroy () {
    if (this._cleanupTimer) clearInterval(this._cleanupTimer)
  }

  async movment_analyze (userId, videoPath) {
    const response = await fetch(`${this.ML_API_URL}/api/mv_analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        user_id: userId,
        video_path: videoPath
      }),
      timeout: 600000
    })

    if (!response.ok) {
      throw new Error(
        `ML API error: ${response.status} ${response.statusText}`
      )
    }

    const data = await response.json()

    // Добавляем интерпретацию результата
    return {
      ...data,
      timestamp: new Date().toISOString()
    }
  }

  /**
   * Запуск анализа в фоне. ML-анализ длится минуты: BFF отвечает сразу
   * статусом задачи, а UI поллинит его через getStatus.
   * Возвращает { fileId, status: 'queued' } — POST не ждёт ответа от ML.
   */
  startAnalysis (userId, videoPath) {
    const fileId = `${userId}:${videoPath}`
    const existing = this.jobs.get(fileId)
    if (existing) return existing

    const job = { fileId, startedAt: Date.now(), status: 'queued' }
    this.jobs.set(fileId, job)

    const promise = this.movment_analyze(userId, videoPath)
      .then(result => {
        job.status = 'completed'
        job.result = result
        job.resolved = true
        return job
      })
      .catch(error => {
        job.status = 'failed'
        job.error = error.message
        job.resolved = true
        return job
      })

    return { fileId, status: 'queued' }
  }

  /**
   * Текущая задача fileId. null, если задачи нет.
   */
  jobFor (fileId) {
    return this.jobs.get(fileId) || null
  }

  /**
   * Глобальный статус ML-сервера. Возвращает объект, а не бросок:
   * если ML недоступен, UI должен показать «ML не отвечает», а не
   * висеть на 500 forever.
   */
  getStatus () {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS)

    return fetch(`${this.ML_API_URL}/api/mv_analyze/status`, {
      signal: controller.signal
    })
      .then(async response => {
        clearTimeout(timeoutId)

        if (!response.ok) {
          throw new Error(
            `ML API error: ${response.status} ${response.statusText}`
          )
        }

        const data = await response.json()
        return { ...data, ml_available: true }
      })
      .catch(() => {
        clearTimeout(timeoutId)
        return ML_DOWN
      })
  }

  /**
   * Предсказание ML — это допуск, а не результат: метрики аналитики
   * есть и при недоступном ML, но без успешного предсказания аналитика
   * считать готовой к показу нельзя.
   */
  async getMLPrediction (userId, videoId) {
    const timeout = 5000 // 5 секунд

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), timeout)

      const response = await fetch(`${this.ML_API_URL}/api/predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          user_id: userId,
          video_name: videoId
        }),
        signal: controller.signal
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(
          `ML API error: ${response.status} ${response.statusText}`
        )
      }

      const data = await response.json()

      // Добавляем интерпретацию результата
      return {
        ...data,
        interpretation: this.interpretPrediction(data),
        timestamp: new Date().toISOString()
      }
    } catch (error) {
      clearTimeout(timeoutId)
      throw new Error(
        `Предсказание ML недоступно (ML API не отвечает): ${error.message}`
      )
    }
  }

  // Функция для интерпретации предсказания
  interpretPrediction (mlData) {
    const { prediction, confidence, probability_normal, probability_asd } =
      mlData

    let riskLevel = 'неизвестно'
    let recommendation = ''

    if (prediction === 'Норма') {
      riskLevel = confidence > 0.9 ? 'низкий' : 'средний'
      recommendation =
        confidence > 0.9
          ? 'Низкий риск. Рекомендуется регулярное наблюдение.'
          : 'Умеренный риск. Рекомендуется дополнительное обследование.'
    } else {
      riskLevel = confidence > 0.9 ? 'высокий' : 'средний'
      recommendation = 'Рекомендуется консультация специалиста.'
    }

    return {
      risk_level: riskLevel,
      confidence_level:
        confidence > 0.95 ? 'высокая' : confidence > 0.8 ? 'средняя' : 'низкая',
      recommendation: recommendation,
      probability_normal: probability_normal,
      probability_asd: probability_asd
    }
  }
}

const mlService = new MLservice()

export { mlService }
