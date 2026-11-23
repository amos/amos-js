import type { components } from "@amos.com/node";

/**
 * Decode one base64url JWT segment as UTF-8 text.
 *
 * JWTs use the URL-safe alphabet (`-` and `_`) without padding, which `atob`
 * rejects, and `atob` returns one character per byte, so the bytes are decoded
 * as UTF-8 afterwards.
 */
function decodeSegment(segment: string): string {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);

  if (typeof atob !== "function") {
    return Buffer.from(padded, "base64").toString("utf8");
  }

  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Decode a JWT into its `{ header, payload, signature }` parts without
 * verifying the signature.
 *
 * Works in both browser (`atob`) and Node (`Buffer`) environments.
 */
export function decodeJwt(token: string | undefined): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
} {
  const [header = "", payload = "", signature = ""] = token?.split(".") ?? [];

  return {
    header: JSON.parse(decodeSegment(header)),
    payload: JSON.parse(decodeSegment(payload)),
    signature,
  };
}

/**
 * Resolve the Amos embed origin (production vs. sandbox) from a render
 * token's decoded payload.
 *
 * Production: `https://js.amos.com`. Sandbox: `https://js-sandbox.amos.com`.
 */
export function getEmbedOrigin(renderToken: string): string {
  const { env = "sandbox" }: components["schemas"]["RenderTokenJwt"] =
    decodeJwt(renderToken).payload;

  return env === "production"
    ? "https://js.amos.com"
    : "https://js-sandbox.amos.com";
}
