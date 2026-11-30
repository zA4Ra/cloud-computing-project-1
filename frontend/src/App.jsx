import { useState, useEffect } from "react";
import Dashboard from "./Dashboard";
import "./App.css";

const API = "http://localhost:7071/api";

export default function App() {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(
      window.location.hash.substring(1)
    );

    const githubToken = params.get("token");
    const oauthError = params.get("oauth_error");

    if (githubToken || oauthError) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search
      );
    }

    if (oauthError) {
      setError("GitHub login failed. Please try again.");
    }

    if (githubToken) {
      async function completeLogin() {
        try {
          const response = await fetch(`${API}/analyze`, {
            headers: {
              Authorization: `Bearer ${githubToken}`
            },
            cache: "no-store"
          });

          if (!response.ok) {
            throw new Error("Invalid GitHub session");
          }

          const encoded = githubToken.split(".")[1]
            .replace(/-/g, "+")
            .replace(/_/g, "/");

          const bytes = Uint8Array.from(
            atob(encoded),
            c => c.charCodeAt(0)
          );

          const payload = JSON.parse(
            new TextDecoder().decode(bytes)
          );

          setUser({
            id: payload.sub,
            name: payload.name,
            email: payload.email
          });

          setToken(githubToken);

        } catch {
          setError("Unable to complete GitHub login.");
        }
      }

      completeLogin();
    }
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch(
        `${API}/${isRegister ? "register" : "login"}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(
            isRegister
              ? { name, email, password }
              : { email, password }
          )
        }
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const data = await response.json();

      if (isRegister) {
        setIsRegister(false);
        setMessage("Account created! Please log in.");
        setPassword("");
      } else {
        setUser(data.user);
        setToken(data.token);
        setPassword("");
      }

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setUser(null);
    setToken(null);
    setPassword("");
    setMessage("");
    setError("");
  }

  function loginWithGitHub() {
    window.location.assign(`${API}/github/login`);
  }

  if (user && token) {
    return (
      <>
        <div className="session-bar">
          <span>Welcome, {user.name}</span>
          <button onClick={logout}>Log out</button>
        </div>

        <Dashboard
          token={token}
          onLogout={logout}
        />
      </>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">

        <span className="auth-label">
          CLOUD-NATIVE ANALYTICS
        </span>

        <h1>Nutrition Dashboard</h1>

        <p>
          {isRegister
            ? "Create your account to get started."
            : "Sign in to explore your nutrition data."}
        </p>

        <form onSubmit={handleSubmit}>

          {isRegister && (
            <label>
              Full name
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                required
              />
            </label>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </label>

          {error && (
            <div className="auth-error">{error}</div>
          )}

          {message && (
            <div className="auth-success">{message}</div>
          )}

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : isRegister
                ? "Create account"
                : "Sign in"}
          </button>

        </form>

        <div className="auth-divider">
          <span>OR</span>
        </div>

        <button
          className="github-button"
          onClick={loginWithGitHub}
          disabled={loading}
        >
          Continue with GitHub
        </button>

        <button
          className="auth-switch"
          onClick={() => {
            setIsRegister(!isRegister);
            setError("");
            setMessage("");
          }}
        >
          {isRegister
            ? "Already have an account? Sign in"
            : "Don't have an account? Register"}
        </button>

      </div>
    </div>
  );
}