export interface AuthUser {
  userId: string;
  username: string;
  email: string;
}

export interface WebsiteSession {
  user: AuthUser;
  session: { clientType: "website"; expiresAt: string };
}

class AuthApiError extends Error {
  constructor(readonly status: number, readonly detail?: string) {
    super(detail);
  }
}

const SERVICE_UNAVAILABLE = "ติดต่อระบบบัญชีไม่ได้ ลองอีกครั้งในภายหลัง";

export function authErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) return SERVICE_UNAVAILABLE;

  if (error.status === 401) return "ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง";
  if (error.status === 409) {
    if (error.detail === "Username is already in use.") return "ชื่อผู้ใช้นี้ถูกใช้แล้ว";
    if (error.detail === "Email is already in use.") return "อีเมลนี้ถูกใช้แล้ว";
    return "ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว";
  }
  if (error.status === 400) {
    if (error.detail === "Email address is invalid.") return "กรอกอีเมลให้ถูกต้อง";
    return "ตรวจสอบข้อมูลในฟอร์มแล้วลองอีกครั้ง";
  }
  if (error.status === 429) return "ลองหลายครั้งเกินไป กรุณารอสักครู่";

  return SERVICE_UNAVAILABLE;
}

async function request<T extends object>(
  route: "register" | "login" | "session",
  payload?: object,
  signal?: AbortSignal
): Promise<T> {
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(`/api/auth/${route}`, {
    method: payload ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const body = await response.json().catch(() => null);

  if (!response.ok || body?.success !== true) {
    const detail = typeof body?.message === "string" ? body.message : undefined;
    throw new AuthApiError(response.status, detail);
  }

  return body as T;
}

export async function register(username: string, email: string, password: string) {
  const { user } = await request<{ user: AuthUser }>("register", { username, email, password });
  return user;
}

export async function getWebsiteSession(signal?: AbortSignal): Promise<WebsiteSession | null> {
  try {
    return await request<WebsiteSession>("session", undefined, signal);
  } catch (error) {
    if (error instanceof AuthApiError && error.status === 401) return null;
    throw error;
  }
}

export async function login(identity: string, password: string) {
  await request("login", { login: identity, password, clientType: "website" });
  return getWebsiteSession();
}
