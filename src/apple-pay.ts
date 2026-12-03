import {
  hideApplePayWaitingOverlay,
  setApplePayWaitingOverlayCompleting,
  showApplePayWaitingOverlay,
} from "./apple-pay-waiting-overlay";
import { embedIframeSearchParams } from "./embed-src";
import { getEmbedOrigin } from "./jwt";
import { post, updateApplePayButton } from "./messaging";
import type { ApplePayButtonElementProps, ApplePaySetupOptions } from "./types";
import {
  attachWalletButtonListeners,
  type WalletButtonListenerOptions,
  type WalletButtonUpdate,
} from "./wallet-button";

/**
 * Build the iframe `src` URL for the embedded Apple Pay button.
 */
export function getApplePayButtonSrc(renderToken: string): string {
  const params = embedIframeSearchParams({ token: renderToken });
  return `${getEmbedOrigin(renderToken)}/iframe/apple-pay?${params}`;
}

/**
 * Default iframe pixel height for the Apple Pay button.
 */
export function getApplePayButtonInitialHeight(): string {
  return "48px";
}

/**
 * Options accepted by {@link attachApplePayButtonListeners}.
 *
 * `buttonProps` are native `<apple-pay-button>` attributes and inner style.
 * Omitted fields keep Apple's defaults (`black` / `plain` / `en-US`).
 *
 * Pass `amount` and `onConfirm` to charge now. To save the card instead,
 * pass `setup` ({@link ApplePaySetupOptions}: the description and
 * management URL Apple requires, and optionally the `recurring` charge to
 * show in place of $0.00) and `onSetup`. A setup sheet asks Apple
 * for a merchant token, which can be charged again; it needs Apple Pay JS
 * version 14 (iOS 16, macOS 13), and the button does not appear on older
 * devices.
 */
export type ApplePayButtonListenerOptions = WalletButtonListenerOptions<
  ApplePayButtonElementProps,
  ApplePaySetupOptions
>;

/**
 * Controller returned by {@link attachApplePayButtonListeners} and
 * {@link mountAmosApplePayButton}.
 */
export type ApplePayButtonController = {
  /**
   * Update one or more listener options without re-attaching the
   * message listener. Pass `amount` or `merchantName` to push the new
   * value into the iframe; pass `height`, `buttonProps`,
   * `phoneRequired`, or `shippingAddressRequired` to restyle the Apple
   * Pay button or change sheet contact fields.
   */
  update: (
    patch: WalletButtonUpdate<ApplePayButtonElementProps, ApplePaySetupOptions>,
  ) => void;
  /**
   * Detach the iframe message listener.
   */
  destroy: () => void;
};

/**
 * Wire up the host-page side of the Apple Pay iframe message protocol
 * on an existing `<iframe>` element. Returns a controller for updating
 * options and tearing down the listener.
 *
 * The iframe is expected to have already been added to the DOM with the
 * correct `src` (see {@link getApplePayButtonSrc}).
 *
 * The Apple Pay button and `ApplePaySession` run inside the Amos embed
 * iframe so only Amos domains need Apple merchant registration. While
 * Apple Pay Code is open in a separate window, this host paints a
 * waiting overlay. Cancel (via {@link Message} `APPLE_PAY_CANCEL`) is
 * available until the buyer authorizes; after `CREATE_PAYMENT_INTENT`
 * or `CREATE_SETUP_INTENT` the overlay switches to a completing state
 * with no Cancel, then hides when `onConfirm` or `onSetup` settles.
 */
export function attachApplePayButtonListeners(
  iframe: HTMLIFrameElement,
  options: ApplePayButtonListenerOptions,
): ApplePayButtonController {
  return attachWalletButtonListeners(iframe, options, {
    sendButton: ({
      height,
      props,
      phoneRequired,
      shippingAddressRequired,
      setup,
    }) => {
      updateApplePayButton({
        iframe,
        height,
        props: props ?? {},
        phoneRequired,
        shippingAddressRequired,
        setup,
      });
    },
    onMessage: (message, current) => {
      if (message.type === "APPLE_PAY_WINDOW_OPEN") {
        showApplePayWaitingOverlay({
          mode: current.setup === undefined ? "payment" : "setup",
          onCancel: () => {
            post(iframe, { type: "APPLE_PAY_CANCEL" });
            hideApplePayWaitingOverlay();
          },
        });
      } else if (message.type === "APPLE_PAY_WINDOW_CLOSE") {
        hideApplePayWaitingOverlay();
      }
    },
    onConfirmStart: setApplePayWaitingOverlayCompleting,
    onConfirmSettled: hideApplePayWaitingOverlay,
    onDestroy: hideApplePayWaitingOverlay,
  });
}
