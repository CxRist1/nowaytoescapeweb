const ITERATIONS = 100_000;
const KEY_LENGTH = 256;

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();

  const salt = crypto.getRandomValues(new Uint8Array(16));

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const hash = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: ITERATIONS,
    },
    keyMaterial,
    KEY_LENGTH
  );

  const saltBase64 = bufferToBase64(salt.buffer);
  const hashBase64 = bufferToBase64(hash);

  return `pbkdf2_sha256$${ITERATIONS}$${saltBase64}$${hashBase64}`;
}

export async function verifyPassword(
  password: string,
  storedHash?: string
): Promise<boolean> {
  // Keep the derivation cost when no account matches or its stored hash is invalid.
  let salt = new Uint8Array(16);
  let iterations = ITERATIONS;
  let expectedHash: Uint8Array | undefined;
  const parts = storedHash?.split("$");

  if (parts?.length === 4) {
    const [algorithm, iterationsString, saltBase64, hashBase64] = parts;
    const storedIterations = Number(iterationsString);

    if (
      algorithm === "pbkdf2_sha256" &&
      Number.isInteger(storedIterations) &&
      storedIterations > 0 &&
      storedIterations <= ITERATIONS &&
      /^[A-Za-z0-9+/]{22}==$/.test(saltBase64) &&
      /^[A-Za-z0-9+/]{43}=$/.test(hashBase64)
    ) {
      salt = Uint8Array.from(atob(saltBase64), (byte) => byte.charCodeAt(0));
      expectedHash = Uint8Array.from(atob(hashBase64), (byte) => byte.charCodeAt(0));
      iterations = storedIterations;
    }
  }

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const hash = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    keyMaterial,
    KEY_LENGTH
  );

  return expectedHash !== undefined && crypto.subtle.timingSafeEqual(hash, expectedHash);
}
