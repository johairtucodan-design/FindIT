"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { Portal } from "@/lib/staff";
import { authenticate } from "./actions";

export default function AuthForm({ initialError, initialNext, portal }: { initialError?: string; initialNext?: string; portal?: Portal }) {
  const [register, setRegister] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({ error: initialError });
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage({});
    try { setMessage(await authenticate(new FormData(event.currentTarget))); }
    // A successful sign-in redirects by throwing; let Next handle that instead of showing an error.
    catch (error) { unstable_rethrow(error); setMessage({ error: "Unable to connect. Your entries are kept; please try again." }); }
    finally { setPending(false); }
  }
  return (
    <section className={portal ? "portal-auth-card" : "panel mx-auto max-w-md"}>
      <p className="eyebrow">{portal ? "Secure workspace" : "Your FindIT account"}</p>
      <h1 className="page-title">{portal === "admin" ? "Administrator sign in" : portal === "station" ? "Station officer sign in" : register ? "Join the community" : "Welcome back"}</h1>
      <p className="muted mt-3">{portal ? "Use your FindIT email or demo username and password." : "Any citizen can report a lost or found item."}</p>
      <form onSubmit={submit} className="form-grid mt-7" noValidate>
        <input type="hidden" name="mode" value={portal ?? (register ? "register" : "login")} />
        {!portal && initialNext && <input type="hidden" name="next" value={initialNext} />}
        {register && <label className="auth-field"><span>Full name</span><input name="full_name" autoComplete="name" placeholder="Your name" required maxLength={150} /></label>}
        <label className="auth-field"><span>{register ? "Email address" : "Email or demo username"}</span><input type={register ? "email" : "text"} name="email" autoComplete="username" placeholder={register ? "you@example.com" : "Email or findituser"} required maxLength={254} /></label>
        <label className="auth-field"><span>Password</span><input type="password" name="password" autoComplete={register ? "new-password" : "current-password"} placeholder={register ? "At least 8 characters" : "Enter your password"} required minLength={register ? 8 : undefined} />{register && <span className="report-hint">Use at least 8 characters. You may need to confirm your email.</span>}</label>
        {message.error && <p className="error" role="alert">{message.error}</p>}
        {message.success && <p className="notice" role="status">{message.success}</p>}
        <button className="button auth-submit" disabled={pending}>{pending ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
      </form>
      {!portal && <div className="auth-links">
        {!register && <Link className="auth-password-link" href="/auth/reset">Need a password link?</Link>}
        <div className="auth-account-switch">
          <span>{register ? "Already registered?" : "New to FindIT?"}</span>
          <button className="text-link" type="button" disabled={pending} onClick={() => { setRegister(!register); setMessage({}); }}>
            {register ? "Sign in" : "Create an account"}
          </button>
        </div>
      </div>}
    </section>
  );
}
