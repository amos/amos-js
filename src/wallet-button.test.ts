import { afterEach, describe, expect, test, vi } from "vitest";
import { mountAmosApplePayButton, mountAmosGooglePayButton } from "./mount";
import type { Message } from "./types";

function token(payload: Record<string, string>): string {
  return [
    btoa(JSON.stringify({ alg: "none" })),
    btoa(JSON.stringify(payload)),
    "sig",
  ].join(".");
}

const RENDER_TOKEN = token({ env: "sandbox" });
const SETUP_TOKEN = token({ setup_intent_id: "seti_1" });
const PAYMENT_TOKEN = token({ payment_intent_id: "pi_1" });

const customerCreateAttributes = { email: "payer@example.com" };
const applePaySetup = {
  paymentDescription: "Monthly gift to Acme",
  managementURL: "https://acme.example/account/payment-methods",
};

function postFromIframe(iframe: HTMLIFrameElement, data: Message): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data,
      origin: new URL(iframe.src).origin,
      source: iframe.contentWindow,
    }),
  );
}

function spyOnPosts(iframe: HTMLIFrameElement) {
  const frameWindow = iframe.contentWindow;
  if (!frameWindow) {
    throw new Error("iframe has no window");
  }
  const posted: Array<Message> = [];
  vi.spyOn(frameWindow, "postMessage").mockImplementation(
    (message: unknown) => {
      posted.push(message as Message);
    },
  );
  return <TType extends Message["type"]>(type: TType) =>
    posted.filter(
      (message): message is Extract<Message, { type: TType }> =>
        message.type === type,
    );
}

function host(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("a wallet button that charges", () => {
  test("sends no setup and confirms a payment intent", async () => {
    const onConfirm = vi.fn(
      async ({
        confirmPayment,
      }: {
        confirmPayment: (token: string) => Promise<unknown>;
      }) => {
        void confirmPayment(PAYMENT_TOKEN);
        return { status: "failed" as const };
      },
    );
    const controller = mountAmosGooglePayButton(host(), {
      renderToken: RENDER_TOKEN,
      amount: "50.00",
      merchantName: "Acme",
      onConfirm,
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")[0]).not.toHaveProperty("setup");

    postFromIframe(controller.iframe, {
      type: "CREATE_PAYMENT_INTENT",
      paymentIntentCreateAttributes: { amount: 5000 },
      customerCreateAttributes,
    });
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledOnce());
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({
      paymentIntentCreateAttributes: { amount: 5000 },
      customerCreateAttributes,
    });
    expect(sent("CONFIRM_PAYMENT_INTENT")).toMatchObject([{ id: "pi_1" }]);
    expect(sent("CONFIRM_SETUP_INTENT")).toHaveLength(0);

    controller.destroy();
  });

  test("ignores a setup request from the iframe", () => {
    const onConfirm = vi.fn(async () => ({ status: "failed" as const }));
    const controller = mountAmosGooglePayButton(host(), {
      renderToken: RENDER_TOKEN,
      amount: "50.00",
      merchantName: "Acme",
      onConfirm,
    });
    const sent = spyOnPosts(controller.iframe);
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    postFromIframe(controller.iframe, {
      type: "CREATE_SETUP_INTENT",
      customerCreateAttributes,
    });

    expect(onConfirm).not.toHaveBeenCalled();
    expect(sent("CONFIRM_SETUP_INTENT")).toHaveLength(0);
    controller.destroy();
  });
});

describe("a wallet button that saves the card", () => {
  test("Google Pay sends setup, no amount, and confirms a setup intent", async () => {
    const onSetup = vi.fn(
      async ({
        confirmSetup,
      }: {
        confirmSetup: (token: string) => Promise<unknown>;
      }) => {
        void confirmSetup(SETUP_TOKEN);
        return { status: "failed" as const };
      },
    );
    const controller = mountAmosGooglePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: true,
      onSetup,
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(0);
    expect(sent("UPDATE_MERCHANT_NAME")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toMatchObject([{ setup: true }]);

    postFromIframe(controller.iframe, {
      type: "CREATE_SETUP_INTENT",
      customerCreateAttributes,
    });
    await vi.waitFor(() => expect(onSetup).toHaveBeenCalledOnce());
    expect(onSetup.mock.calls[0]?.[0]).toMatchObject({
      customerCreateAttributes,
    });
    expect(sent("CONFIRM_SETUP_INTENT")).toMatchObject([
      { id: "seti_1", token: SETUP_TOKEN },
    ]);
    expect(sent("CONFIRM_PAYMENT_INTENT")).toHaveLength(0);

    controller.destroy();
  });

  test("Apple Pay sends the description and management URL", () => {
    const controller = mountAmosApplePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: applePaySetup,
      onSetup: async () => ({ status: "failed" as const }),
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    expect(sent("UPDATE_AMOUNT")).toHaveLength(0);
    expect(sent("UPDATE_APPLE_PAY_BUTTON")).toMatchObject([
      { setup: applePaySetup },
    ]);
    controller.destroy();
  });

  test("never charges when an older iframe opens a payment sheet", () => {
    const onSetup = vi.fn(async () => ({ status: "failed" as const }));
    const controller = mountAmosGooglePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: true,
      onSetup,
    });
    const sent = spyOnPosts(controller.iframe);
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    postFromIframe(controller.iframe, {
      type: "CREATE_PAYMENT_INTENT",
      paymentIntentCreateAttributes: { amount: 0 },
      customerCreateAttributes,
    });

    expect(onSetup).not.toHaveBeenCalled();
    expect(sent("CONFIRM_PAYMENT_INTENT")).toHaveLength(0);
    expect(sent("CONFIRM_SETUP_INTENT")).toHaveLength(0);
    controller.destroy();
  });

  test("re-sends the button when the Apple Pay setup options change", () => {
    const controller = mountAmosApplePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: applePaySetup,
      onSetup: async () => ({ status: "failed" as const }),
    });
    const sent = spyOnPosts(controller.iframe);
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    controller.update({ setup: { ...applePaySetup } });
    expect(sent("UPDATE_APPLE_PAY_BUTTON")).toHaveLength(1);

    controller.update({
      setup: { ...applePaySetup, paymentDescription: "Annual gift to Acme" },
    });
    expect(sent("UPDATE_APPLE_PAY_BUTTON")).toHaveLength(2);
    expect(sent("UPDATE_APPLE_PAY_BUTTON")[1]).toMatchObject({
      setup: { paymentDescription: "Annual gift to Acme" },
    });
    controller.destroy();
  });

  test("sends the recurring charge so the sheet can show it", () => {
    const google = mountAmosGooglePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: { recurring: { amount: "25.00" } },
      onSetup: async () => ({ status: "failed" as const }),
    });
    const sentGoogle = spyOnPosts(google.iframe);
    postFromIframe(google.iframe, { type: "IFRAME_READY" });
    expect(sentGoogle("UPDATE_GOOGLE_PAY_BUTTON")).toMatchObject([
      { setup: { recurring: { amount: "25.00" } } },
    ]);

    // A new amount is sent to the mounted button; nothing remounts.
    google.update({ setup: { recurring: { amount: "50.00" } } });
    expect(sentGoogle("UPDATE_GOOGLE_PAY_BUTTON")[1]).toMatchObject({
      setup: { recurring: { amount: "50.00" } },
    });

    const recurring = {
      amount: "25.00",
      intervalUnit: "month",
      intervalCount: 1,
    } as const;
    const apple = mountAmosApplePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: { ...applePaySetup, recurring },
      onSetup: async () => ({ status: "failed" as const }),
    });
    const sentApple = spyOnPosts(apple.iframe);
    postFromIframe(apple.iframe, { type: "IFRAME_READY" });
    expect(sentApple("UPDATE_APPLE_PAY_BUTTON")).toMatchObject([
      { setup: { ...applePaySetup, recurring } },
    ]);

    google.destroy();
    apple.destroy();
  });
});

