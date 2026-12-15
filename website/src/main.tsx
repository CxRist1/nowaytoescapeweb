import { StrictMode, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type AuthMode = "login" | "register";

const titles: Record<AuthMode, string> = {
  login: "เข้าสู่ระบบ",
  register: "สร้างบัญชี",
};

function modeFromHash(): AuthMode {
  return window.location.hash === "#register" ? "register" : "login";
}

function AuthForm({ mode }: { mode: AuthMode }) {
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [checked, setChecked] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const identity = form.elements.namedItem(isRegister ? "username" : "login");
    if (!(identity instanceof HTMLInputElement)) return;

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

    form.reset();
    setShowPassword(false);
    setChecked(true);
  }

  return (
    <form onSubmit={submit} onInput={() => setChecked(false)} className="mt-9 flex flex-col gap-5">
      <div className="grid gap-2">
        <label htmlFor="identity">{isRegister ? "ชื่อผู้ใช้" : "ชื่อผู้ใช้หรืออีเมล"}</label>
        <input
          id="identity"
          name={isRegister ? "username" : "login"}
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
          <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? "ซ่อน" : "แสดง"}
          </button>
        </div>
        {isRegister && <p id="password-help" className="field-hint">อย่างน้อย 8 ตัวอักษร</p>}
      </div>

      <button className="submit-button mt-2" type="submit">
        {titles[mode]}
        <span aria-hidden="true">↗</span>
      </button>

      <p className="form-notice" role="status">
        {checked ? "ตรวจข้อมูลผ่านแล้ว การส่งข้อมูลจะพร้อมเมื่อเชื่อมต่อ API" : "โหมดตัวอย่าง · ยังไม่เชื่อมต่อ API"}
      </p>
    </form>
  );
}

function App() {
  const [mode, setMode] = useState(modeFromHash);

  useEffect(() => {
    const onHashChange = () => setMode(modeFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    document.title = `${titles[mode]} | No Way to Escape`;
  }, [mode]);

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

          <h1 id="auth-heading" className="auth-heading">{titles[mode]}</h1>
          <p className="auth-description">
            {mode === "login" ? "ใช้ชื่อผู้ใช้หรืออีเมลของบัญชีเกม" : "สร้างบัญชีสำหรับใช้บนเว็บไซต์และในเกม"}
          </p>

          <AuthForm key={mode} mode={mode} />
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
