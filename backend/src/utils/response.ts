export function jsonResponse(
  data: unknown,
  status: number = 200,
  additionalHeaders?: HeadersInit
): Response {
  const headers = new Headers(additionalHeaders);
  headers.set("Content-Type", "application/json");

  return new Response(JSON.stringify(data), { status, headers });
}
