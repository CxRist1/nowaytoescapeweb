import { RegisteredUsers } from "./RegisteredUsers";
import { StrictMode, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { authErrorMessage, getWebsiteSession, login, register } from "./auth-api";
import type { WebsiteSession } from "./auth-api";
import "./styles.css";

type AuthMode = "login" | "register";

const titles: Record<AuthMode, string> = {
  login: "เข้าสู่ระบบ",
  register: "สร้างบัญชี",
};

function modeFromHash(): AuthMode {
  return window.location.hash === "#register" ? "register" : "login";
}

interface AuthFormProps {
  mode: AuthMode;
  loginName: string;
  pending: boolean;
  setPending: (pending: boolean) => void;
  onRegistered: (username: string) => void;
  onAuthenticated: (session: WebsiteSession) => void;
}

function AuthForm({ mode, loginName, pending, setPending, onRegistered, onAuthenticated }: AuthFormProps) {
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const identity = form.elements.namedItem(isRegister ? "username" : "login");
    const password = form.elements.namedItem("password");
    if (!(identity instanceof HTMLInputElement) || !(password instanceof HTMLInputElement)) return;

    const trimmed = identity.value.trim();
    if (isRegister && (trimmed.length < 3 || trimmed.length > 16)) {
      identity.setCustomValidity("ชื่อผู้ใช้ต้องมี 3–16 ตัวอักษร");
      identity.reportValidity();
      return;
    }
    if (!trimmed) {
      identity.setCustomValidity("กรอกชื่อผู้ใช้หรืออีเมล");
      identity.reportValidity();
      return;
    }

    const fields = new FormData(form);
    setErrorMessage("");
    setPending(true);
    setShowPassword(false);

    try {
      if (isRegister) {
        const user = await register(trimmed, String(fields.get("email") ?? ""), password.value);
        onRegistered(user.username);
        return;
      }

      const session = await login(trimmed, password.value);
      if (session) {
        onAuthenticated(session);
      } else {
        setErrorMessage("เบราว์เซอร์ไม่สามารถรักษาสถานะเข้าสู่ระบบได้ กรุณาเปิดใช้คุกกี้แล้วลองอีกครั้ง");
      }
    } catch (error) {
      setErrorMessage(authErrorMessage(error));
    } finally {
      password.value = "";
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} onInput={() => setErrorMessage("")} aria-busy={pending} className="mt-9 flex flex-col gap-5">
      <div className="grid gap-2">
        <label htmlFor="identity">{isRegister ? "ชื่อผู้ใช้" : "ชื่อผู้ใช้หรืออีเมล"}</label>
        <input
          id="identity"
          name={isRegister ? "username" : "login"}
          defaultValue={isRegister ? undefined : loginName}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={isRegister ? "username-help" : undefined}
          required
          onInput={(event) => event.currentTarget.setCustomValidity("")}
        />
        {isRegister && <p id="username-help" className="field-hint">3–16 ตัวอักษร</p>}
      </div>

      {isRegister && (
        <div className="grid gap-2">
          <label htmlFor="email">อีเมล</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
          />
        </div>
      )}

      <div className="grid gap-2">
        <label htmlFor="password">รหัสผ่าน</label>
        <div className="relative">
          <input
            className="password-input"
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={isRegister ? 8 : undefined}
            aria-describedby={isRegister ? "password-help" : undefined}
            required
          />
          <button type="button" className="password-toggle" disabled={pending} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? "ซ่อน" : "แสดง"}
          </button>
        </div>
        {isRegister && <p id="password-help" className="field-hint">อย่างน้อย 8 ตัวอักษร</p>}
      </div>

      <button className="submit-button mt-2" type="submit" disabled={pending}>
        {pending ? "กำลังส่งข้อมูล…" : titles[mode]}
        <span aria-hidden="true">↗</span>
      </button>

      {errorMessage && <p className="form-notice form-error" role="alert">{errorMessage}</p>}
    </form>
  );
}

