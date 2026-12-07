import type { components } from "@amos.com/node";
import { embedIframeSearchParams } from "./embed-src";
import { isMessageFromEmbedIframe } from "./iframe-message";
import { decodeJwt, getEmbedOrigin } from "./jwt";
import { post } from "./messaging";
import { attachPaymentMethodFormListeners } from "./payment-method-form";
import {
  type Appearance,
  BITCOIN_CHECKOUT_EXPIRED_ERROR,
  type BitcoinCheckoutStartedEvent,
  CONFIRM_TIMEOUT_ERROR,
  CONFIRM_TIMEOUT_MS,
  CONFIRM_TOKEN_EXPIRED_ERROR,
  type ConfirmBitcoinPaymentResult,
  type Message,
} from "./types";

/**
 * How long after `expiresAt` the SDK still waits for the iframe's own
 * result. The iframe posts `expired` on its clock; this only covers a
 * frame that was removed or stopped running.
 */
export const BITCOIN_CHECKOUT_EXPIRY_GRACE_MS = 15_000;

/**
 * Build the iframe `src` URL for the embedded bitcoin checkout.
 */
export function getBitcoinCheckoutSrc(renderToken: string): string {
  const params = embedIframeSearchParams({ token: renderToken });
  return `${getEmbedOrigin(renderToken)}/iframe/bitcoin?${params}`;
}

/**
 * Iframe pixel height before the iframe reports its own. The checkout is
 * a short notice until {@link confirmBitcoinPayment} shows the QR code.
 */
export function getBitcoinCheckoutInitialHeight(): string {
  return "80px";
}

/**
 * Options accepted by {@link attachBitcoinCheckoutListeners}.
 */
export type BitcoinCheckoutListenerOptions = {
  /**
   * Custom appearance to apply when the iframe first becomes ready and
   * whenever the appearance changes.
   */
  appearance?: Appearance;
  /**
   * Called whenever the iframe asks the host page to resize it. Update
   * the iframe's `height` style here. The iframe grows when the QR code
   * appears.
   */
  onHeightChange?: (height: string) => void;
  /**
   * Called once the iframe has applied the requested appearance.
   */
  onAppearanceReady?: () => void;
  /**
   * Called when the iframe posts `IFRAME_READY` (embed JS is running).
   */
  onIframeReady?: () => void;
  /**
   * Called when the QR code is on screen and the iframe has started
   * waiting for the payer. Use it to show a waiting state on your page;
   * the result still arrives from {@link confirmBitcoinPayment}.
   */
  onCheckoutStarted?: (event: BitcoinCheckoutStartedEvent) => void;
};

/**
 * Controller returned by {@link attachBitcoinCheckoutListeners}.
 */
export type BitcoinCheckoutController = {
  /** Change listener options. `{ appearance }` is pushed to the iframe. */
  update: (patch: Partial<BitcoinCheckoutListenerOptions>) => void;
  /** Detach the iframe message listener. */
  destroy: () => void;
};

/**
 * Call `read()`'s handler each time the iframe reports that its QR code
 * is showing. Returns a function that stops listening.
 */
export function listenForBitcoinCheckoutStarted(
  iframe: HTMLIFrameElement,
  read: () => BitcoinCheckoutListenerOptions["onCheckoutStarted"],
): () => void {
  function handleMessage(event: MessageEvent<Message>) {
    if (
      isMessageFromEmbedIframe(event, iframe) &&
      event.data.type === "BITCOIN_CHECKOUT_STARTED"
    ) {
      read()?.({ expiresAt: event.data.expiresAt });
    }
  }

  window.addEventListener("message", handleMessage);
  return () => window.removeEventListener("message", handleMessage);
}

/**
 * Wire up the host-page side of the bitcoin checkout iframe on an
 * existing `<iframe>` element whose `src` is
 * {@link getBitcoinCheckoutSrc}.
 *
 * The handshake, appearance and height messages are the card and bank
 * form's, so this shares {@link attachPaymentMethodFormListeners}.
 */
export function attachBitcoinCheckoutListeners(
  iframe: HTMLIFrameElement,
  options: BitcoinCheckoutListenerOptions,
): BitcoinCheckoutController {
  let current = { ...options };
  const form = attachPaymentMethodFormListeners(iframe, current);
  const stopListening = listenForBitcoinCheckoutStarted(
    iframe,
    () => current.onCheckoutStarted,
  );

  return {
    update(patch) {
      current = { ...current, ...patch };
      form.update(patch);
    },
    destroy() {
      stopListening();
      form.destroy();
    },
  };
}

