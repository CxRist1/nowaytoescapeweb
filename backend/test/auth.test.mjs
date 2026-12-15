import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createTestHarness } from "wrangler";

test("Register, Login and session validation against local D1", async (t) => {
  const server = createTestHarness({
    workers: [{ configPath: "wrangler.jsonc" }],
  });
  t.after(() => server.close());
  await server.listen();

  const { DB } = await server.getWorker().getEnv();
  // The local fixture mirrors the existing authentication tables in noway-db.
  await DB.batch([
    DB.prepare(`
      CREATE TABLE users (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL COLLATE NOCASE UNIQUE,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        password_hash TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
        account_status TEXT NOT NULL DEFAULT 'active'
          CHECK (account_status IN ('active', 'suspended', 'banned')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login_at TEXT
      )
    `),
    DB.prepare(`
      CREATE TABLE auth_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        client_type TEXT NOT NULL CHECK (client_type IN ('website', 'unity')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TEXT NOT NULL,
        revoked_at TEXT
      )
    `),
  ]);

  const post = (route, body) => server.fetch(`/api/auth/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const checkSession = (headers) => server.fetch("/api/auth/session", { headers });

  const account = {
    username: "SessionPlayer",
    email: " Player+Game@Example.test ",
    password: randomUUID(),
  };
  const registered = await post("register", account);
  assert.equal(registered.status, 201);
  const { user } = await registered.json();
  assert.equal(user.email, account.email.trim().toLowerCase());
  assert.equal((await post("register", account)).status, 409);

  await t.test("Register rejects malformed JSON, wrong field types and invalid email", async () => {
    const malformed = await server.fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.status, 400);

    const invalidAccount = { ...account, username: "InvalidPlayer" };
    for (const body of [
      null,
      { ...invalidAccount, username: 123 },
      { ...invalidAccount, email: 123 },
      { ...invalidAccount, password: 123 },
      { ...invalidAccount, email: "invalid-email" },
      { ...invalidAccount, email: "player@-example.test" },
      { ...invalidAccount, email: "player..game@example.test" },
    ]) {
      const response = await post("register", body);
      assert.equal(response.status, 400);
    }

    const { count } = await DB.prepare("SELECT count(*) AS count FROM users").first();
    assert.equal(count, 1);
  });

  await t.test("rejects invalid client types and credentials", async () => {
    const request = { login: account.username, password: account.password };
    assert.equal((await post("login", { ...request, clientType: "desktop" })).status, 400);

    const unknown = await post("login", {
      ...request, login: "missing", clientType: "website",
    });
    const wrongPassword = await post("login", {
      ...request, password: randomUUID(), clientType: "website",
    });
    assert.equal(unknown.status, 401);
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(await unknown.json(), await wrongPassword.json());
  });

  await t.test("issues separate sessions and rejects expired or revoked sessions", async () => {
    const website = await post("login", {
      login: account.username, password: account.password, clientType: "website",
    });
    const unity = await post("login", {
      login: account.email, password: account.password, clientType: "unity",
    });
    assert.equal(website.status, 200);
    assert.equal(unity.status, 200);

    const cookie = website.headers.get("Set-Cookie");
    assert.match(cookie, /^__Host-noway-session=[a-f0-9]{64};/);
    for (const attribute of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=86400"]) {
      assert.ok(cookie.split("; ").includes(attribute), `missing cookie attribute ${attribute}`);
    }

    const webBody = await website.json();
    const unityBody = await unity.json();
    assert.equal(webBody.user.userId, user.userId);
    assert.equal(unityBody.user.userId, user.userId);
    assert.equal(webBody.session.token, undefined);
    assert.match(unityBody.session.token, /^[a-f0-9]{64}$/);

    const cookiePair = cookie.split(";")[0];
    const webToken = cookiePair.slice(cookiePair.indexOf("=") + 1);
    assert.notEqual(webToken, unityBody.session.token, "clients should receive separate tokens");

    const cookieHeaders = { Cookie: cookiePair };
    const bearerHeaders = { Authorization: `Bearer ${unityBody.session.token}` };
    for (const headers of [cookieHeaders, bearerHeaders]) {
      const session = await checkSession(headers);
      assert.equal(session.status, 200);
      assert.equal((await session.json()).user.userId, user.userId);
    }
    assert.equal((await checkSession({ Authorization: `Bearer ${webToken}` })).status, 401);

    const { results } = await DB.prepare(
      "SELECT token_hash FROM auth_sessions WHERE user_id = ? ORDER BY client_type"
    ).bind(user.userId).all();
    const expectedHashes = [unityBody.session.token, webToken].map(
      (token) => createHash("sha256").update(token).digest("hex")
    );
    assert.deepEqual(results.map(({ token_hash }) => token_hash), expectedHashes);

    const savedUser = await DB.prepare(
      "SELECT password_hash, last_login_at FROM users WHERE user_id = ?"
    ).bind(user.userId).first();
    assert.match(savedUser.password_hash, /^pbkdf2_sha256\$/);
    assert.ok(savedUser.last_login_at);

    await DB.prepare("UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?")
      .bind(expectedHashes[1]).run();
    assert.equal((await checkSession(cookieHeaders)).status, 401);
    assert.equal((await checkSession(bearerHeaders)).status, 200);

    await DB.prepare("UPDATE auth_sessions SET expires_at = CURRENT_TIMESTAMP WHERE token_hash = ?")
      .bind(expectedHashes[0]).run();
    assert.equal((await checkSession(bearerHeaders)).status, 401);
  });
});
