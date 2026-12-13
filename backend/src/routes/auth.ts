import type { Env } from "../types/env";
import { hashPassword,verifyPassword } from "../utils/password";
import { jsonResponse } from "../utils/response";

export async function handleRegister(
  request: Request,
  env: Env
): Promise<Response> {
  try {
    const body = await request.json<{
      username?: string;
      email?: string;
      password?: string;
    }>();

    const username = body.username?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password;

    if (!username || !email || !password) {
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

export async function handleLogin(
  request: Request,
  env: Env
): Promise<Response> {
  try {
    const body = await request.json<{
      login?: string;
      password?: string;
      clientType?: "website" | "unity";
    }>();

    const login = body.login?.trim();
    const password = body.password;
    const clientType = body.clientType;

    if (!login || !password || !clientType) {
      return jsonResponse(
        {
          success: false,
          message: "Username/email and password are required.",
        },
        400
      );
    }

    const user = await env.DB.prepare(
      `
      SELECT
        user_id,
        username,
        email,
        password_hash,
        email_verified,
        account_status
      FROM users
      WHERE username = ? OR email = ?
      LIMIT 1
      `
    )
      .bind(login, login.toLowerCase())
      .first<{
        user_id: string;
        username: string;
        email: string;
        password_hash: string;
        email_verified: number;
        account_status: string;
      }>();

    if (!user) {
      return jsonResponse(
        {
          success: false,
          message: "Invalid username/email or password.",
        },
        401
      );
    }

    const passwordValid = await verifyPassword(
      password,
      user.password_hash
    );

    if (!passwordValid) {
      return jsonResponse(
        {
          success: false,
          message: "Invalid username/email or password.",
        },
        401
      );
    }

    if (user.account_status !== "active") {
      return jsonResponse(
        {
          success: false,
          message: "This account is not active.",
        },
        403
      );
    }

    return jsonResponse({
      success: true,
      message: "Login successful.",
      user: {
        userId: user.user_id,
        username: user.username,
        email: user.email,
        emailVerified: user.email_verified === 1,
      },
    });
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