describe("Apple Pay waiting overlay", () => {
  function overlayText(): string | undefined {
    return document
      .querySelector("[data-amos-apple-pay-waiting]")
      ?.textContent?.replace(/\s+/g, " ");
  }

  test("talks about a payment when the button charges", async () => {
    let finish: (value: { status: "failed" }) => void = () => {};
    const controller = mountAmosApplePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      amount: "25.00",
      onConfirm: () => new Promise((resolve) => (finish = resolve)),
    });
    spyOnPosts(controller.iframe);
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    postFromIframe(controller.iframe, { type: "APPLE_PAY_WINDOW_OPEN" });
    expect(overlayText()).toContain("Complete your payment");
    expect(overlayText()).toContain("Cancel payment");

    postFromIframe(controller.iframe, {
      type: "CREATE_PAYMENT_INTENT",
      paymentIntentCreateAttributes: { amount: 2500 },
      customerCreateAttributes,
    });
    expect(overlayText()).toContain("Completing your payment…");

    finish({ status: "failed" });
    await vi.waitFor(() => expect(overlayText()).toBeUndefined());
    controller.destroy();
  });

  test("never says payment when the button saves the card", async () => {
    let finish: (value: { status: "failed" }) => void = () => {};
    const controller = mountAmosApplePayButton(host(), {
      renderToken: RENDER_TOKEN,
      merchantName: "Acme",
      setup: applePaySetup,
      onSetup: () => new Promise((resolve) => (finish = resolve)),
    });
    spyOnPosts(controller.iframe);
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    postFromIframe(controller.iframe, { type: "APPLE_PAY_WINDOW_OPEN" });
    expect(overlayText()).toContain("Finish saving your card");
    expect(overlayText()).not.toMatch(/payment/i);

    postFromIframe(controller.iframe, {
      type: "CREATE_SETUP_INTENT",
      customerCreateAttributes,
    });
    expect(overlayText()).toContain("Saving your card…");
    expect(overlayText()).not.toMatch(/payment/i);

    finish({ status: "failed" });
    await vi.waitFor(() => expect(overlayText()).toBeUndefined());
    controller.destroy();
  });
});
