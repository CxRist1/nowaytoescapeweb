import type { Env } from "../types/env";
import { hashPassword, verifyPassword } from "../utils/password";
import { jsonResponse } from "../utils/response";
import { generateSessionToken, hashSessionToken } from "../utils/token";

const REGISTER_EMAIL_PATTERN =
  /^[a-z0-9!#$%&'*+\/=?^_\x60{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_\x60{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export async function handleRegister(
  request: Request,
  env: Env
): Promise<Response> {
  try {
    const body = await request.json<{
      username?: unknown;
      email?: unknown;
      password?: unknown;
    }>().catch(() => null);

    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body?.password;

    if (!username || !email || typeof password !== "string" || !password) {
      return jsonResponse(
        {
          success: false,
          message: "Username, email and password are required.",
        },
        400
      );
    }

    if (username.length < 3 || username.length > 16) {
      return jsonResponse(
        {
          success: false,
          message: "Username must be between 3 and 16 characters.",
        },
        400
      );
    }

    if (password.length < 8) {
      return jsonResponse(
        {
          success: false,
          message: "Password must be at least 8 characters.",
        },
        400
      );
    }

    if (email.length > 254 || !REGISTER_EMAIL_PATTERN.test(email)) {
      return jsonResponse(
        { success: false, message: "Email address is invalid." },
        400
      );
    }

    const existingUser = await env.DB.prepare(
      `
      SELECT user_id, username, email
      FROM users
      WHERE username = ? OR email = ?
      LIMIT 1
      `
    )
      .bind(username, email)
      .first<{
        user_id: string;
        username: string;
        email: string;
      }>();

    if (existingUser) {
      if (existingUser.username.toLowerCase() === username.toLowerCase()) {
        return jsonResponse(
          {
            success: false,
            message: "Username is already in use.",
          },
          409
        );
      }

      if (existingUser.email.toLowerCase() === email) {
        return jsonResponse(
          {
            success: false,
            message: "Email is already in use.",
          },
          409
        );
      }
    }

    const userId = crypto.randomUUID();

const passwordHash = await hashPassword(password);

await env.DB.prepare(
  `
  INSERT INTO users (
    user_id,
    username,
    email,
    password_hash
  )
  VALUES (?, ?, ?, ?)
  `
)
  .bind(
    userId,
    username,
    email,
    passwordHash
  )
  .run();

return jsonResponse(
  {
    success: true,
    message: "Account created successfully.",
    user: {
      userId,
      username,
      email,
    },
  },
  201
);
  } catch (error) {
    console.error(error);

    return jsonResponse(
      {
        success: false,
        message: "Internal server error.",
      },
      500
    );
  }
}

const SESSION_COOKIE = "__Host-noway-session";
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const NO_STORE = { "Cache-Control": "no-store" };

type ClientType = "website" | "unity";

interface AuthUser {
  user_id: string;
  username: string;
  email: string;
  email_verified: number;
}

interface LoginUser extends AuthUser {
  password_hash: string;
  account_status: string;
}

function publicUser(user: AuthUser) {
  return {
    userId: user.user_id,
    username: user.username,
    email: user.email,
    emailVerified: user.email_verified === 1,
  };
}

function invalidCredentials(): Response {
  return jsonResponse(
    { success: false, message: "Invalid username/email or password." },
    401,
    NO_STORE
  );
}

