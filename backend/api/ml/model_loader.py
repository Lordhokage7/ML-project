import threading
from dataclasses import dataclass
from pathlib import Path

import torch
import torch.nn as nn
from django.conf import settings
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

SEQUENCE_LENGTH = 30
INPUT_SIZE = 84
HIDDEN_SIZE = 128


class ASLBiLSTM(nn.Module):
    def __init__(self, input_size=INPUT_SIZE, hidden_size=HIDDEN_SIZE, num_classes=1):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size,
            hidden_size,
            batch_first=True,
            bidirectional=True,
        )
        self.dropout = nn.Dropout(0.3)
        self.fc = nn.Linear(hidden_size * 2, num_classes)

    def forward(self, x):
        out, _ = self.lstm(x)
        out = out[:, -1, :]
        out = self.dropout(out)
        return self.fc(out)


@dataclass(frozen=True)
class ModelBundle:
    model: nn.Module
    labels: list
    detector: vision.HandLandmarker


_BUNDLE = None
_LOCK = threading.Lock()


def _get_ml_root():
    # Integration point: reuse the existing ML_part/ASL_recognition_system assets.
    configured = getattr(settings, "ASL_ML_ROOT", None)
    if configured:
        return Path(configured)
    return settings.BASE_DIR.parent.parent / "ML_part" / "ASL_recognition_system"


def _load_bundle():
    ml_root = _get_ml_root()
    # Integration point: load the trained PyTorch weights and MediaPipe task file.
    model_path = ml_root / "asl_bilstm.pth"
    detector_path = ml_root / "hand_landmarker.task"

    if not model_path.exists():
        raise FileNotFoundError(f"Missing model weights at {model_path}")
    if not detector_path.exists():
        raise FileNotFoundError(f"Missing hand landmarker at {detector_path}")

    checkpoint = torch.load(model_path, map_location="cpu")
    labels = checkpoint.get("labels", [])
    if not labels:
        raise ValueError("No labels found in model checkpoint")

    model = ASLBiLSTM(num_classes=len(labels))
    model.load_state_dict(checkpoint["model"])
    model.eval()

    base_options = python.BaseOptions(model_asset_path=str(detector_path))
    options = vision.HandLandmarkerOptions(
        base_options=base_options,
        running_mode=vision.RunningMode.IMAGE,
        num_hands=2,
    )
    detector = vision.HandLandmarker.create_from_options(options)
    return ModelBundle(model=model, labels=labels, detector=detector)


def get_bundle():
    global _BUNDLE
    if _BUNDLE is None:
        with _LOCK:
            if _BUNDLE is None:
                _BUNDLE = _load_bundle()
    return _BUNDLE


def reload_bundle():
    global _BUNDLE
    with _LOCK:
        _BUNDLE = _load_bundle()
    return _BUNDLE


def warmup():
    get_bundle()
