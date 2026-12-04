import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { IFRAME_LOAD_TIMEOUT_MS } from "./handshake-reload";
import {
  mountAmosBitcoinCheckout,
  mountAmosCreditCardPaymentMethodForm,
  mountAmosExternalBankAccountForm,
  mountAmosGooglePayButton,
  mountAmosOnboarding,
  PAYMENT_IFRAME_SANDBOX,
  SKELETON_REVEAL_TIMEOUT_MS,
  WALLET_IFRAME_SANDBOX,
} from "./mount";
import type { Message, OnboardingAppearance } from "./types";

const RENDER_TOKEN = [
  btoa(JSON.stringify({ alg: "none" })),
  btoa(JSON.stringify({ env: "sandbox" })),
  "sig",
].join(".");

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function postFromIframe(
  iframe: HTMLIFrameElement,
  data: { type: string },
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data,
      origin: new URL(iframe.src).origin,
      source: iframe.contentWindow,
    }),
  );
}

describe("mountAmosCreditCardPaymentMethodForm skeleton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  test("keeps the iframe at opacity 1 and its default height under the skeleton", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
    });

    const wrapper = host.querySelector("[aria-busy='true']") as HTMLElement;
    const skeleton = host.querySelector(
      ".amos-js-form-skeleton",
    ) as HTMLElement;
    expect(controller.iframe.style.opacity).toBe("1");
    expect(controller.iframe.style.height).toBe("212px");
    expect(controller.iframe.height).toBe("212");
    expect(controller.iframe.width).toMatch(/^\d+$/);
    expect(Number(controller.iframe.width)).toBeGreaterThan(0);
    expect(controller.iframe.style.width).toBe(`${controller.iframe.width}px`);
    expect(controller.iframe.style.visibility).not.toBe("hidden");
    expect(controller.iframe.getAttribute("role")).toBeNull();
    expect(controller.iframe.title).toBe(
      "Secure credit card payment method form powered by Amos",
    );
    expect(controller.iframe.getAttribute("sandbox")).toBe(
      PAYMENT_IFRAME_SANDBOX,
    );
    expect(controller.iframe.allow).toBe("");
    expect(controller.iframe.inert).toBe(true);
    expect(controller.iframe.style.pointerEvents).toBe("none");
    expect(wrapper).not.toBeNull();
    expect(wrapper.style.overflow).toBe("hidden");
    expect(wrapper.style.width).toBe("100%");
    expect(wrapper.style.margin).toBe("");
    expect(skeleton).not.toBeNull();
    expect(skeleton.style.width).toBe("");
    expect(skeleton.style.margin).toBe("");

    controller.destroy();
  });

  test("stays covered until the handshake starts, then reveals 1.5s later if appearance never acks", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
    });

    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS);
    expect(host.querySelector(".amos-js-form-skeleton")).not.toBeNull();

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS - 1);
    expect(host.querySelector(".amos-js-form-skeleton")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(host.querySelector(".amos-js-form-skeleton")).toBeNull();
    expect(controller.iframe.style.opacity).toBe("1");
    expect(controller.iframe.style.width).toMatch(/^\d+px$/);
    expect(controller.iframe.width).toBe(
      controller.iframe.style.width.replace("px", ""),
    );
    expect(controller.iframe.inert).toBe(false);
    expect(controller.iframe.style.pointerEvents).toBe("");
    expect((host.firstElementChild as HTMLElement).style.overflow).toBe("");
    expect((host.firstElementChild as HTMLElement).style.width).toBe("100%");
    expect(host.querySelector("[aria-busy='true']")).toBeNull();

    controller.destroy();
  });

  test("reveals when the handshake completes and cancels the timer", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
    });

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    await vi.advanceTimersByTimeAsync(100);
    expect(host.querySelector(".amos-js-form-skeleton")).not.toBeNull();

    postFromIframe(controller.iframe, { type: "UPDATED_APPEARANCE" });

    expect(host.querySelector(".amos-js-form-skeleton")).toBeNull();
    expect(controller.iframe.style.opacity).toBe("1");
    expect(controller.iframe.style.width).toMatch(/^\d+px$/);
    expect(controller.iframe.width).toBe(
      controller.iframe.style.width.replace("px", ""),
    );
    expect(controller.iframe.inert).toBe(false);
    expect(controller.iframe.style.pointerEvents).toBe("");
    expect((host.firstElementChild as HTMLElement).style.overflow).toBe("");
    expect((host.firstElementChild as HTMLElement).style.width).toBe("100%");

    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS);
    expect(controller.iframe.style.opacity).toBe("1");
    expect(host.querySelector(".amos-js-form-skeleton")).toBeNull();

    controller.destroy();
  });
});

