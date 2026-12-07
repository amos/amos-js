import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  CONFIRM_TIMEOUT_MS,
  type ConfirmPaymentResult,
  type ConfirmSetupResult,
  confirmPayment,
  confirmSetup,
  isConfirmTimeout,
  isConfirmTokenExpired,
  validateForm,
} from "./index";
import { createMessage } from "./types";

function unsignedJwt(payload: object): string {
  const encode = (value: object) => btoa(JSON.stringify(value));
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(payload)}.sig`;
}

function embedIframe(): HTMLIFrameElement {
  const iframe = document.createElement("iframe");
  iframe.src = `${location.origin}/`;
  document.body.append(iframe);
  return iframe;
}

function postFromIframe(
  iframe: HTMLIFrameElement,
  result: ConfirmPaymentResult | ConfirmSetupResult,
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: createMessage({ type: "CONFIRMATION_RESULT", result }),
      origin: location.origin,
      source: iframe.contentWindow,
    }),
  );
}

describe("isConfirmTimeout", () => {
  test("is true only for failed + error timeout", () => {
    expect(isConfirmTimeout({ status: "failed", error: "timeout" })).toBe(true);
    expect(isConfirmTimeout({ status: "failed" })).toBe(false);
    expect(
      isConfirmTimeout({
        status: "succeeded",
        paymentIntent: { id: "pi_1" } as never,
      }),
    ).toBe(false);
    expect(isConfirmTimeout(null)).toBe(false);
  });
});

describe("confirmPayment timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  test("missing iframe is a decline, not a timeout", async () => {
    await expect(
      confirmPayment({
        iframe: null,
        token: unsignedJwt({ payment_intent_id: "pi_1" }),
      }),
    ).resolves.toEqual({ status: "failed" });
  });

  test("resolves timeout after CONFIRM_TIMEOUT_MS when the iframe is silent", async () => {
    const iframe = embedIframe();
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_1" }),
    });

    await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS - 1);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({
      status: "failed",
      error: "timeout",
    });
  });

  test("forwards an iframe timeout result", async () => {
    const iframe = embedIframe();
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_1" }),
    });
    postFromIframe(iframe, { status: "failed", error: "timeout" });
    await expect(pending).resolves.toEqual({
      status: "failed",
      error: "timeout",
    });
  });

  test("keeps a processor decline distinct from timeout", async () => {
    const iframe = embedIframe();
    const paymentIntent = { id: "pi_declined", state: "failed" };
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_declined" }),
    });
    postFromIframe(iframe, {
      status: "failed",
      paymentIntent: paymentIntent as never,
    });
    await expect(pending).resolves.toEqual({
      status: "failed",
      paymentIntent,
    });
    expect(
      isConfirmTimeout({
        status: "failed",
        paymentIntent: paymentIntent as never,
      }),
    ).toBe(false);
  });
});

describe("confirm with an expired embed token", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test("isConfirmTokenExpired is true only for failed + error token_expired", () => {
    expect(
      isConfirmTokenExpired({ status: "failed", error: "token_expired" }),
    ).toBe(true);
    expect(isConfirmTokenExpired({ status: "failed", error: "timeout" })).toBe(
      false,
    );
    expect(isConfirmTokenExpired({ status: "failed" })).toBe(false);
    expect(isConfirmTokenExpired(undefined)).toBe(false);
  });

  test("confirmPayment forwards it, and it is not a timeout", async () => {
    const iframe = embedIframe();
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_1" }),
    });
    postFromIframe(iframe, { status: "failed", error: "token_expired" });

    const result = await pending;
    expect(result).toEqual({ status: "failed", error: "token_expired" });
    expect(isConfirmTokenExpired(result)).toBe(true);
    expect(isConfirmTimeout(result)).toBe(false);
  });

  test("confirmSetup forwards it", async () => {
    const iframe = embedIframe();
    const pending = confirmSetup({
      iframe,
      token: unsignedJwt({ setup_intent_id: "seti_1" }),
    });
    postFromIframe(iframe, { status: "failed", error: "token_expired" });
    await expect(pending).resolves.toEqual({
      status: "failed",
      error: "token_expired",
    });
  });

  test("still drops an error string it does not know", async () => {
    const iframe = embedIframe();
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_1" }),
    });
    postFromIframe(iframe, {
      status: "failed",
      error: "something_new",
    } as never);
    await expect(pending).resolves.toEqual({ status: "failed" });
  });
});

describe("confirmSetup timeout", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test("forwards an iframe timeout result", async () => {
    const iframe = embedIframe();
    const pending = confirmSetup({
      iframe,
      token: unsignedJwt({ setup_intent_id: "seti_1" }),
    });
    postFromIframe(iframe, { status: "failed", error: "timeout" });
    await expect(pending).resolves.toEqual({
      status: "failed",
      error: "timeout",
    });
  });
});

function postRawFromIframe(
  iframe: HTMLIFrameElement,
  data: unknown,
  source: MessageEventSource | null = iframe.contentWindow,
  origin: string = location.origin,
): void {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source }));
}

describe("confirm result shapes", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  function confirmPaymentWith(result: unknown) {
    const iframe = embedIframe();
    const pending = confirmPayment({
      iframe,
      token: unsignedJwt({ payment_intent_id: "pi_1" }),
    });
    postRawFromIframe(iframe, { type: "CONFIRMATION_RESULT", result });
    return pending;
  }

  function confirmSetupWith(result: unknown) {
    const iframe = embedIframe();
    const pending = confirmSetup({
      iframe,
      token: unsignedJwt({ setup_intent_id: "seti_1" }),
    });
    postRawFromIframe(iframe, { type: "CONFIRMATION_RESULT", result });
    return pending;
  }

  test("a succeeded payment keeps its intent", async () => {
    const paymentIntent = { id: "pi_1" };
    await expect(
      confirmPaymentWith({ status: "succeeded", paymentIntent }),
    ).resolves.toEqual({ status: "succeeded", paymentIntent });
  });

  test("a succeeded setup keeps its intent", async () => {
    const setupIntent = { id: "seti_1" };
    await expect(
      confirmSetupWith({ status: "succeeded", setupIntent }),
    ).resolves.toEqual({ status: "succeeded", setupIntent });
  });

  test("a success for the other kind of intent is a failure", async () => {
    await expect(
      confirmPaymentWith({ status: "succeeded", setupIntent: { id: "s" } }),
    ).resolves.toEqual({ status: "failed" });
    await expect(
      confirmSetupWith({ status: "succeeded", paymentIntent: { id: "p" } }),
    ).resolves.toEqual({ status: "failed" });
  });

  test("a failure without a body is only a status", async () => {
    await expect(confirmPaymentWith({ status: "failed" })).resolves.toEqual({
      status: "failed",
    });
    await expect(confirmSetupWith({ status: "failed" })).resolves.toEqual({
      status: "failed",
    });
  });

  test("a failed setup keeps its intent", async () => {
    const setupIntent = { id: "seti_1" };
    await expect(
      confirmSetupWith({ status: "failed", setupIntent }),
    ).resolves.toEqual({ status: "failed", setupIntent });
  });

  test("a bank verification error is kept, with the intent when present", async () => {
    const paymentIntent = { id: "pi_1" };
    await expect(
      confirmPaymentWith({
        status: "failed",
        error: "bank_verification_pending",
      }),
    ).resolves.toEqual({
      status: "failed",
      error: "bank_verification_pending",
    });
    await expect(
      confirmPaymentWith({
        status: "failed",
        error: "bank_verification_failed",
        paymentIntent,
      }),
    ).resolves.toEqual({
      status: "failed",
      error: "bank_verification_failed",
      paymentIntent,
    });
  });

  test("an unknown error string is dropped", async () => {
    await expect(
      confirmPaymentWith({ status: "failed", error: "something_else" }),
    ).resolves.toEqual({ status: "failed" });
  });

  test("a result from another window or origin is ignored", async () => {
    vi.useFakeTimers();
    try {
      const iframe = embedIframe();
      const other = embedIframe();
      const pending = confirmPayment({
        iframe,
        token: unsignedJwt({ payment_intent_id: "pi_1" }),
      });
      const message = {
        type: "CONFIRMATION_RESULT",
        result: { status: "succeeded", paymentIntent: { id: "pi_forged" } },
      };
      postRawFromIframe(iframe, message, other.contentWindow);
      postRawFromIframe(
        iframe,
        message,
        iframe.contentWindow,
        "https://x.test",
      );
      await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS);
      await expect(pending).resolves.toEqual({
        status: "failed",
        error: "timeout",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("validateForm", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function validate(iframe: HTMLIFrameElement) {
    const posted: Array<{ type?: string; requestId?: string }> = [];
    const contentWindow = iframe.contentWindow;
    if (contentWindow) {
      vi.spyOn(contentWindow, "postMessage").mockImplementation(
        (message: { type?: string; requestId?: string }) => {
          posted.push(message);
        },
      );
    }
    const pending = validateForm({ iframe });
    return { pending, requestId: posted[0]?.requestId };
  }

  test("resolves the iframe's answer for the matching request", async () => {
    const iframe = embedIframe();
    const { pending, requestId } = validate(iframe);
    expect(requestId).toBeTypeOf("string");

    postRawFromIframe(iframe, {
      type: "VALIDATE_FORM",
      requestId: "another-request",
      isValid: true,
    });
    postRawFromIframe(iframe, {
      type: "VALIDATE_FORM",
      requestId,
      isValid: true,
    });

    await expect(pending).resolves.toBe(true);
  });

  test("ignores an answer that did not come from the iframe", async () => {
    const iframe = embedIframe();
    const other = embedIframe();
    const { pending, requestId } = validate(iframe);

    postRawFromIframe(
      iframe,
      { type: "VALIDATE_FORM", requestId, isValid: true },
      other.contentWindow,
    );
    postRawFromIframe(
      iframe,
      { type: "VALIDATE_FORM", requestId, isValid: true },
      iframe.contentWindow,
      "https://x.test",
    );

    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toBe(false);
  });

  test("resolves false when the iframe never answers", async () => {
    const { pending } = validate(embedIframe());
    await vi.advanceTimersByTimeAsync(4999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBe(false);
  });
});