const TIMEOUT_RESULT: ConfirmBitcoinPaymentResult = {
  status: "failed",
  error: CONFIRM_TIMEOUT_ERROR,
};

/** Milliseconds from now until `expiresAt` plus the grace. Never negative. */
function msUntilExpiryBackstop(expiresAt: string): number {
  const expiresMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresMs)) {
    return BITCOIN_CHECKOUT_EXPIRY_GRACE_MS;
  }
  return Math.max(0, expiresMs - Date.now()) + BITCOIN_CHECKOUT_EXPIRY_GRACE_MS;
}

/** Keep only the result shapes this function documents. */
function toBitcoinResult(
  result: Extract<Message, { type: "CONFIRMATION_RESULT" }>["result"],
): ConfirmBitcoinPaymentResult {
  const paymentIntent =
    "paymentIntent" in result ? result.paymentIntent : undefined;

  if (result.status === "succeeded") {
    return paymentIntent
      ? { status: "succeeded", paymentIntent }
      : { status: "failed" };
  }

  const error = "error" in result ? result.error : undefined;
  if (error === CONFIRM_TIMEOUT_ERROR) {
    return TIMEOUT_RESULT;
  }
  if (error === CONFIRM_TOKEN_EXPIRED_ERROR) {
    return { status: "failed", error };
  }
  return {
    status: "failed",
    ...(error === BITCOIN_CHECKOUT_EXPIRED_ERROR ? { error } : {}),
    ...(paymentIntent ? { paymentIntent } : {}),
  };
}

/**
 * Start a bitcoin checkout in the embedded iframe and wait for the payer.
 *
 * Pass the embed JWT (`token`) returned by your server's
 * `POST /payment_intents` call, right after creating it: the token lasts
 * 10 seconds. The iframe confirms the payment intent as bitcoin, shows a
 * QR code, and watches for the payment.
 *
 * Unlike {@link confirmPayment}, this Promise stays pending while the
 * payer scans and pays, which can take minutes. It resolves:
 *
 * - `{ status: "succeeded", paymentIntent }` when the payment arrived.
 * - `{ status: "failed", error: "expired" }` when the QR code expired
 *   unpaid. Create a new payment intent and call this again.
 * - `{ status: "failed" }` when the checkout could not start.
 * - `{ status: "failed", error: "timeout" }` when the iframe did not
 *   answer: no QR code within {@link CONFIRM_TIMEOUT_MS}, or no result by
 *   {@link BITCOIN_CHECKOUT_EXPIRY_GRACE_MS} after expiry. That is
 *   uncertain, not a decline.
 *
 * This is not settlement proof. A payer can still pay after your page
 * stopped waiting, so record the payment from the
 * `payment_intent.succeeded` webhook or by retrieving the intent.
 */
export function confirmBitcoinPayment({
  iframe,
  token,
}: {
  iframe: HTMLIFrameElement | null | undefined;
  token: string;
}): Promise<ConfirmBitcoinPaymentResult> {
  if (!iframe?.contentWindow) {
    return Promise.resolve({ status: "failed" });
  }
  const frame = iframe;
  const { payment_intent_id: id }: components["schemas"]["EmbedTokenJwt"] =
    decodeJwt(token).payload;

  return new Promise((resolve) => {
    let timeoutId = setTimeout(
      () => settle(TIMEOUT_RESULT),
      CONFIRM_TIMEOUT_MS,
    );

    function settle(result: ConfirmBitcoinPaymentResult): void {
      clearTimeout(timeoutId);
      window.removeEventListener("message", handleMessage);
      resolve(result);
    }

    function handleMessage(event: MessageEvent<Message>) {
      if (!isMessageFromEmbedIframe(event, frame)) {
        return;
      }
      const message = event.data;

      if (message.type === "BITCOIN_CHECKOUT_STARTED") {
        // The QR code is up. Wait for the payer instead of the confirm call.
        clearTimeout(timeoutId);
        timeoutId = setTimeout(
          () => settle(TIMEOUT_RESULT),
          msUntilExpiryBackstop(message.expiresAt),
        );
        return;
      }

      if (message.type === "CONFIRMATION_RESULT") {
        settle(toBitcoinResult(message.result));
      }
    }

    window.addEventListener("message", handleMessage);
    post(frame, {
      type: "CONFIRM_PAYMENT_INTENT",
      token,
      id: id ?? undefined,
    });
  });
}
