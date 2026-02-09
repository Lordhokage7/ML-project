import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import { getTokens } from "../lib/auth.js";

export default function AdminDashboard() {
  const tokens = getTokens();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordTimeoutRef = useRef(null);
  const progressTimerRef = useRef(null);
  const recordingCancelledRef = useRef(false);
  const samplesRef = useRef([]);

  const [samples, setSamples] = useState([]);
  const [label, setLabel] = useState("");
  const [cameraStatus, setCameraStatus] = useState("idle");
  const [recordProgress, setRecordProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const CAPTURE_MS = 2500;

  useEffect(() => {
    samplesRef.current = samples;
  }, [samples]);

  useEffect(() => {
    return () => {
      samplesRef.current.forEach((sample) => {
        if (sample.previewUrl) {
          URL.revokeObjectURL(sample.previewUrl);
        }
      });
      stopCamera();
    };
  }, []);

  const labelSummary = useMemo(() => {
    const labels = new Set();
    samples.forEach((sample) => labels.add(sample.label));
    return Array.from(labels);
  }, [samples]);
  const lastSample = samples.length ? samples[samples.length - 1] : null;

  const startCamera = async () => {
    setError("");
    setStatus("");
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
      setCameraStatus("ready");
    } catch (err) {
      setCameraStatus("idle");
      setError("Camera access denied. Please allow camera permissions.");
    }
  };

  const cleanupRecording = () => {
    if (recordTimeoutRef.current) {
      clearTimeout(recordTimeoutRef.current);
      recordTimeoutRef.current = null;
    }
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    setRecordProgress(0);
  };

  const stopCamera = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recordingCancelledRef.current = true;
      recorderRef.current.stop();
    }
    cleanupRecording();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraStatus("idle");
  };

  const getRecorderMimeType = () => {
    const options = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    return options.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  };

  const recordSequence = () => {
    if (!label.trim()) {
      setError("Please enter a label before recording.");
      return;
    }
    if (!streamRef.current) {
      setError("Start the camera first.");
      return;
    }
    if (cameraStatus === "recording") {
      return;
    }
    setError("");
    setStatus("Recording clip...");
    recordingCancelledRef.current = false;
    chunksRef.current = [];

    const mimeType = getRecorderMimeType();
    recorderRef.current = new MediaRecorder(streamRef.current, {
      mimeType: mimeType || undefined,
    });

    recorderRef.current.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorderRef.current.onstop = () => {
      cleanupRecording();
      if (recordingCancelledRef.current) {
        recordingCancelledRef.current = false;
        setCameraStatus("ready");
        return;
      }
      const blob = new Blob(chunksRef.current, {
        type: mimeType || "video/webm",
      });
      const previewUrl = URL.createObjectURL(blob);
      setSamples((prev) => [
        ...prev,
        { label: label.trim(), blob, previewUrl },
      ]);
      setCameraStatus("ready");
      setStatus("Captured a labeled video clip.");
    };

    recorderRef.current.start();
    setCameraStatus("recording");

    const startTime = Date.now();
    progressTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      setRecordProgress(Math.min(100, (elapsed / CAPTURE_MS) * 100));
    }, 100);

    recordTimeoutRef.current = setTimeout(() => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
    }, CAPTURE_MS);
  };

  const retrain = async () => {
    setError("");
    setLoading(true);
    setResult(null);
    try {
      const formData = new FormData();
      samples.forEach((sample, index) => {
        formData.append("labels", sample.label);
        formData.append(
          "videos",
          sample.blob,
          `${sample.label}-${index}.webm`
        );
      });

      const response = await apiFetch(
        "/train/",
        {
          method: "POST",
          body: formData,
        },
        true
      );
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || "Training failed");
      }
      const data = await response.json();
      setResult(data);
      setStatus("Training complete.");
    } catch (err) {
      setError("Training failed. Confirm admin access and dataset format.");
    } finally {
      setLoading(false);
    }
  };

  const clearSamples = () => {
    samples.forEach((sample) => {
      if (sample.previewUrl) {
        URL.revokeObjectURL(sample.previewUrl);
      }
    });
    setSamples([]);
    setStatus("Cleared pending samples.");
  };

  const discardLastCapture = () => {
    if (!samples.length) return;
    const last = samples[samples.length - 1];
    if (last?.previewUrl) {
      URL.revokeObjectURL(last.previewUrl);
    }
    setSamples((prev) => prev.slice(0, -1));
    setStatus("Discarded last capture.");
  };

  if (!tokens?.access) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center">
        <h2 className="font-display text-2xl font-semibold">
          Admin authentication required
        </h2>
        <p className="mt-2 text-ink-600">
          Please sign in with an admin account to access training tools.
        </p>
        <Link
          to="/admin/login"
          className="mt-6 inline-flex rounded-full bg-ink-900 px-5 py-2 text-sm font-semibold text-white hover:bg-ink-800"
        >
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="glass-card rounded-3xl p-8">
        <h2 className="font-display text-3xl font-semibold">Model Training</h2>
        <p className="mt-2 text-ink-600">
          Capture labeled sign clips with the webcam, then retrain the BiLSTM
          model. The backend extracts motion-aware features from each clip.
        </p>

        <div className="mt-6 rounded-2xl border border-ink-100 bg-white/80 p-6">
          <label className="text-sm font-semibold text-ink-700">
            Label for next sign
          </label>
          <input
            className="mt-3 w-full rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm focus-ring"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Example: HELLO"
          />
          <div className="mt-4 flex flex-wrap gap-3">
            {cameraStatus === "idle" ? (
              <button
                type="button"
                onClick={startCamera}
                className="rounded-full bg-ink-900 px-5 py-2 text-sm font-semibold text-white hover:bg-ink-800"
              >
                Start Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-full border border-ink-200 px-5 py-2 text-sm font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900"
              >
                Stop Camera
              </button>
            )}
            <button
              type="button"
              onClick={recordSequence}
              disabled={cameraStatus === "idle"}
              className="rounded-full bg-mint-600 px-5 py-2 text-sm font-semibold text-white hover:bg-mint-500 disabled:cursor-not-allowed disabled:opacity-70"
            >
              Record Clip
            </button>
          </div>
          <div className="mt-4 overflow-hidden rounded-2xl border border-ink-100 bg-ink-900">
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              muted
              playsInline
            />
          </div>
          {cameraStatus === "recording" && (
            <div className="mt-3">
              <p className="text-sm text-ink-600">
                Recording clip ({Math.round(CAPTURE_MS / 1000)}s)
              </p>
              <div className="mt-2 h-2 w-full rounded-full bg-ink-100">
                <div
                  className="h-2 rounded-full bg-mint-500 transition-all"
                  style={{ width: `${recordProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {status && (
          <div className="mt-4 rounded-2xl border border-ink-100 bg-ink-50 px-4 py-3 text-sm text-ink-600">
            {status}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-2xl border border-ember-500/30 bg-ember-500/10 px-4 py-3 text-sm text-ember-600">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={retrain}
            disabled={loading || samples.length === 0}
            className="rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-white hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? "Training..." : "Retrain Model"}
          </button>
          <button
            type="button"
            onClick={clearSamples}
            className="rounded-full border border-ink-200 px-5 py-3 text-sm font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900"
          >
            Clear Samples
          </button>
          <button
            type="button"
            onClick={discardLastCapture}
            disabled={samples.length === 0}
            className="rounded-full border border-ink-200 px-5 py-3 text-sm font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-70"
          >
            Discard Last Capture
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-ink-100 bg-white/90 p-8 shadow-lg">
        <h3 className="font-display text-2xl font-semibold">Dataset Summary</h3>
        <div className="mt-4 rounded-2xl border border-ink-100 bg-ink-50 p-4">
          <p className="text-sm text-ink-600">
            Samples ready:{" "}
            <span className="font-semibold text-ink-900">
              {samples.length}
            </span>
          </p>
          <p className="mt-2 text-sm text-ink-600">
            Labels:{" "}
            <span className="font-semibold text-ink-900">
              {labelSummary.length ? labelSummary.join(", ") : "-"}
            </span>
          </p>
        </div>

        {result && (
          <div className="mt-6 rounded-2xl border border-ink-100 bg-white p-4">
            <p className="text-xs uppercase tracking-[0.3em] text-ink-500">
              Training result
            </p>
            <p className="mt-2 text-sm text-ink-700">
              Ingested: {result.ingested?.saved ?? 0} samples
            </p>
            <p className="text-sm text-ink-700">
              Labels: {result.ingested?.labels?.join(", ") || "-"}
            </p>
            <p className="mt-2 text-sm text-ink-500">
              Return code: {result.details?.returncode}
            </p>
          </div>
        )}

        <div className="mt-6 rounded-2xl border border-ink-100 bg-ink-50 p-4">
          <p className="text-xs uppercase tracking-[0.3em] text-ink-500">
            Last Capture Preview
          </p>
          {lastSample ? (
            <>
              <p className="mt-2 text-sm text-ink-700">
                Label: <span className="font-semibold">{lastSample.label}</span>
              </p>
              <div className="mt-3 overflow-hidden rounded-2xl border border-ink-100 bg-ink-900">
                <video
                  src={lastSample.previewUrl}
                  className="h-full w-full object-cover"
                  controls
                  muted
                  playsInline
                />
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-600">No captures yet.</p>
          )}
        </div>

        <div className="mt-8 rounded-2xl border border-ink-100 bg-ink-900/95 p-5 text-white">
          <p className="text-xs uppercase tracking-[0.3em] text-ink-200">
            Upload payload (auto-generated)
          </p>
          <pre className="mt-3 overflow-x-auto text-xs text-ink-100">
            {JSON.stringify(
              {
                labels: ["HELLO"],
                videos: ["<binary webm clip>"],
              },
              null,
              2
            )}
          </pre>
        </div>
      </section>
    </div>
  );
}
