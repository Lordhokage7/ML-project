import { Link } from "react-router-dom";

export default function Home() {
  return (
    <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
      <section className="glass-card rounded-3xl p-10">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-mint-600">
          Real-time ASL Translation
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight md:text-5xl">
          Translate sign language instantly with a single click.
        </h1>
        <p className="mt-4 text-lg text-ink-600">
          SignSpeak uses a PyTorch BiLSTM model and MediaPipe hand landmarks to
          turn live ASL gestures into readable text. The experience is built for
          classrooms, kiosks, and accessibility-first experiences.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/translator"
            className="rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-white shadow-glow transition hover:-translate-y-0.5 hover:bg-ink-800"
          >
            Start Translating
          </Link>
          <Link
            to="/admin/login"
            className="rounded-full border border-ink-200 px-6 py-3 text-sm font-semibold text-ink-700 transition hover:border-ink-300 hover:text-ink-900"
          >
            Admin Console
          </Link>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            {
              title: "Low-latency",
              text: "Streaming predictions with frame buffering.",
            },
            {
              title: "Privacy-first",
              text: "Frames stay on-device until you click translate.",
            },
            {
              title: "Model-ready",
              text: "Hot-reload weights after retraining.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-ink-100 bg-white/70 p-4"
            >
              <p className="font-display text-lg font-semibold">{item.title}</p>
              <p className="mt-2 text-sm text-ink-600">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="relative overflow-hidden rounded-3xl border border-ink-100 bg-white p-8 shadow-lg">
        <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-mint-500/20 blur-2xl" />
        <div className="absolute -left-12 bottom-6 h-40 w-40 rounded-full bg-ember-500/20 blur-2xl" />
        <div className="relative">
          <h2 className="font-display text-2xl font-semibold">
            Built for accessibility
          </h2>
          <p className="mt-3 text-ink-600">
            High-contrast UI, responsive layout, and graceful error handling
            keep the translator reliable across devices.
          </p>
          <ul className="mt-6 space-y-3 text-sm text-ink-600">
            <li>One-click camera start</li>
            <li>Confidence meter with progress display</li>
            <li>Admin-only retraining workflow</li>
          </ul>
          <div className="mt-8 rounded-2xl border border-ink-100 bg-ink-900/95 p-6 text-white">
            <p className="text-xs uppercase tracking-[0.3em] text-ink-200">
              Live preview
            </p>
            <p className="mt-2 font-display text-3xl font-semibold">
              "HELLO"
            </p>
            <div className="mt-4 h-2 w-full rounded-full bg-white/10">
              <div className="h-2 w-3/4 rounded-full bg-mint-500" />
            </div>
            <p className="mt-2 text-sm text-ink-200">Confidence 75%</p>
          </div>
        </div>
      </section>
    </div>
  );
}
