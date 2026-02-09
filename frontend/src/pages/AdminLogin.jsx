import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { login } from "../lib/auth.js";

export default function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/admin/dashboard");
    } catch (err) {
      setError("Invalid credentials or missing admin access.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <div className="glass-card rounded-3xl p-8">
        <h2 className="font-display text-3xl font-semibold">Admin Login</h2>
        <p className="mt-2 text-sm text-ink-600">
          Authenticate with a Django admin account to access training tools.
        </p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="text-sm font-semibold text-ink-700">
              Username
            </label>
            <input
              className="mt-2 w-full rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm focus-ring"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-ink-700">
              Password
            </label>
            <input
              type="password"
              className="mt-2 w-full rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm focus-ring"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>
          {error && (
            <div className="rounded-2xl border border-ember-500/30 bg-ember-500/10 px-4 py-3 text-sm text-ember-600">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
