import React, { useEffect, useRef, useState } from 'react'
import './VideoPlayerModal.css'
import { API_URL } from '../../../../config'

export const VideoPlayerModal = ({ file, userId, token, onClose }) => {
  const [videoUrl, setVideoUrl] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const videoRef = useRef(null)

  useEffect(() => {
    // Поток защищён короткоживущим stream-токеном, а не ссылкой в URL:
    // 1) владелец файла получает токен на просмотр,
    // 2) браузер сам отправляет его (cookie `videoStream`) при запросе
    //    потока — <video> не умеет отправлять заголовок Authorization.
    let cancelled = false
    let streamTokenRequest

    const start = async () => {
      try {
        streamTokenRequest = fetch(`${API_URL}/api/video/stream-token/${file._id}`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      } catch (e) {
        if (!cancelled) setError('Не удалось выдать токен на просмотр')
        setIsLoading(false)
        return
      }

      try {
        await streamTokenRequest
        // Поток — с cookie, выданным в первом шаге.
        const streamResponse = await fetch(`${API_URL}/api/video/stream/${file._id}`, {
          credentials: 'include'
        })
        if (!streamResponse.ok) throw new Error('Ошибка загрузки видео')
        const arrayBuffer = await streamResponse.arrayBuffer()
        const blob = new Blob([arrayBuffer], { type: 'video/mp4' })
        const url = URL.createObjectURL(blob)
        setVideoUrl(url)
        setIsLoading(false)
      } catch (e) {
        if (cancelled) return
        setError(e.message)
        setIsLoading(false)
      }
    }

    start()

    // Обработчик закрытия по ESC
    const handleEsc = e => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleEsc)

    return () => {
      cancelled = true
      window.removeEventListener('keydown', handleEsc)
      URL.revokeObjectURL(videoUrl)
      // Останавливаем видео при закрытии
      if (videoRef.current) {
        videoRef.current.pause()
        videoRef.current.src = ''
      }
    }
  }, [file._id, onClose, token])

  // Обработчик клика по фону
  const handleBackdropClick = e => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  return (
    <div className="video-modal-overlay" onClick={handleBackdropClick}>
      <div className="video-modal-container">
        <div className="video-modal-header">
          <h3 className="video-modal-title">{file.name}</h3>
          <button className="video-modal-close" onClick={onClose}>×</button>
        </div>

        <div className="video-modal-body">
          {isLoading ? (
            <div className="video-loading">
              <div className="spinner"></div>
              <p>Загрузка видео...</p>
            </div>
          ) : error ? (
            <div className="video-error">
              <p>Ошибка загрузки видео: {error}</p>
              <button onClick={() => window.location.reload()}>Повторить</button>
            </div>
          ) : (
            <video
              ref={videoRef}
              className="video-player"
              controls
              autoPlay
              preload="metadata"
              playsInline
              onLoadedMetadata={(event) => setIsLoading(false)}
              onError={() => setError('Не удалось загрузить видео')}
            >
              <source src={videoUrl} type="video/mp4" />
              <source src={videoUrl} type="video/webm" />
              <source src={videoUrl} type="video/quicktime" />
              Ваш браузер не поддерживает видео тег.
            </video>
          )}
        </div>

        <div className="video-modal-footer">
          <div className="video-info">
            <span>Размер: {(file.size / (1024 * 1024)).toFixed(2)} MB</span>
            <span>Тип: {file.type || 'video'}</span>
          </div>
          <button className="video-download-btn" onClick={() => {
            window.open(`${API_URL}/api/video/stream/${file._id}`, '_blank');
          }}>
            Скачать видео
          </button>
        </div>
      </div>
    </div>
  )
}
