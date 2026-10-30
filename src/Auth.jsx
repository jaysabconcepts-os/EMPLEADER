import { useState } from "react";
import { supabase } from "./supabase";

export default function Auth({ invitationToken, invitationKind = "invite" }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (mode === "register") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: invitationToken
            ? {
                emailRedirectTo: `${window.location.origin}${window.location.pathname}?${invitationKind}=${invitationToken}`,
              }
            : undefined,
        });

        if (error) throw error;

        setMessage(
          "Registration submitted. Check your email for a confirmation link if email verification is enabled.",
        );
      } else if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}${window.location.pathname}?recovery=1`,
        });

        if (error) throw error;

        setMessage(
          "If the account exists, a password reset email will be sent.",
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">E</div>

        <h1>EMPLEADER</h1>
        <p className="auth-subtitle">Leadership, organized.</p>

        <h2>
          {mode === "register"
            ? "Create your account"
            : mode === "reset"
              ? "Reset your password"
              : "Welcome back"}
        </h2>

        <form onSubmit={handleSubmit}>
          <input
            aria-label="Email address"
            autoComplete="email"
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          {mode !== "reset" && (
            <input
              aria-label="Password"
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "register" ? 8 : undefined}
              required
            />
          )}

          <button type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "register"
                ? "Create account"
                : mode === "reset"
                  ? "Send reset email"
                  : "Sign in"}
          </button>
        </form>

        {message && <p className="auth-message">{message}</p>}

        <div className="auth-links">
          {mode !== "login" && (
            <button type="button" onClick={() => setMode("login")}>
              Back to sign in
            </button>
          )}

          {mode === "login" && (
            <>
              <button type="button" onClick={() => setMode("register")}>
                Create an account
              </button>

              <button type="button" onClick={() => setMode("reset")}>
                Forgot password?
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
