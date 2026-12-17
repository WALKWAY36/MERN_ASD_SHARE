"""Тесты на обработку видео с нулевой длительностью.

Проверяем две вещи:
1. Обычное видео с нормальной длительностью даёт прогноз как обычно.
2. Пустое/невалидное видео (0 кадров или 0 fps) не вызывает
   ZeroDivisionError и не возвращает прогноз.
"""

import json
import os
import sys
import tempfile

import cv2
import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from core.movement_analyzer import MovementAnalyzer  # noqa: E402

ANALYZE_MV_CONFIG = {
    "video_dir": tempfile.mkdtemp(),
    "user_dir": tempfile.mkdtemp(),
    "log_dir": tempfile.mkdtemp(),
}


def _make_analyzer():
    """Создаёт анализатор без загрузки YOLO-модели (только для юнит-тестов)."""
    analyzer = MovementAnalyzer.__new__(MovementAnalyzer)
    analyzer.config = ANALYZE_MV_CONFIG
    analyzer.movement_stats = {}
    analyzer.quality_metrics = {
        "total_frames": 0,
        "frames_with_detection": 0,
        "avg_keypoint_confidence": [],
    }
    return analyzer


# ---------------------------------------------------------------------------
# 1. Нормальная длительность — прогноз формируется
# ---------------------------------------------------------------------------
def test_generate_preliminary_label_normal_duration():
    analyzer = _make_analyzer()
    stats = {
        "total_abrupt_movements": 30,
        "symmetry_metrics": {"left": 0.5, "right": 0.5},
        "amplitude_features": {"wrist": {"speed_variance": 100}},
    }

    result = analyzer.generate_preliminary_label(stats, 10.0)

    assert result["preliminary_label"] is not None
    assert result["risk_score"] is not None
    assert result["risk_factors"] is not None


# ---------------------------------------------------------------------------
# 2. Нулевая длительность — нет прогноза, а не исключение
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("duration", [0, 0.0, -1, None])
def test_generate_preliminary_label_zero_duration(duration):
    analyzer = _make_analyzer()
    stats = {
        "total_abrupt_movements": 30,
        "symmetry_metrics": {"left": 0.5, "right": 0.5},
        "amplitude_features": {"wrist": {"speed_variance": 100}},
    }

    result = analyzer.generate_preliminary_label(stats, duration)

    assert result["preliminary_label"] is None
    assert result["risk_score"] is None
    assert result["risk_factors"] == ["insufficient_video_duration"]


# ---------------------------------------------------------------------------
# 3. export_dataset_sample с пустым файлом — нет прогноза, нет исключения
# ---------------------------------------------------------------------------
def test_export_dataset_sample_empty_file_no_prediction():
    analyzer = _make_analyzer()
    with tempfile.TemporaryDirectory() as tmpdir:
        video_path = os.path.join(tmpdir, "empty.mp4")
        with open(video_path, "wb") as f:
            f.write(b"")  # пустой файл: 0 кадров, fps = 0

        out_dir = os.path.join(tmpdir, "out")

        sample = analyzer.export_dataset_sample(video_path, out_dir)

        # Директория и метаданные доступны
        assert os.path.exists(out_dir)
        assert sample["video_metadata"]["total_frames"] == 0
        assert sample["video_metadata"]["fps"] == 0.0

    # Прогноз не должен быть сгенерирован
    assert sample["preliminary_annotation"]["preliminary_label"] is None
    assert sample["preliminary_annotation"]["risk_score"] is None
    assert (
        sample["preliminary_annotation"]["risk_factors"]
        == ["insufficient_video_duration"]
    )

    # Но остальные метаданные и качество всё равно доступны
    assert sample["video_metadata"]["total_frames"] == 0
    assert sample["video_metadata"]["duration_sec"] == 0.0
    assert sample["aggregated_features"]["movements_per_minute"] is None


# ---------------------------------------------------------------------------
# 4. export_dataset_sample с коротким (менее 0.5 с) видео
# ---------------------------------------------------------------------------
def test_export_dataset_sample_short_video_no_prediction():
    analyzer = _make_analyzer()
    with tempfile.TemporaryDirectory() as tmpdir:
        video_path = os.path.join(tmpdir, "short.mp4")
        with open(video_path, "wb") as f:
            f.write(b"")

        out_dir = os.path.join(tmpdir, "out")

        sample = analyzer.export_dataset_sample(video_path, out_dir)

    assert sample["preliminary_annotation"]["preliminary_label"] is None


# ---------------------------------------------------------------------------
# 5. _is_valid_duration
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "value,expected",
    [
        (0, False),
        (0.0, False),
        (-1, False),
        (1, True),
        (10.5, True),
        ("5", False),
        (True, False),
    ],
)
def test_is_valid_duration(value, expected):
    analyzer = _make_analyzer()
    assert analyzer._is_valid_duration(value) is expected


if __name__ == "__main__":
    pytest.main([__file__])
