// Test helper: opens a Worker wallet session directly in the D1 fixture (the signature path itself is tested in
// tests/v1622.test.mjs with a real secp256k1 key). Returns the Authorization header for that wallet.
import { AUTH_SCHEMA } from "../src/index.ts";
export async function authFor(db, address) {
  for (const q of AUTH_SCHEMA) await db.prepare(q).run();
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("INSERT INTO auth_sessions (token_hash, address, expires) VALUES (?, ?, ?)").bind(h, address.toLowerCase(), Date.now() + 3600_000).run();
  return { authorization: `Bearer ${token}` };
}
