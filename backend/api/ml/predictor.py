import threading
from collections import defaultdict, deque

import numpy as np
import torch
import mediapipe as mp

from .model_loader import SEQUENCE_LENGTH, get_bundle


class Predictor:
    def __init__(self):
        self._lock = threading.Lock()
        self._sequences = defaultdict(lambda: deque(maxlen=SEQUENCE_LENGTH))

    def _extract_features(self, bundle, rgb_array):
        # Integration point: mirror asl_realtime.py feature extraction using MediaPipe.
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

    def _normalize_sequence(self, sequence_features):
        if not sequence_features:
            return None
        if len(sequence_features) >= SEQUENCE_LENGTH:
            return sequence_features[-SEQUENCE_LENGTH:]
        last = sequence_features[-1]
        padding = [last for _ in range(SEQUENCE_LENGTH - len(sequence_features))]
        return sequence_features + padding

    def _predict_from_sequence(self, bundle, sequence_features):
        normalized = self._normalize_sequence(sequence_features)
        if normalized is None:
            return None
        x = torch.tensor(np.array(normalized), dtype=torch.float32).unsqueeze(0)
        with torch.no_grad():
            logits = bundle.model(x)
            probs = torch.softmax(logits, dim=1)[0]
            confidence, idx = torch.max(probs, dim=0)
            label = bundle.labels[int(idx)]
        return label, float(confidence)

    def predict_stream(self, rgb_array, session_id="default"):
        """
        Streaming prediction:
        append a frame to a session buffer and only infer when we have
        a full SEQUENCE_LENGTH window.
        """
        bundle = get_bundle()
        features = self._extract_features(bundle, rgb_array)
        if features is None:
            return {
                "status": "no_hand_detected",
                "prediction": None,
                "frames_collected": 0,
                "frames_needed": SEQUENCE_LENGTH,
            }

        with self._lock:
            sequence = self._sequences[session_id]
            sequence.append(features)
            frames_collected = len(sequence)

        if frames_collected < SEQUENCE_LENGTH:
            return {
                "status": "collecting",
                "prediction": None,
                "frames_collected": frames_collected,
                "frames_needed": SEQUENCE_LENGTH,
            }

        label, confidence = self._predict_from_sequence(bundle, list(sequence))
        return {
            "status": "ok",
            "prediction": label,
            "confidence": confidence,
            "frames_collected": frames_collected,
        }

    def predict_single(self, rgb_array):
        """
        Single-image prediction:
        extract one frame and pad to SEQUENCE_LENGTH to satisfy the model.
        """
        bundle = get_bundle()
        features = self._extract_features(bundle, rgb_array)
        if features is None:
            return {
                "status": "no_hand_detected",
                "prediction": None,
                "frames_collected": 0,
                "frames_needed": SEQUENCE_LENGTH,
            }
        label, confidence = self._predict_from_sequence(bundle, [features])
        return {
            "status": "single_image",
            "prediction": label,
            "confidence": confidence,
            "frames_collected": 1,
            "frames_needed": SEQUENCE_LENGTH,
            "note": "single frame padded to sequence length",
        }

    def predict_sequence(self, rgb_arrays):
        """
        Sequence prediction:
        run inference on a list of frames (future-ready for batched uploads).
        """
        bundle = get_bundle()
        features_list = []
        for rgb_array in rgb_arrays:
            features = self._extract_features(bundle, rgb_array)
            if features is not None:
                features_list.append(features)
        if not features_list:
            return {
                "status": "no_hand_detected",
                "prediction": None,
                "frames_collected": 0,
                "frames_needed": SEQUENCE_LENGTH,
            }
        label, confidence = self._predict_from_sequence(bundle, features_list)
        return {
            "status": "sequence",
            "prediction": label,
            "confidence": confidence,
            "frames_collected": len(features_list),
            "frames_needed": SEQUENCE_LENGTH,
        }


PREDICTOR = Predictor()