export async function handleLogin(
  request: Request,
  env: Env
): Promise<Response> {
  const mediaType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return jsonResponse(
      { success: false, message: "Content-Type must be application/json." },
      415,
      NO_STORE
    );
  }

  const body = await request.json<{
    login?: unknown;
    password?: unknown;
    clientType?: unknown;
  }>().catch(() => null);

  const login = typeof body?.login === "string" ? body.login.trim() : "";
  const password = body?.password;
  const clientType = body?.clientType;

  if (
    !login ||
    typeof password !== "string" ||
    !password ||
    (clientType !== "website" && clientType !== "unity")
  ) {
    return jsonResponse(
      { success: false, message: "Login, password and a valid clientType are required." },
      400,
      NO_STORE
    );
  }

  try {
    const { results: users } = await env.DB.prepare(
      `
      SELECT user_id, username, email, password_hash, email_verified, account_status
      FROM users
      WHERE username = ? OR email = ?
      LIMIT 2
      `
    )
      .bind(login, login.toLowerCase())
      .all<LoginUser>();

    // An identifier shared across two accounts must not select either account.
    const user = users.length === 1 ? users[0] : undefined;
    const passwordValid = await verifyPassword(password, user?.password_hash);
    if (!user || !passwordValid || user.account_status !== "active") {
      return invalidCredentials();
    }

    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const sessionId = crypto.randomUUID();

    const [result] = await env.DB.batch<{ expires_at: string }>([
      env.DB.prepare(
        `
        INSERT INTO auth_sessions (
          session_id, user_id, token_hash, client_type, created_at, expires_at
        )
        SELECT ?, user_id, ?, ?, CURRENT_TIMESTAMP, datetime('now', ?)
        FROM users
        WHERE user_id = ? AND account_status = 'active' AND password_hash = ?
        RETURNING strftime('%Y-%m-%dT%H:%M:%SZ', expires_at) AS expires_at
        `
      ).bind(
        sessionId,
        tokenHash,
        clientType,
        `+${SESSION_TTL_SECONDS} seconds`,
        user.user_id,
        user.password_hash
      ),
      env.DB.prepare(
        `
        UPDATE users
        SET last_login_at = (
          SELECT created_at FROM auth_sessions WHERE session_id = ?
        )
        WHERE user_id = ?
          AND EXISTS (SELECT 1 FROM auth_sessions WHERE session_id = ?)
        `
      ).bind(sessionId, user.user_id, sessionId),
    ]);

    const session = result.results[0];
    if (!session) {
      return invalidCredentials();
    }

    const response = {
      success: true,
      message: "Login successful.",
      user: publicUser(user),
      session: { clientType, expiresAt: session.expires_at },
    };

    if (clientType === "website") {
      return jsonResponse(response, 200, {
        ...NO_STORE,
        "Set-Cookie": `${SESSION_COOKIE}=${token}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; Secure; HttpOnly; SameSite=Lax`,
      });
    }

    return jsonResponse(
      { ...response, session: { ...response.session, token } },
      200,
      NO_STORE
    );
  } catch (error) {
    console.error(error);
    return jsonResponse(
      { success: false, message: "Internal server error." },
      500,
      NO_STORE
    );
  }
}

export async function handleSession(
  request: Request,
  env: Env
): Promise<Response> {
  const authorization = request.headers.get("Authorization");
  const clientType: ClientType = authorization === null ? "website" : "unity";
  const token = authorization === null
    ? request.headers.get("Cookie")?.split(";")
        .map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))
        ?.slice(SESSION_COOKIE.length + 1)
    : /^Bearer ([a-f0-9]{64})$/i.exec(authorization)?.[1];

  const failure = { success: false, message: "Invalid or expired session." };
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return jsonResponse(failure, 401, NO_STORE);
  }

  try {
    const tokenHash = await hashSessionToken(token);
    const session = await env.DB.prepare(
      `
      SELECT users.user_id, username, email, email_verified,
             strftime('%Y-%m-%dT%H:%M:%SZ', expires_at) AS expires_at
      FROM auth_sessions
      JOIN users ON users.user_id = auth_sessions.user_id
      WHERE token_hash = ?
        AND client_type = ?
        AND revoked_at IS NULL
        AND julianday(expires_at) > julianday('now')
        AND account_status = 'active'
      `
    )
      .bind(tokenHash, clientType)
      .first<AuthUser & { expires_at: string }>();

    if (!session) {
      return jsonResponse(failure, 401, NO_STORE);
    }

    return jsonResponse(
      {
        success: true,
        user: publicUser(session),
        session: { clientType, expiresAt: session.expires_at },
      },
      200,
      NO_STORE
    );
  } catch (error) {
    console.error(error);
    return jsonResponse(
      { success: false, message: "Internal server error." },
      500,
      NO_STORE
    );
  }
}
