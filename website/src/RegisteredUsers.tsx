import { useEffect, useState } from "react";

interface MonitorUser {
  userId: string;
  username: string;
  accountStatus: string;
  createdAt: string;
}

function isMonitorUser(row: unknown): row is MonitorUser {
  if (!row || typeof row !== "object") return false;
  return ["userId", "username", "accountStatus", "createdAt"].every(
    key => typeof (row as Record<string, unknown>)[key] === "string"
  );
}

export function RegisteredUsers() {
  const [users, setUsers] = useState<MonitorUser[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    document.title = "Registered Users | No Way to Escape";
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/users", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data?.success !== true || !Array.isArray(data.users) ||
            data.total !== data.users.length || !data.users.every(isMonitorUser)) {
          throw new Error("Invalid response");
        }
        if (!controller.signal.aborted) setUsers(data.users);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setLoading(true);
    setFailed(false);
    setRevision(value => value + 1);
  }

  return (
    <main lang="en" className="mx-auto max-w-4xl px-5 py-12">
      <a className="text-auth-accent" href="/">← No Way to Escape</a>
      <h1 className="auth-heading mt-8">Registered Users</h1>
      <div className="my-6 flex items-center justify-between gap-4">
        <p>Total Users <strong className="ml-2 text-2xl">{users?.length ?? "—"}</strong></p>
        <button className="submit-button" disabled={loading} onClick={refresh}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {failed && <p role="alert" className="form-error mb-4">Unable to load users.</p>}
      {users?.length === 0 && <p role="status">No registered users yet.</p>}
      {users && users.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-auth-line">
          <table className="w-full text-left [&_td]:p-3 [&_th]:p-3">
            <thead className="bg-auth-field text-auth-muted">
              <tr><th>Username</th><th>Status</th><th>Created At (UTC)</th></tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.userId} className="border-t border-auth-line">
                  <td>{user.username}</td><td>{user.accountStatus}</td>
                  <td className="whitespace-nowrap">{user.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