describe("mountAmosGooglePayButton skeleton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  test("reveals 1.5s after the handshake starts, or sooner when appearance acks", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const waiting = mountAmosGooglePayButton(host, {
      renderToken: RENDER_TOKEN,
      amount: "10.00",
      merchantName: "Amos",
      onConfirm: () => Promise.resolve({ status: "failed" }),
    });

    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS);
    expect(host.querySelector(".amos-js-wallet-skeleton")).not.toBeNull();

    postFromIframe(waiting.iframe, { type: "IFRAME_READY" });
    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS);
    expect(host.querySelector(".amos-js-wallet-skeleton")).toBeNull();
    waiting.destroy();

    host.replaceChildren();
    const early = mountAmosGooglePayButton(host, {
      renderToken: RENDER_TOKEN,
      amount: "10.00",
      merchantName: "Amos",
      onConfirm: () => Promise.resolve({ status: "failed" }),
    });
    postFromIframe(early.iframe, { type: "IFRAME_READY" });
    postFromIframe(early.iframe, { type: "UPDATED_APPEARANCE" });
    expect(host.querySelector(".amos-js-wallet-skeleton")).toBeNull();
    await vi.advanceTimersByTimeAsync(SKELETON_REVEAL_TIMEOUT_MS);
    expect(early.iframe.inert).toBe(false);
    early.destroy();
  });
});

describe("mountAmosExternalBankAccountForm", () => {
  test("mounts the intent iframe under a skeleton with the Plaid panel beside it", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosExternalBankAccountForm(host, {
      renderToken: RENDER_TOKEN,
      intentId: "ebai_123",
      getEmbedToken: async () => "embed.jwt",
    });

    const src = new URL(controller.iframe.src);
    expect(`${src.origin}${src.pathname}`).toBe(
      "https://js-sandbox.amos.com/iframe/external-bank-account",
    );
    expect(src.searchParams.get("token")).toBe(RENDER_TOKEN);
    expect(controller.iframe.getAttribute("sandbox")).toBe(
      PAYMENT_IFRAME_SANDBOX,
    );
    expect(host.querySelector(".amos-js-form-skeleton")).not.toBeNull();
    expect(
      host.querySelector("[data-amos-external-bank-account-panel]"),
    ).not.toBeNull();

    controller.destroy();
    expect(host.childElementCount).toBe(0);
  });
});

describe("mountAmosBitcoinCheckout", () => {
  test("mounts the bitcoin iframe under a skeleton and reports the QR code showing", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const onCheckoutStarted = vi.fn();
    const controller = mountAmosBitcoinCheckout(host, {
      renderToken: RENDER_TOKEN,
      onCheckoutStarted,
    });

    expect(new URL(controller.iframe.src).pathname).toBe("/iframe/bitcoin");
    expect(controller.iframe.name).toBe("amos-bitcoin-checkout");
    expect(controller.iframe.getAttribute("sandbox")).toBe(
      PAYMENT_IFRAME_SANDBOX,
    );
    expect(host.querySelector(".amos-js-form-skeleton")).not.toBeNull();

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "BITCOIN_CHECKOUT_STARTED",
          expiresAt: "2026-12-01T12:10:00.000Z",
        },
        origin: new URL(controller.iframe.src).origin,
        source: controller.iframe.contentWindow,
      }),
    );
    expect(onCheckoutStarted).toHaveBeenCalledWith({
      expiresAt: "2026-12-01T12:10:00.000Z",
    });

    controller.destroy();
    expect(host.querySelector("iframe")).toBeNull();
  });
});

describe("mountAmosGooglePayButton sandbox", () => {
  test("allows the payment sheet popup to leave the sandbox", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosGooglePayButton(host, {
      renderToken: RENDER_TOKEN,
      amount: "10.00",
      merchantName: "Amos",
      onConfirm: () => Promise.resolve({ status: "failed" }),
    });

    expect(controller.iframe.getAttribute("sandbox")).toBe(
      WALLET_IFRAME_SANDBOX,
    );
    expect(controller.iframe.allow).toBe("payment");

    controller.destroy();
  });
});

describe("mountAmosOnboarding appearance", () => {
  function mount(appearance: OnboardingAppearance) {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosOnboarding(host, {
      renderToken: RENDER_TOKEN,
      applicationId: "lea_123",
      getEmbedToken: async () => "embed.jwt",
      appearance,
    });
    const frameWindow = controller.iframe.contentWindow;
    if (!frameWindow) {
      throw new Error("iframe has no window");
    }
    const posted: Array<Message> = [];
    vi.spyOn(frameWindow, "postMessage").mockImplementation(
      (message: unknown) => {
        posted.push(message as Message);
      },
    );
    const sent = () =>
      posted.flatMap((message) =>
        message.type === "UPDATE_APPEARANCE" ? [message.appearance] : [],
      );
    return { controller, sent };
  }

  test("sends the application form's own variables and rules to the iframe", () => {
    const appearance: OnboardingAppearance = {
      themeVariables: { "--primary": "blue", "--success": "green" },
      rules: {
        ".Input": { borderRadius: "0" },
        ".Button--primary": { borderRadius: "999px" },
        ".Notice--warning": { backgroundColor: "var(--accent)" },
      },
    };
    const { controller, sent } = mount(appearance);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject(appearance);

    controller.destroy();
  });

  test("replaces the rules on update", () => {
    const { controller, sent } = mount({
      rules: { ".Button": { fontWeight: "600" } },
    });
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    controller.update({
      appearance: { rules: { ".Badge": { textTransform: "uppercase" } } },
    });

    expect(sent().at(-1)?.rules).toEqual({
      ".Badge": { textTransform: "uppercase" },
    });

    controller.destroy();
  });
});

