/// <reference types="googlepay" />

import type { components } from "@amos.com/node";
import { embedIframeSearchParams } from "./embed-src";
import { getEmbedOrigin } from "./jwt";
import { updateGooglePayButton } from "./messaging";
import type {
  GooglePayButtonElementProps,
  GooglePaySetupOptions,
} from "./types";
import {
  attachWalletButtonListeners,
  type WalletButtonListenerOptions,
  type WalletButtonUpdate,
} from "./wallet-button";

/**
 * Build the iframe `src` URL for the embedded Google Pay button.
 */
export function getGooglePayButtonSrc(renderToken: string): string {
  const params = embedIframeSearchParams({ token: renderToken });
  return `${getEmbedOrigin(renderToken)}/iframe/google-pay?${params}`;
}

/**
 * Default iframe pixel height for the Google Pay button.
 */
export function getGooglePayButtonInitialHeight(): string {
  return "48px";
}

/**
 * Options accepted by {@link attachGooglePayButtonListeners}.
 *
 * `buttonProps` are native Google Pay button attributes and inner style.
 * Omitted fields keep Amos paint defaults (`buttonType: "plain"`,
 * `buttonSizeMode: "fill"`). Compact: `buttonSizeMode: "static"` and
 * `style.width`.
 *
 * Pass `amount` and `onConfirm` to charge now. To save the card instead,
 * pass `setup` and `onSetup`. `setup: true` shows $0.00;
 * `setup: { recurring: { amount: "25.00" } }` shows what you will charge
 * ({@link GooglePaySetupOptions}). A setup sheet only offers cards saved to
 * the payer's Google Account, because a card that exists only on a device
 * can't be charged again later.
 */
export type GooglePayButtonListenerOptions = WalletButtonListenerOptions<
  GooglePayButtonElementProps,
  true | GooglePaySetupOptions
>;

/**
 * Controller returned by {@link attachGooglePayButtonListeners} and
 * {@link mountAmosGooglePayButton}.
 */
export type GooglePayButtonController = {
  /**
   * Update one or more listener options without re-attaching the
   * message listener. Pass `amount` or `merchantName` to push the new
   * value into the iframe; pass `height`, `buttonProps`,
   * `phoneRequired`, or `shippingAddressRequired` to restyle the Google
   * Pay button or change sheet contact fields.
   */
  update: (
    patch: WalletButtonUpdate<
      GooglePayButtonElementProps,
      true | GooglePaySetupOptions
    >,
  ) => void;
  /**
   * Detach the iframe message listener.
   */
  destroy: () => void;
};

/**
 * Wire up the host-page side of the Google Pay iframe message protocol
 * on an existing `<iframe>` element. Returns a controller for updating
 * options and tearing down the listener.
 *
 * The iframe is expected to have already been added to the DOM with the
 * correct `src` (see {@link getGooglePayButtonSrc}).
 */
export function attachGooglePayButtonListeners(
  iframe: HTMLIFrameElement,
  options: GooglePayButtonListenerOptions,
): GooglePayButtonController {
  return attachWalletButtonListeners(iframe, options, {
    sendButton: ({
      height,
      props,
      phoneRequired,
      shippingAddressRequired,
      setup,
    }) => {
      updateGooglePayButton({
        iframe,
        height,
        props: props ?? {},
        phoneRequired,
        shippingAddressRequired,
        setup,
      });
    },
  });
}

/**
 * Result of {@link formatGooglePayPaymentData}.
 */
export type FormattedGooglePayPaymentData = {
  paymentMethod: components["schemas"]["EmbedConfirmGooglePayPaymentMethodInput"];
};

/**
 * Transform raw Google Pay payment data into an Amos-compatible
 * `paymentMethod` payload. Use this when integrating with the raw
 * Google Pay API directly instead of through
 * {@link mountAmosGooglePayButton} (or the React equivalent).
 *
 * Street and name come from CARD `billingAddress`; email from the
 * top-level field; phone from shipping when present, otherwise billing.
 */
export function formatGooglePayPaymentData({
  paymentData,
}: {
  paymentData: google.payments.api.PaymentData;
}): FormattedGooglePayPaymentData {
  const billing = paymentData.paymentMethodData.info?.billingAddress;
  const shipping = paymentData.shippingAddress;
  return {
    paymentMethod: {
      type: "googlepay",
      billing_address_attributes: {
        name: billing?.name,
        address_line1: billing?.address1,
        address_line2: billing?.address2,
        city: billing?.locality,
        state: billing?.administrativeArea,
        postal_code: billing?.postalCode,
        country: billing?.countryCode,
        email: paymentData.email,
        phone: shipping?.phoneNumber ?? billing?.phoneNumber,
      },
      card_profile_attributes: {
        wallet_payload: paymentData.paymentMethodData.tokenizationData.token,
      },
    },
  };
}
