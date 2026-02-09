import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Translator from "./pages/Translator.jsx";
import AdminLogin from "./pages/AdminLogin.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import { clearTokens, getTokens } from "./lib/auth.js";

const navLinkClass = ({ isActive }) =>
  `px-3 py-2 rounded-full text-sm font-semibold transition ${
    isActive
      ? "bg-ink-900 text-white"
      : "text-ink-700 hover:bg-ink-200 hover:text-ink-900"
  }`;

export default function App() {
  const navigate = useNavigate();
  const isAuthed = Boolean(getTokens()?.access);

  const handleLogout = () => {
    clearTokens();
    navigate("/");
  };

  return (
    <div className="app-shell text-ink-900">
      <header className="sticky top-0 z-10 border-b border-ink-100/60 bg-white/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-ink-900 text-white grid place-items-center font-display text-lg">
              SL
            </div>
            <div>
              <p className="font-display text-lg font-semibold">SignSpeak</p>
              <p className="text-xs text-ink-500">ASL Translator</p>
            </div>
          </div>
          <nav className="flex items-center gap-2">
            <NavLink to="/" className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/translator" className={navLinkClass}>
              Translator
            </NavLink>
            <NavLink to="/admin/login" className={navLinkClass}>
              Admin
            </NavLink>
            {isAuthed && (
              <button
                type="button"
                onClick={handleLogout}
                className="ml-2 rounded-full border border-ink-200 px-3 py-2 text-sm font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900"
              >
                Logout
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/translator" element={<Translator />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route
            path="*"
            element={
              <div className="glass-card rounded-3xl p-10 text-center">
                <h2 className="font-display text-2xl font-semibold">
                  Page not found
                </h2>
                <p className="mt-2 text-ink-600">
                  The page you requested does not exist.
                </p>
              </div>
            }
          />
        </Routes>
      </main>

      <footer className="border-t border-ink-100/70">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-ink-500">
          <span>Built with Django + React + PyTorch</span>
          <span>Accessibility-first, real-time translation</span>
        </div>
      </footer>
    </div>
  );
}
