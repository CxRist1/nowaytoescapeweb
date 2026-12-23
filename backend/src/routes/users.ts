import type { Env } from "../types/env";
import { jsonResponse } from "../utils/response";

export async function handleUsers(env: Env): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { results } = await env.DB.prepare(`
      SELECT user_id AS userId, username, account_status AS accountStatus, created_at AS createdAt
      FROM users
      ORDER BY created_at DESC, rowid DESC
    `).all();
    return jsonResponse({ success: true, total: results.length, users: results }, 200, headers);
  } catch {
    return jsonResponse({ success: false, message: "Unable to load users." }, 500, headers);
  }
}
