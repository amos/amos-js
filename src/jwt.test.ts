import { describe, expect, it } from "vitest";
import { decodeJwt, getEmbedOrigin } from "./jwt";

function base64Url(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function token(payload: unknown): string {
  return `${base64Url({ alg: "HS256", typ: "JWT" })}.${base64Url(payload)}.sig`;
}

describe("decodeJwt", () => {
  it("decodes the header, payload and signature", () => {
    expect(decodeJwt(token({ env: "production" }))).toEqual({
      header: { alg: "HS256", typ: "JWT" },
      payload: { env: "production" },
      signature: "sig",
    });
  });

  it("decodes segments that use the URL-safe alphabet", () => {
    // These values put `-` and `_` in the encoded segment, which `atob`
    // rejects unless they are mapped back to `+` and `/`.
    const payload = { a: "??>>~~", b: "a?b>c~d", c: "https://x.test/?q=~" };
    const encoded = token(payload);
    expect(encoded.split(".")[1]).toMatch(/[-_]/);
    expect(decodeJwt(encoded).payload).toEqual(payload);
  });

  it("decodes non-ASCII claims as UTF-8", () => {
    const payload = { name: "Café Zoë 東京 ✓" };
    expect(decodeJwt(token(payload)).payload).toEqual(payload);
  });

  it("decodes segments of every padding length", () => {
    for (const value of ["", "a", "ab", "abc", "abcd"]) {
      expect(decodeJwt(token({ value })).payload).toEqual({ value });
    }
  });
});

describe("getEmbedOrigin", () => {
  it("uses the production origin for production tokens", () => {
    expect(getEmbedOrigin(token({ env: "production" }))).toBe(
      "https://js.amos.com",
    );
  });

  it("uses the sandbox origin for everything else", () => {
    expect(getEmbedOrigin(token({ env: "sandbox" }))).toBe(
      "https://js-sandbox.amos.com",
    );
    expect(getEmbedOrigin(token({}))).toBe("https://js-sandbox.amos.com");
  });
});
