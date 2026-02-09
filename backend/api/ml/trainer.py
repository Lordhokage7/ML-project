import subprocess
import sys
import uuid
from pathlib import Path
import tempfile

import numpy as np
import mediapipe as mp
import cv2 as cv

from .model_loader import SEQUENCE_LENGTH, _get_ml_root, get_bundle, reload_bundle


def _validate_sample(sample):
    if not isinstance(sample, dict):
        raise ValueError("Sample must be an object with 'label' and 'sequence'.")
    label = sample.get("label")
    sequence = sample.get("sequence")
    if not label or not isinstance(label, str):
        raise ValueError("Sample label must be a non-empty string.")
    if not isinstance(sequence, list) or not sequence:
        raise ValueError("Sample sequence must be a non-empty list.")
    return label, sequence


def ingest_labeled_samples(samples):
    """
    Accept labeled sequences and write them into the training dataset folder.
    Expected format:
      samples: [
        {"label": "HELLO", "sequence": [[...84...], ... up to 30 ...]},
      ]
    """
    if not samples:
        return {"saved": 0, "labels": []}
    if not isinstance(samples, list):
        raise ValueError("Samples must be a list of objects.")

    ml_root = _get_ml_root()
    dataset_root = Path(ml_root) / "asl_dataset"
    dataset_root.mkdir(parents=True, exist_ok=True)

    saved = 0
    labels = set()
    for sample in samples:
        label, sequence = _validate_sample(sample)
        labels.add(label)

        array = np.asarray(sequence, dtype=np.float32)
        if array.ndim != 2 or array.shape[1] != 84:
            raise ValueError("Each sequence must be [T, 84] float values.")
        array = _normalize_sequence(array.tolist())
        _save_sequence(dataset_root, label, array)
        saved += 1

    return {"saved": saved, "labels": sorted(labels)}


def _extract_features(bundle, rgb_array):
    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_array)
    result = bundle.detector.detect(mp_image)
    if not result.hand_landmarks:
        return None

    features = []
    for i in range(2):
        if i < len(result.hand_landmarks):
            for point in result.hand_landmarks[i]:
                features.extend([point.x, point.y])
        else:
            features.extend([0.0] * 42)
    return features


def _normalize_sequence(sequence_features):
    if not sequence_features:
        return None
    if len(sequence_features) >= SEQUENCE_LENGTH:
        return sequence_features[-SEQUENCE_LENGTH:]
    last = sequence_features[-1]
    padding = [last for _ in range(SEQUENCE_LENGTH - len(sequence_features))]
    return sequence_features + padding


def _save_sequence(dataset_root, label, sequence_features):
    label_dir = dataset_root / label
    label_dir.mkdir(parents=True, exist_ok=True)

    array = np.asarray(sequence_features, dtype=np.float32)
    filename = f"{uuid.uuid4().hex}.npy"
    np.save(str(label_dir / filename), array)


def _write_temp_video(file_obj):
    suffix = Path(file_obj.name).suffix or ".webm"
    if hasattr(file_obj, "temporary_file_path"):
        return file_obj.temporary_file_path(), False
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    for chunk in file_obj.chunks():
        temp_file.write(chunk)
    temp_file.close()
    return temp_file.name, True


def _read_video_frames(path):
    cap = cv.VideoCapture(path)
    frames = []
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frames.append(frame)
    cap.release()
    if not frames:
        raise ValueError("Could not read frames from video.")
    if len(frames) > SEQUENCE_LENGTH:
        indices = np.linspace(0, len(frames) - 1, SEQUENCE_LENGTH, dtype=int)
        frames = [frames[i] for i in indices]
    return frames


def ingest_labeled_frames(samples):
    """
    Accept labeled frame sequences (raw images). Features are extracted using
    the existing MediaPipe hand landmark pipeline and saved as .npy sequences.
    """
    if not samples:
        return {"saved": 0, "labels": []}
    if not isinstance(samples, list):
        raise ValueError("Samples must be a list of objects.")

    ml_root = _get_ml_root()
    dataset_root = Path(ml_root) / "asl_dataset"
    dataset_root.mkdir(parents=True, exist_ok=True)
    bundle = get_bundle()

    saved = 0
    labels = set()
    for sample in samples:
        label = sample.get("label")
        frames = sample.get("frames", [])
        if not label or not isinstance(label, str):
            raise ValueError("Sample label must be a non-empty string.")
        if not isinstance(frames, list) or not frames:
            raise ValueError("Sample frames must be a non-empty list.")

        features_list = []
        for frame in frames:
            features = _extract_features(bundle, frame)
            if features is not None:
                features_list.append(features)

        normalized = _normalize_sequence(features_list)
        if not normalized:
            raise ValueError("No hands detected in provided frames.")

        _save_sequence(dataset_root, label, normalized)
        labels.add(label)
        saved += 1

    return {"saved": saved, "labels": sorted(labels)}


def ingest_labeled_videos(samples):
    """
    Accept labeled video clips. Frames are extracted with OpenCV, features are
    computed using the existing MediaPipe pipeline, and sequences are saved.
    """
    if not samples:
        return {"saved": 0, "labels": []}
    if not isinstance(samples, list):
        raise ValueError("Samples must be a list of objects.")

    ml_root = _get_ml_root()
    dataset_root = Path(ml_root) / "asl_dataset"
    dataset_root.mkdir(parents=True, exist_ok=True)
    bundle = get_bundle()

    saved = 0
    labels = set()
    for sample in samples:
        label = sample.get("label")
        file_obj = sample.get("file")
        if not label or not isinstance(label, str):
            raise ValueError("Sample label must be a non-empty string.")
        if file_obj is None:
            raise ValueError("Sample video file missing.")

        video_path, should_cleanup = _write_temp_video(file_obj)
        try:
            frames = _read_video_frames(video_path)
        finally:
            if should_cleanup:
                Path(video_path).unlink(missing_ok=True)

        features_list = []
        detected = 0
        for frame in frames:
            rgb = cv.cvtColor(frame, cv.COLOR_BGR2RGB)
            features = _extract_features(bundle, rgb)
            if features is None:
                features = [0.0] * 84
            else:
                detected += 1
            features_list.append(features)

        if detected == 0:
            raise ValueError("No hands detected in provided video.")

        normalized = _normalize_sequence(features_list)
        if not normalized:
            raise ValueError("No valid frames extracted from video.")

        _save_sequence(dataset_root, label, normalized)
        labels.add(label)
        saved += 1

    return {"saved": saved, "labels": sorted(labels)}


def retrain_model():
    """
    Runs the existing training script and hot-reloads the in-memory model.
    """
    ml_root = _get_ml_root()
    script = Path(ml_root) / "train_asl_bilstm.py"
    if not script.exists():
        raise FileNotFoundError(f"Training script not found at {script}")

    result = subprocess.run(
        [sys.executable, str(script)],
        cwd=str(ml_root),
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "Training failed")

    reload_bundle()
    return {
        "returncode": result.returncode,
        "stdout_tail": result.stdout[-1000:],
    }