describe("skipping sends that repeat the last one", () => {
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
    return (type: Message["type"]) =>
      posted.filter((message) => message.type === type);
  }

  test("the card form sends appearance and default values only when they change", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
      appearance: { themeVariables: { "--primary": "blue" } },
      defaultValues: { cardholderName: "Ada Lovelace" },
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    expect(sent("UPDATE_APPEARANCE")).toHaveLength(1);
    expect(sent("UPDATE_DEFAULT_VALUES")).toHaveLength(1);

    // Same content, new objects: what a host re-render passes.
    controller.update({
      appearance: { themeVariables: { "--primary": "blue" } },
      defaultValues: { cardholderName: "Ada Lovelace" },
    });
    expect(sent("UPDATE_APPEARANCE")).toHaveLength(1);
    expect(sent("UPDATE_DEFAULT_VALUES")).toHaveLength(1);

    controller.update({
      appearance: { themeVariables: { "--primary": "red" } },
      defaultValues: { cardholderName: "Grace Hopper" },
    });
    expect(sent("UPDATE_APPEARANCE")).toHaveLength(2);
    expect(sent("UPDATE_DEFAULT_VALUES")).toHaveLength(2);
    expect(sent("UPDATE_DEFAULT_VALUES").at(-1)).toMatchObject({
      defaultValues: { cardholderName: "Grace Hopper" },
    });

    controller.destroy();
  });

  test("the card form reports an iframe that never becomes ready", () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    const onLoadError = vi.fn();
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
      onLoadError,
    });

    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).toHaveBeenCalledOnce();
    expect(onLoadError).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "timeout", loaded: false }),
    );
    controller.destroy();
  });

  test("the card form takes a new onLoadError from update and stays quiet once ready", () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    const first = vi.fn();
    const second = vi.fn();
    const blocked = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
      onLoadError: first,
    });
    blocked.update({ onLoadError: second });
    const ready = mountAmosCreditCardPaymentMethodForm(
      document.body.appendChild(document.createElement("div")),
      { renderToken: RENDER_TOKEN, onLoadError: first },
    );
    postFromIframe(ready.iframe, { type: "IFRAME_READY" });

    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    blocked.destroy();
    ready.destroy();
  });

  test("a wallet button reports an iframe that never becomes ready", () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    const onLoadError = vi.fn();
    const controller = mountAmosGooglePayButton(host, {
      renderToken: RENDER_TOKEN,
      amount: "10.00",
      merchantName: "Amos",
      onConfirm: () => Promise.resolve({ status: "failed" }),
      onLoadError,
    });

    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).toHaveBeenCalledOnce();
    controller.destroy();
  });

  test("the card form sends everything again when the iframe reloads", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const controller = mountAmosCreditCardPaymentMethodForm(host, {
      renderToken: RENDER_TOKEN,
      appearance: { themeVariables: { "--primary": "blue" } },
      defaultValues: { cardholderName: "Ada Lovelace" },
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    postFromIframe(controller.iframe, { type: "IFRAME_READY" });

    expect(sent("UPDATE_APPEARANCE")).toHaveLength(2);
    expect(sent("UPDATE_DEFAULT_VALUES")).toHaveLength(2);

    controller.destroy();
  });

  test("a wallet button pushes its amount, name and button only when they change", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const onConfirm = async () => ({ status: "failed" as const });
    const controller = mountAmosGooglePayButton(host, {
      renderToken: RENDER_TOKEN,
      amount: "50.00",
      merchantName: "Acme",
      buttonProps: { buttonType: "pay" },
      onConfirm,
    });
    const sent = spyOnPosts(controller.iframe);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(1);
    expect(sent("UPDATE_MERCHANT_NAME")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")[0]).toMatchObject({
      height: "48px",
      props: { buttonType: "pay" },
    });

    // A host re-render: a new callback and equal values.
    controller.update({
      amount: "50.00",
      merchantName: "Acme",
      buttonProps: { buttonType: "pay" },
      onConfirm: async () => ({ status: "failed" as const }),
    });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(1);
    expect(sent("UPDATE_MERCHANT_NAME")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toHaveLength(1);

    controller.update({ amount: "75.00" });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(2);
    expect(sent("UPDATE_MERCHANT_NAME")).toHaveLength(1);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toHaveLength(1);

    controller.update({ height: "40px" });
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toHaveLength(2);

    postFromIframe(controller.iframe, { type: "IFRAME_READY" });
    expect(sent("UPDATE_AMOUNT")).toHaveLength(3);
    expect(sent("UPDATE_MERCHANT_NAME")).toHaveLength(2);
    expect(sent("UPDATE_GOOGLE_PAY_BUTTON")).toHaveLength(3);

    controller.destroy();
  });
});
