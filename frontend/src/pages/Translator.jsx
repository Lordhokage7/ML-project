import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api.js";

function buildSessionId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Translator() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastCaptureRef = useRef(0);
  const runningRef = useRef(false);
  const inflightRef = useRef(false);
  const sessionIdRef = useRef(buildSessionId());
  const CAPTURE_INTERVAL_MS = 100;

  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [prediction, setPrediction] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [frames, setFrames] = useState({ collected: 0, needed: 30 });
  const [mode, setMode] = useState("stream");
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    if (prediction) {
      setFlashKey(Date.now());
    }
  }, [prediction]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setError("");
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      runningRef.current = true;
      setStatus("running");
      lastCaptureRef.current = 0;
      sessionIdRef.current = buildSessionId();
      rafRef.current = requestAnimationFrame(loopCapture);
    } catch (err) {
      setStatus("idle");
      setError("Camera access denied. Please allow camera permissions.");
    }
  };

  const stopCamera = () => {
    runningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    inflightRef.current = false;
    setStatus("idle");
  };

  const loopCapture = (timestamp) => {
    if (!runningRef.current) return;
    if (timestamp - lastCaptureRef.current >= CAPTURE_INTERVAL_MS) {
      lastCaptureRef.current = timestamp;
      captureAndSend();
    }
    rafRef.current = requestAnimationFrame(loopCapture);
  };

  const captureAndSend = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    if (inflightRef.current) return;
    inflightRef.current = true;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      inflightRef.current = false;
      return;
    }

    const targetWidth = 640;
    const width = video.videoWidth || targetWidth;
    const height = video.videoHeight || 480;
    const scale = targetWidth / width;
    const scaledWidth = targetWidth;
    const scaledHeight = Math.round(height * scale);
    canvas.width = scaledWidth;
    canvas.height = scaledHeight;
    ctx.drawImage(video, 0, 0, scaledWidth, scaledHeight);

    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const formData = new FormData();
        formData.append("image", blob, "frame.jpg");
        if (mode === "stream") {
          formData.append("mode", "stream");
          formData.append("session_id", sessionIdRef.current);
        } else {
          formData.append("mode", "single");
        }

        try {
          const response = await apiFetch("/predict/", {
            method: "POST",
            body: formData,
          });
          if (!response.ok) {
            const text = await response.text();
            throw new Error(text || "Prediction failed");
          }
          const data = await response.json();
          if (data.prediction) {
            setPrediction(data.prediction);
            setConfidence(Math.round((data.confidence || 0) * 100));
          }
          if (data.frames_collected !== undefined) {
            setFrames({
              collected: data.frames_collected,
              needed: data.frames_needed ?? 30,
            });
          } else if (mode === "single") {
            setFrames({ collected: 1, needed: 1 });
          }
        } catch (err) {
          setError("Unable to reach the backend. Check server status.");
          stopCamera();
        } finally {
          inflightRef.current = false;
        }
      },
      "image/jpeg",
      0.7
    );
  };

  const progress =
    frames.needed > 0 ? Math.min((frames.collected / frames.needed) * 100, 100) : 0;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="glass-card rounded-3xl p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-semibold">
              Live Translator
            </h2>
            <p className="mt-2 text-ink-600">
              One-click start. We collect a short frame sequence to produce
              reliable predictions.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {status !== "running" ? (
              <button
                type="button"
                onClick={startCamera}
                className="rounded-full bg-ink-900 px-5 py-2 text-sm font-semibold text-white hover:bg-ink-800 focus-ring"
              >
                Start Translating
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-full border border-ink-200 px-5 py-2 text-sm font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900 focus-ring"
              >
                Stop
              </button>
            )}
            <div className="flex rounded-full border border-ink-200 bg-white p-1 text-xs font-semibold text-ink-700">
              <button
                type="button"
                onClick={() => {
                  setMode("stream");
                  setFrames({ collected: 0, needed: 30 });
                  setPrediction("");
                }}
                className={`rounded-full px-3 py-1 transition ${
                  mode === "stream"
                    ? "bg-ink-900 text-white"
                    : "hover:bg-ink-100"
                }`}
              >
                Sequence
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("single");
                  setFrames({ collected: 1, needed: 1 });
                  setPrediction("");
                }}
                className={`rounded-full px-3 py-1 transition ${
                  mode === "single"
                    ? "bg-ink-900 text-white"
                    : "hover:bg-ink-100"
                }`}
              >
                Instant
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-3xl border border-ink-100 bg-ink-900">
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            muted
            playsInline
          />
        </div>
        <canvas ref={canvasRef} className="hidden" />

        {error && (
          <div className="mt-4 rounded-2xl border border-ember-500/30 bg-ember-500/10 p-3 text-sm text-ember-600">
            {error}
          </div>
        )}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-ink-100 bg-white/80 p-4">
            <p className="text-xs uppercase tracking-[0.3em] text-ink-500">
              Capture Status
            </p>
            <p className="mt-2 text-lg font-semibold text-ink-800">
              {status === "running"
                ? mode === "stream"
                  ? "Collecting frames"
                  : "Instant updates"
                : "Idle"}
            </p>
            {mode === "stream" ? (
              <>
                <div className="mt-3 h-2 w-full rounded-full bg-ink-100">
                  <div
                    className="h-2 rounded-full bg-mint-500 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-ink-600">
                  {frames.collected}/{frames.needed} frames
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-ink-600">
                Using single-frame inference for quicker feedback.
              </p>
            )}
          </div>

          <div
            key={flashKey}
            className="rounded-2xl border border-ink-100 bg-white/80 p-4 animate-pop"
          >
            <p className="text-xs uppercase tracking-[0.3em] text-ink-500">
              Prediction
            </p>
            <p className="mt-2 font-display text-3xl font-semibold text-ink-900">
              {prediction || "-"}
            </p>
            <p className="mt-2 text-sm text-ink-600">
              Confidence: {confidence}%
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-ink-100 bg-white/90 p-8 shadow-lg">
        <h3 className="font-display text-2xl font-semibold">
          Tips for accurate results
        </h3>
        <ul className="mt-4 space-y-3 text-sm text-ink-600">
          <li>Keep hands within the frame and well-lit.</li>
          <li>Hold each sign steady for at least 1 second.</li>
          <li>Use a plain background for best contrast.</li>
        </ul>

        <div className="mt-8 rounded-2xl border border-ink-100 bg-ink-50 p-5">
          <p className="text-xs uppercase tracking-[0.3em] text-ink-500">
            Permissions
          </p>
          <p className="mt-2 text-sm text-ink-600">
            If you denied camera access, refresh the page and allow permissions
            when prompted.
          </p>
        </div>
      </section>
    </div>
  );
}
