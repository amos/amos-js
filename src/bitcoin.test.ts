import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  attachBitcoinCheckoutListeners,
  BITCOIN_CHECKOUT_EXPIRY_GRACE_MS,
  confirmBitcoinPayment,
  getBitcoinCheckoutSrc,
} from "./bitcoin";
import {
  type BitcoinCheckoutStartedEvent,
  CONFIRM_TIMEOUT_MS,
  createMessage,
  type Message,
} from "./types";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const EXPIRES_AT = "2026-12-01T12:10:00.000Z";
const UNTIL_EXPIRY_MS = Date.parse(EXPIRES_AT) - NOW;

function jwt(payload: Record<string, unknown>): string {
  return `e30.${btoa(JSON.stringify(payload))}.sig`;
}

const EMBED_TOKEN = jwt({ payment_intent_id: "pi_123" });
const PAYMENT_INTENT = { id: "pi_123", state: "succeeded" } as const;

function setup() {
  const iframe = document.createElement("iframe");
  iframe.src = `${location.origin}/`;
  document.body.append(iframe);

  const posted: Array<Message> = [];
  const frameWindow = iframe.contentWindow;
  if (!frameWindow) {
    throw new Error("iframe has no window");
  }
  vi.spyOn(frameWindow, "postMessage").mockImplementation(
    (message: unknown) => {
      posted.push(message as Message);
    },
  );

  function fromIframe(message: Message): void {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: createMessage(message),
        origin: location.origin,
        source: frameWindow,
      }),
    );
  }

  return { iframe, posted, fromIframe };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("getBitcoinCheckoutSrc", () => {
  test("points at the bitcoin iframe on the token's embed origin", () => {
    const url = new URL(getBitcoinCheckoutSrc(jwt({ env: "production" })));

    expect(url.origin).toBe("https://js.amos.com");
    expect(url.pathname).toBe("/iframe/bitcoin");
    expect(url.searchParams.get("token")).toBe(jwt({ env: "production" }));
  });
});

describe("confirmBitcoinPayment", () => {
  test("posts the confirm with the intent id from the embed token", () => {
    const { iframe, posted } = setup();

    void confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });

    expect(posted).toEqual([
      { type: "CONFIRM_PAYMENT_INTENT", token: EMBED_TOKEN, id: "pi_123" },
    ]);
  });

  test("stays pending past the card confirm timeout once the QR code shows, then resolves paid", async () => {
    const { iframe, fromIframe } = setup();
    const settled = vi.fn();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    void result.then(settled);
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });
    await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS * 4);

    expect(settled).not.toHaveBeenCalled();

    fromIframe({
      type: "CONFIRMATION_RESULT",
      result: { status: "succeeded", paymentIntent: PAYMENT_INTENT },
    });

    await expect(result).resolves.toEqual({
      status: "succeeded",
      paymentIntent: PAYMENT_INTENT,
    });
  });

  test("resolves expired when the iframe reports the QR code expired", async () => {
    const { iframe, fromIframe } = setup();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });
    fromIframe({
      type: "CONFIRMATION_RESULT",
      result: { status: "failed", error: "expired" },
    });

    await expect(result).resolves.toEqual({
      status: "failed",
      error: "expired",
    });
  });

  test("resolves token_expired when the embed token expired before the checkout", async () => {
    const { iframe, fromIframe } = setup();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    fromIframe({
      type: "CONFIRMATION_RESULT",
      result: { status: "failed", error: "token_expired" },
    });

    await expect(result).resolves.toEqual({
      status: "failed",
      error: "token_expired",
    });
  });

  test("resolves a plain failure when the checkout could not start", async () => {
    const { iframe, fromIframe } = setup();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    fromIframe({ type: "CONFIRMATION_RESULT", result: { status: "failed" } });

    await expect(result).resolves.toEqual({ status: "failed" });
  });

  test("times out when no QR code shows within the confirm timeout", async () => {
    const { iframe } = setup();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS);

    await expect(result).resolves.toEqual({
      status: "failed",
      error: "timeout",
    });
  });

  test("times out after expiry plus the grace when the iframe goes silent", async () => {
    const { iframe, fromIframe } = setup();
    const settled = vi.fn();

    const result = confirmBitcoinPayment({ iframe, token: EMBED_TOKEN });
    void result.then(settled);
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });

    await vi.advanceTimersByTimeAsync(
      UNTIL_EXPIRY_MS + BITCOIN_CHECKOUT_EXPIRY_GRACE_MS - 1,
    );
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({
      status: "failed",
      error: "timeout",
    });
  });

  test("ignores a result posted by another window", async () => {
    const { iframe } = setup();
    const settled = vi.fn();

    void confirmBitcoinPayment({ iframe, token: EMBED_TOKEN }).then(settled);
    window.dispatchEvent(
      new MessageEvent("message", {
        data: createMessage({
          type: "CONFIRMATION_RESULT",
          result: { status: "succeeded", paymentIntent: PAYMENT_INTENT },
        }),
        origin: "https://evil.example",
        source: window,
      }),
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).not.toHaveBeenCalled();
  });

  test("fails at once when the iframe has no window", async () => {
    await expect(
      confirmBitcoinPayment({ iframe: null, token: EMBED_TOKEN }),
    ).resolves.toEqual({ status: "failed" });
  });
});

describe("attachBitcoinCheckoutListeners", () => {
  test("answers the handshake and reports the QR code showing", () => {
    const { iframe, posted, fromIframe } = setup();
    const onCheckoutStarted =
      vi.fn<(event: BitcoinCheckoutStartedEvent) => void>();
    const onHeightChange = vi.fn<(height: string) => void>();
    const controller = attachBitcoinCheckoutListeners(iframe, {
      onCheckoutStarted,
      onHeightChange,
    });

    fromIframe({ type: "IFRAME_READY" });
    fromIframe({ type: "UPDATE_HEIGHT", height: "320px" });
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });

    expect(posted.map((message) => message.type)).toEqual([
      "PARENT_ACKNOWLEDGED_IFRAME_READY",
      "UPDATE_APPEARANCE",
    ]);
    expect(onHeightChange).toHaveBeenCalledWith("320px");
    expect(onCheckoutStarted).toHaveBeenCalledWith({ expiresAt: EXPIRES_AT });

    controller.destroy();
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });
    expect(onCheckoutStarted).toHaveBeenCalledTimes(1);
  });

  test("calls the handler given to update()", () => {
    const { iframe, fromIframe } = setup();
    const first = vi.fn();
    const second = vi.fn();
    const controller = attachBitcoinCheckoutListeners(iframe, {
      onCheckoutStarted: first,
    });

    controller.update({ onCheckoutStarted: second });
    fromIframe({ type: "BITCOIN_CHECKOUT_STARTED", expiresAt: EXPIRES_AT });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ expiresAt: EXPIRES_AT });
    controller.destroy();
  });
});
