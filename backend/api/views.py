import base64
import io

import numpy as np
from PIL import Image, UnidentifiedImageError
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

# ML integration entrypoints (model is loaded once in ApiConfig.ready).
# ML integrations are imported lazily to avoid heavy dependencies during migrations.

MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5MB


def _decode_image_file(file_obj):
    if file_obj.size > MAX_UPLOAD_BYTES:
        return None, Response(
            {"error": "Image too large", "max_bytes": MAX_UPLOAD_BYTES},
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    try:
        image = Image.open(file_obj)
        image = image.convert("RGB")
        return np.array(image), None
    except UnidentifiedImageError:
        return None, Response(
            {"error": "Invalid image file"},
            status=status.HTTP_400_BAD_REQUEST,
        )


def _decode_base64_image(data):
    try:
        if "," in data:
            data = data.split(",", 1)[1]
        raw = base64.b64decode(data)
    except (ValueError, TypeError):
        return None, Response(
            {"error": "Invalid base64 image"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if len(raw) > MAX_UPLOAD_BYTES:
        return None, Response(
            {"error": "Image too large", "max_bytes": MAX_UPLOAD_BYTES},
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )

    try:
        image = Image.open(io.BytesIO(raw))
        image = image.convert("RGB")
        return np.array(image), None
    except UnidentifiedImageError:
        return None, Response(
            {"error": "Invalid image file"},
            status=status.HTTP_400_BAD_REQUEST,
        )


def _get_image_array(request):
    upload = request.FILES.get("image")
    if upload is not None:
        return _decode_image_file(upload)

    base64_image = request.data.get("image_base64")
    if base64_image:
        return _decode_base64_image(base64_image)

    return None, Response(
        {"error": "No image provided. Use 'image' file or 'image_base64'."},
        status=status.HTTP_400_BAD_REQUEST,
    )

def _get_sequence_arrays(request):
    files = request.FILES.getlist("images")
    frames = request.data.get("frames_base64")
    arrays = []

    if files:
        for file_obj in files:
            array, error = _decode_image_file(file_obj)
            if error is not None:
                return None, error
            arrays.append(array)
        return arrays, None

    if frames:
        if isinstance(frames, str):
            frames = [frames]
        for item in frames:
            array, error = _decode_base64_image(item)
            if error is not None:
                return None, error
            arrays.append(array)
        return arrays, None

    return None, None


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    return Response({"status": "ok"})


@api_view(["POST"])
@permission_classes([AllowAny])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def predict(request):
    """
    ML inference endpoint.
    Supports:
    - Single image: `image` file or `image_base64`
    - Sequence: `images` files or `frames_base64` list
    - Streaming: `mode=stream` with `session_id`
    """
    mode = str(request.data.get("mode", "")).lower()

    if mode == "sequence":
        frames, error = _get_sequence_arrays(request)
        if error is not None:
            return error
        if not frames:
            return Response(
                {"error": "No frames provided for sequence mode"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        from .ml.predictor import PREDICTOR

        result = PREDICTOR.predict_sequence(frames)
        return Response(result)

    if mode == "stream":
        rgb_array, error = _get_image_array(request)
        if error is not None:
            return error
        session_id = request.data.get("session_id") or "default"
        from .ml.predictor import PREDICTOR

        result = PREDICTOR.predict_stream(rgb_array, session_id=str(session_id))
        return Response(result)

    # Default: single image prediction (one-off).
    frames, error = _get_sequence_arrays(request)
    if error is not None:
        return error
    if frames:
        from .ml.predictor import PREDICTOR

        result = PREDICTOR.predict_sequence(frames)
        return Response(result)

    rgb_array, error = _get_image_array(request)
    if error is not None:
        return error
    from .ml.predictor import PREDICTOR

    result = PREDICTOR.predict_single(rgb_array)
    return Response(result)


@api_view(["POST"])
@permission_classes([IsAdminUser])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def train(request):
    try:
        samples = request.data.get("samples")
        videos = request.FILES.getlist("videos")
        labels = request.data.getlist("labels")
        from .ml.trainer import (
            ingest_labeled_frames,
            ingest_labeled_samples,
            ingest_labeled_videos,
            retrain_model,
        )

        if videos:
            if len(labels) != len(videos):
                return Response(
                    {"status": "error", "detail": "Labels must match videos."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            video_samples = []
            for label, video in zip(labels, videos):
                if not label:
                    return Response(
                        {"status": "error", "detail": "Each video needs a label."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                video_samples.append({"label": label, "file": video})
            ingested = ingest_labeled_videos(video_samples)
        else:
            if not isinstance(samples, list):
                return Response(
                    {"status": "error", "detail": "Samples must be a list."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if any("frames_base64" in sample for sample in samples):
                decoded = []
                for sample in samples:
                    label = sample.get("label")
                    frames = sample.get("frames_base64", [])
                    if not isinstance(frames, list) or not frames:
                        return Response(
                            {
                                "status": "error",
                                "detail": "frames_base64 must be a list.",
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    arrays = []
                    for frame in frames:
                        array, error = _decode_base64_image(frame)
                        if error is not None:
                            return error
                        arrays.append(array)
                    decoded.append({"label": label, "frames": arrays})
                ingested = ingest_labeled_frames(decoded)
            else:
                ingested = ingest_labeled_samples(samples)

        result = retrain_model()
        return Response({"status": "ok", "ingested": ingested, "details": result})
    except Exception as exc:
        return Response(
            {"status": "error", "detail": str(exc)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
