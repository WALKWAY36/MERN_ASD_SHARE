import React, { useState, useEffect, useCallback } from 'react';
import './file.css';
import dirLogo from '../../../../assets/img/dir.svg';
import fileLogo from '../../../../assets/img/file.svg';
import { useSelector, useDispatch } from 'react-redux';
import { pushToStack, setCurrentDir } from '../../../../reducers/fileReducer';
import { deleteFile, downloadFile } from '../../../../actions/file';
import { startAnalysis, getAnalysisStatus, getFileAnalytics } from '../../../../actions/ml';
import sizeFormat from '../../../../utils/sizeFormat';
import { auth } from '../../../../actions/user';
import { VideoAnalyticsModal } from "./VideoAnalyticsModal";
import { VideoPlayerModal } from "./VideoPlayerModal";

const POLL_INTERVAL_MS = 2000;
// Поллинг не бесконечный: если ML не отвечает, даём UI шанс
// «отвязаться» от зависшего запроса и показать ошибку пользователю.
const POLL_TIMEOUT_MS = 30000;

const File = ({ file }) => {
  const dispatch = useDispatch();
  const userId = useSelector((state) => state.user.currentUser.id);
  const currentDir = useSelector((state) => state.files.currentDir);
  const fileView = useSelector((state) => state.files.view);
  const token = useSelector((state) => state.user.token);

  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [showPlayer, setShowPlayer] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisStatus, setAnalysisStatus] = useState('idle');
  const [analysisError, setAnalysisError] = useState(null);
  const [hasAnalysis, setHasAnalysis] = useState(false);
  const [analysisFileId, setAnalysisFileId] = useState(null);

  // Проверяем расширение файла
  const fileName = file.name || '';
  const fileExt = fileName.split('.').pop()?.toLowerCase() || '';
  const isVideo = ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(fileExt);

  // Если файл уже имел анализ, помечаем его как имеющий анализ —
  // но состояние «готово» определяется фактическим завершением задачи.
  useEffect(() => {
    if (isVideo && file.hasAnalysis) {
      setHasAnalysis(true);
    }
  }, [file, isVideo]);

  /**
   * Поллинг статуса анализа.
   *
   * Статус задачи приходит в active_job: только её завершение — это
   * готовая аналитика, а не сам факт запуска (POST отвечает сразу
   * статусом задачи, чтобы не ждать ответа от ML).
   *
   * Если ML не отвечает — поллинг останавливается и пользователю
   * показывается ошибка, а не спиннер forever.
   */
  useEffect(() => {
    let interval;
    let timeout;
    let cancelled = false;

    const stop = () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout);
    };

    if (isAnalyzing) {
      interval = setInterval(async () => {
        if (cancelled) return;

        try {
          const status = await dispatch(getAnalysisStatus());

          if (status) {
            if (status.active_job) {
              const job = status.active_job;
              setAnalysisProgress(job.progress || 0);

              if (job.status === 'completed') {
                stop();
                setIsAnalyzing(false);
                setAnalysisStatus('completed');
                setHasAnalysis(true);
                setAnalyticsData(job.result);
              } else if (job.status === 'failed') {
                stop();
                setIsAnalyzing(false);
                setAnalysisStatus('failed');
                setAnalysisError(job.error || 'Анализ завершился с ошибкой');
              }
            } else if (status.ml_available === false) {
              // ML не отвечает — останавливаем поллинг и сообщаем об этом,
              // а не висим на 500 forever.
              stop();
              setIsAnalyzing(false);
              setAnalysisStatus('failed');
              setAnalysisError('ML API не отвечает');
            }
          }
        } catch (error) {
          // Ошибку не глотаем: показываем, что ML недоступен.
          stop();
          setIsAnalyzing(false);
          setAnalysisStatus('failed');
          setAnalysisError(error.message || 'Ошибка анализа');
        }
      }, POLL_INTERVAL_MS);

      // Отменяем поллинг, если ML так и не ответил —
      // иначе спиннер висит на весь срок жизни задачи ML.
      timeout = setTimeout(stop, POLL_TIMEOUT_MS);
    }

    return () => {
      stop();
    };
  }, [isAnalyzing, dispatch]);

  const startAnalysisHandler = async (e) => {
    e.stopPropagation();

    try {
      setIsAnalyzing(true);
      setAnalysisStatus('analyzing');
      setAnalysisProgress(0);
      setAnalysisError(null);
      setHasAnalysis(false);
      setAnalysisFileId(null);

      const result = await dispatch(startAnalysis(file._id));

      if (result) {
        // Запуск принят — но аналитика ещё не готова: поллинг продолжается.
        setAnalysisFileId(result.fileId);
      }
    } catch (error) {
      if (error.status === 409 || error.message?.includes('уже анализируется')) {
        setAnalysisError('Другое видео анализируется, ожидайте...');
      } else if (error.status === 503 || error.message?.includes('не отвечает')) {
        setAnalysisError('ML API не отвечает');
      } else {
        setAnalysisStatus('failed');
        setAnalysisError(error.message || 'Ошибка анализа');
      }
      setIsAnalyzing(false);
    }
  };

  const openAnalyticsHandler = async (e) => {
    e.stopPropagation();

    try {
      dispatch({ type: 'SET_LOADING', payload: true });

      const response = await dispatch(getFileAnalytics(file._id));
      setAnalyticsData(response);
      setShowAnalytics(true);

    } catch (error) {
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: {
          type: 'error',
          message: 'Не удалось загрузить аналитику файла'
        }
      });
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false });
    }
  };

  const watchVideoHandler = (e) => {
    e.stopPropagation();
    setShowPlayer(true);
  };

  function openDirHandler() {
    dispatch(auth());
    if (file.type === 'dir') {
      dispatch(pushToStack(currentDir));
      dispatch(setCurrentDir(file._id));
    }
  }

  function downloadClickHandler(e) {
    dispatch(auth());
    e.stopPropagation();
    downloadFile(file);
  }

  function deleteClickHandler(e) {
    dispatch(auth());
    e.stopPropagation();
    dispatch(deleteFile(file, userId));
  }

  // Кнопка анализа/аналитики
  const renderAnalysisButton = () => {
    if (!isVideo || file.type === 'dir') {
      return null;
    }

    if (analysisStatus === 'analyzing' || isAnalyzing) {
      return (
        <button className="file__btn file__analyzing" disabled>
          <span className="spinner-border spinner-border-sm me-1" />
          <span>{analysisProgress > 0 ? `${analysisProgress}%` : '...'}</span>
        </button>
      );
    }

    if (analysisStatus === 'completed' || hasAnalysis || file.analysisStatus === 'completed') {
      return (
        <button onClick={openAnalyticsHandler} className="file__btn  file__open">
          аналитика
        </button>
      );
    }

    if (analysisStatus === 'failed') {
      return (
        <button onClick={startAnalysisHandler} className="file__btn file__retry" title={analysisError}>
          повторить
        </button>
      );
    }

    // По умолчанию — кнопка "анализировать"
    return (
      <button onClick={startAnalysisHandler} className="file__btn file__open">
        анализировать
      </button>
    );
  };

  if (fileView === 'list') {
    return (
      <>
        <div className="file" onClick={() => openDirHandler(file)}>
          <img src={file.type === 'dir' ? dirLogo : fileLogo} alt="" className="file__img" />
          <div className="file__name">{fileName.slice(0, 20)}</div>
          <div className="file__date">{file?.date?.slice(0, 10)}</div>
          <div className="file__size">{sizeFormat(file.size)}</div>

          {file.type !== 'dir' && (
            <>
              {isVideo && (analysisStatus === 'completed' || hasAnalysis || file.analysisStatus === 'completed') && (
                <button onClick={watchVideoHandler} className="file__btn file__watch">
                  смотреть
                </button>
              )}

              {renderAnalysisButton()}

              <button onClick={downloadClickHandler} className="file__btn file__download">
                скачать
              </button>
            </>
          )}

          <button onClick={deleteClickHandler} className="file__btn file__delete">
            удалить
          </button>

          {analysisStatus === 'analyzing' && (
            <div className="file__progress-bar">
              <div className="file__progress-fill" style={{ width: `${analysisProgress}%` }} />
            </div>
          )}

          {analysisError && analysisStatus === 'analyzing' && (
            <div className="file__analysis-notice">{analysisError}</div>
          )}

          {showAnalytics && analyticsData && (
            <VideoAnalyticsModal
              fileData={analyticsData}
              onClose={() => {
                setShowAnalytics(false);
                setAnalyticsData(null);
              }}
            />
          )}

          {showPlayer && (
            <VideoPlayerModal
              file={file}
              token={token}
              userId={userId}
              onClose={() => setShowPlayer(false)}
            />
          )}

          {/* {analysisStatus === 'analyzing' && (
  <div className="file__progress-container">
    <div
      className="file__progress-fill"
      style={{ width: `${analysisProgress}%` }}
    />
          </div>

        )}
        {analysisStatus === 'analyzing' && (
  <span className="file__analysis-indicator">
    <span className="spinner-border spinner-border-sm" />
    <span className="file__progress-text">{analysisProgress}%</span>
  </span>
)} */}
        </div>

        {analysisError && analysisStatus === 'analyzing' && (
          <div className="file__analysis-notice">{analysisError}</div>
        )}
      </>
    );
  }

  if (fileView === 'plate') {
    return (
      <div className="file-plate" onClick={() => openDirHandler(file)}>
        <img src={file.type === 'dir' ? dirLogo : fileLogo} alt="" className="file-plate__img" />
        <div className="file-plate__name">{fileName}</div>

        {analysisStatus === 'analyzing' && (
          <div className="file-plate__progress">
            <div className="progress" style={{ height: '4px' }}>
              <div className="progress-bar bg-info" style={{ width: `${analysisProgress}%` }} />
            </div>
            <small className="text-muted">{analysisProgress}%</small>
          </div>
        )}

        <div className="file-plate__btns">
          {file.type !== 'dir' && (
            <>
              {isVideo && (
                <button onClick={watchVideoHandler} className="file-plate__btn file-plate__watch">
                  смотреть
                </button>
              )}

              {renderAnalysisButton()}

              <button onClick={downloadClickHandler} className="file-plate__btn file-plate__download">
                скачать
              </button>
            </>
          )}

          <button onClick={deleteClickHandler} className="file-plate__btn file-plate__delete">
            удалить
          </button>
        </div>
      </div>
    );
  }
};

export default File;
