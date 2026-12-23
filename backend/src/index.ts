import { handleUsers } from "./routes/users";
import type { Env } from "./types/env";
import { handleLogin, handleRegister, handleSession } from "./routes/auth";
import { jsonResponse } from "./utils/response";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/users") {
      return handleUsers(env);
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/auth/register"
    ) {
      return handleRegister(request, env);
    }
    if (
      request.method === "POST" &&
      url.pathname === "/api/auth/login"
    ) {
      return handleLogin(request, env);
    }

    if (request.method === "GET" && url.pathname === "/api/auth/session") {
      return handleSession(request, env);
    }

    if (request.method === "GET" && url.pathname === "/") {
      return jsonResponse({
        success: true,
        message: "No Way API is running.",
      });
    }

    return jsonResponse(
      {
        success: false,
        message: "Route not found.",
      },
      404
    );
  },
};