function App() {
  const [mode, setMode] = useState(modeFromHash);
  const [session, setSession] = useState<WebsiteSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [pending, setPending] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const [registeredUsername, setRegisteredUsername] = useState("");
  const expiresAt = session?.session.expiresAt;
  const heading = session ? "เข้าสู่ระบบแล้ว" : titles[mode];

  useEffect(() => {
    const onHashChange = () => setMode(modeFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    document.title = `${heading} | No Way to Escape`;
  }, [heading]);

  useEffect(() => {
    const controller = new AbortController();
    getWebsiteSession(controller.signal)
      .then((current) => {
        if (!controller.signal.aborted) setSession(current);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setSessionNotice(authErrorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!expiresAt) return;

    const controller = new AbortController();
    let checking = false;
    async function refresh() {
      if (checking) return;
      checking = true;

      try {
        const current = await getWebsiteSession(controller.signal);
        if (controller.signal.aborted) return;

        setSession(current);
        if (!current) {
          setSessionNotice("เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง");
          window.location.hash = "login";
        } else {
          setSessionNotice("");
        }
      } catch (error) {
        if (!controller.signal.aborted) setSessionNotice(authErrorMessage(error));
      } finally {
        checking = false;
      }
    }

    const timer = window.setTimeout(refresh, Math.max(0, Date.parse(expiresAt) - Date.now()));
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [expiresAt]);

  function onRegistered(username: string) {
    setRegisteredUsername(username);
    setSessionNotice("");
    window.location.hash = "login";
  }

  function onAuthenticated(current: WebsiteSession) {
    setRegisteredUsername("");
    setSessionNotice("");
    setSession(current);
    window.location.hash = "login";
  }

  return (
    <main className="auth-layout">
      <section className="brand-panel" aria-label="No Way to Escape">
        <div className="corridor" aria-hidden="true">
          <div className="corridor__ceiling" />
          <div className="corridor__floor" />
          <div className="corridor__door" />
        </div>
        <div className="brand-content">
          <span className="brand-mark" aria-hidden="true" />
          <p className="brand-title" lang="en">No Way<br />to Escape</p>
        </div>
      </section>

      <section className="form-panel" aria-labelledby="auth-heading">
        <div className="auth-content">
          {!session && (
            <nav className="auth-nav" aria-label="บัญชีผู้เล่น">
              {(Object.keys(titles) as AuthMode[]).map((option) => (
                <a
                  key={option}
                  href={`#${option}`}
                  aria-current={mode === option ? "page" : undefined}
                >
                  {titles[option]}
                </a>
              ))}
            </nav>
          )}

          <h1 id="auth-heading" className="auth-heading">{heading}</h1>

          {sessionNotice && <p className="form-notice form-error mt-4" role="alert">{sessionNotice}</p>}

          {checkingSession ? (
            <p className="auth-description" role="status">กำลังตรวจสอบการเข้าสู่ระบบ…</p>
          ) : session ? (
            <dl className="account-details mt-8">
              <dt>ชื่อผู้ใช้</dt>
              <dd>{session.user.username}</dd>
              <dt>อีเมล</dt>
              <dd>{session.user.email}</dd>
            </dl>
          ) : (
            <>
              <p className="auth-description">
                {mode === "login" ? "ใช้ชื่อผู้ใช้หรืออีเมลของบัญชีเกม" : "สร้างบัญชีสำหรับใช้บนเว็บไซต์และในเกม"}
              </p>
              {mode === "login" && registeredUsername && (
                <p className="form-notice form-success mt-4" role="status">สร้างบัญชีแล้ว กรอกรหัสผ่านเพื่อเข้าสู่ระบบ</p>
              )}
              <AuthForm
                key={mode}
                mode={mode}
                loginName={registeredUsername}
                pending={pending}
                setPending={setPending}
                onRegistered={onRegistered}
                onAuthenticated={onAuthenticated}
              />
            </>
          )}
          <a className="mt-8 inline-block text-sm text-auth-accent" href="/users">Registered Users</a>
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {["/users", "/users/"].includes(window.location.pathname) ? <RegisteredUsers /> : <App />}
  </StrictMode>
);
