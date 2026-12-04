import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Eye, EyeOff, Lock, Mail, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { DIRECT_PROVIDERS, GROK_PROVIDERS, authClient, authEnabled, isLocalHost, signIn, signInDirect } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode === "register" ? "register" : "login",
  }),
  component: LoginPage,
});

function strength(password: string) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

function LoginPage() {
  const { mode } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user, isPending } = useCurrentUserState();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Decided after mount so server and browser render the same first HTML.
  const [local, setLocal] = useState(false);
  useEffect(() => setLocal(isLocalHost()), []);
  const register = mode === "register";
  const score = strength(password);

  if (!isPending && user) return <Navigate to="/" search={{ story: "" }} />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!authEnabled) {
      setError("Sign-in is not available right now.");
      return;
    }
    if (register && name.trim().length < 2) {
      setError("Add the name people should see.");
      return;
    }
    if (!email.includes("@")) {
      setError("Enter a valid email.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const result = register
        ? await authClient.signUp.email({ email: email.trim(), password, name: name.trim() })
        : await authClient.signIn.email({ email: email.trim(), password, rememberMe: remember });
      if (result.error) {
        setError(result.error.message || "Could not sign you in.");
        return;
      }
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-bg grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <p className="font-display text-5xl">HDM</p>
        <div className="max-w-md">
          <h1 className="font-display text-6xl leading-none">The room where your people actually are.</h1>
          <p className="mt-4 text-lg text-muted">Posts, stories, friends, and messages — only from people who really joined.</p>
          <ul className="mt-8 space-y-3 text-sm text-ink">
            <li className="panel px-4 py-3">Stories that expire after a day.</li>
            <li className="panel px-4 py-3">Reactions, threaded replies, and real shares.</li>
            <li className="panel px-4 py-3">Private messages between registered accounts.</li>
          </ul>
        </div>
        <p className="text-sm text-faint">No sample people. If the network is quiet, it stays quiet.</p>
      </section>
      <section className="grid place-items-center px-4 py-10">
        <div className="panel w-full max-w-md p-6 sm:p-8">
          <p className="font-display text-4xl lg:hidden">HDM</p>
          <h2 className="mt-2 font-display text-3xl">{register ? "Create your account" : "Welcome back"}</h2>
          <p className="mt-1 text-sm text-muted">{register ? "It takes a minute. Your profile is yours." : "Pick up your conversations."}</p>
          <form className="mt-6 space-y-3" onSubmit={(event) => void submit(event)}>
            {register ? (
              <label className="block text-sm">
                Name
                <span className="relative mt-1 block">
                  <UserRound className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
                  <input className="field pl-10" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
                </span>
              </label>
            ) : null}
            <label className="block text-sm">
              Email
              <span className="relative mt-1 block">
                <Mail className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
                <input className="field pl-10" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
              </span>
            </label>
            <label className="block text-sm">
              Password
              <span className="relative mt-1 block">
                <Lock className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
                <input
                  className="field pr-12 pl-10"
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={register ? "new-password" : "current-password"}
                />
                <button type="button" className="absolute top-1/2 right-3 -translate-y-1/2 text-muted" onClick={() => setShow((value) => !value)} aria-label={show ? "Hide password" : "Show password"}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
            {register && password ? (
              <div>
                <div className="flex gap-1">
                  {Array.from({ length: 5 }, (_, index) => (
                    <span key={index} className={`h-1 flex-1 rounded-full ${index < score ? "bg-accent" : "bg-line"}`} />
                  ))}
                </div>
                <p className="mt-1 text-xs text-muted">{score < 3 ? "Add length, mixed case, and a number." : "That password looks solid."}</p>
              </div>
            ) : null}
            {register ? null : (
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                Remember me
              </label>
            )}
            {error ? <p className="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p> : null}
            <button className="btn btn-primary w-full" type="submit" disabled={busy || isPending}>
              {busy ? "Please wait…" : register ? "Create account" : "Log in"}
            </button>
          </form>
          <button
            type="button"
            className="mt-4 text-sm font-semibold text-accent"
            onClick={() => void navigate({ to: "/login", search: { mode: register ? "login" : "register" } })}
          >
            {register ? "Already have an account? Log in" : "New here? Create an account"}
          </button>
          {authEnabled ? (
            <div className="mt-6 space-y-2">
              {(local ? DIRECT_PROVIDERS.length > 0 : true) ? (
                <p className="text-center text-xs tracking-wide text-faint uppercase">or</p>
              ) : null}
              {local
                ? DIRECT_PROVIDERS.map((provider) => (
                    <button
                      key={provider.id}
                      type="button"
                      className="btn btn-ghost w-full"
                      onClick={() => {
                        setError("");
                        signInDirect(provider.id, "/").catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : "Sign-in failed"),
                        );
                      }}
                    >
                      Continue with {provider.label}
                    </button>
                  ))
                : GROK_PROVIDERS.map((provider) => (
                    <button
                      key={provider.providerId}
                      type="button"
                      className="btn btn-ghost w-full"
                      onClick={() => {
                        setError("");
                        signIn(provider.providerId, { callbackURL: "/" }).catch((err: unknown) =>
                          setError(err instanceof Error ? err.message : "Sign-in failed"),
                        );
                      }}
                    >
                      Continue with {provider.label}
                    </button>
                  ))}
              {local && DIRECT_PROVIDERS.length === 0 ? (
                <p className="text-center text-xs text-faint">
                  X and Google sign-in on your own computer need your own developer keys — see .env.example.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Sign-in is disabled.</p>
          )}
        </div>
      </section>
    </main>
  );
}
