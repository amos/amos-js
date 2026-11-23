import type { components } from "@amos.com/node";
import { appearanceWithDefaults } from "./appearance-defaults";
import { armIframeHandshakeReload } from "./handshake-reload";
import { isMessageFromEmbedIframe } from "./iframe-message";
import {
  confirmPayment,
  sendParentReadyMessage,
  updateAmount,
  updateAppearance,
  updateMerchantName,
} from "./messaging";
import { createSentPayloads } from "./sent-payloads";
import type {
  ConfirmPaymentResult,
  Message,
  WalletContactRequirements,
  WalletCustomerCreateAttributes,
} from "./types";

const DEFAULT_WALLET_BUTTON_HEIGHT = "48px";

/**
 * Options shared by the Apple Pay and Google Pay button listeners.
 * `TButtonProps` is the wallet's own button attributes.
 */
export type WalletButtonListenerOptions<TButtonProps> =
  WalletContactRequirements & {
    /**
     * Major-currency decimal string shown in the wallet sheet
     * (e.g. `"50.00"` for $50.00). Converted to cents in
     * `paymentIntentCreateAttributes.amount`.
     */
    amount: string;
    /** A user-visible merchant name. */
    merchantName: string;
    /**
     * Painted button height. CSS length (e.g. `"48px"`).
     * @default "48px"
     */
    height?: string;
    /**
     * The wallet button's native attributes and inner style. Omitted
     * fields keep the wallet's defaults. The button fills the iframe —
     * size the mount slot, not the button.
     */
    buttonProps?: TButtonProps;
    /**
     * Called whenever the iframe asks the host page to resize it. Update
     * the iframe's `height` style here.
     */
    onHeightChange?: (height: string) => void;
    /**
     * Called once the iframe has applied the requested appearance and is
     * ready to be revealed.
     */
    onAppearanceReady?: () => void;
    /**
     * Called when the iframe posts `IFRAME_READY` (embed JS is running).
     */
    onIframeReady?: () => void;
    /**
     * Called when the buyer authorizes in the wallet sheet. Create a
     * payment intent on your server, then `await confirmPayment(token)`.
     * `customerCreateAttributes` is {@link WalletCustomerCreateAttributes},
     * not Amos `CreateCustomerInput`.
     */
    onConfirm: ({
      paymentIntentCreateAttributes,
      customerCreateAttributes,
      confirmPayment,
    }: {
      paymentIntentCreateAttributes: components["schemas"]["CreatePaymentIntentInput"];
      customerCreateAttributes: WalletCustomerCreateAttributes;
      confirmPayment: (token: string) => Promise<ConfirmPaymentResult>;
    }) => Promise<ConfirmPaymentResult>;
  };

/** What a wallet button listener returns. */
export type WalletButtonController<TButtonProps> = {
  update: (patch: Partial<WalletButtonListenerOptions<TButtonProps>>) => void;
  destroy: () => void;
};

/** The parts of the button a wallet pushes into its iframe. */
type WalletButton<TButtonProps> = {
  height: string;
  props: TButtonProps | undefined;
  phoneRequired: boolean | undefined;
  shippingAddressRequired: boolean | undefined;
};

/**
 * Host-page side of the wallet iframe protocol, shared by Apple Pay and
 * Google Pay: the handshake, the amount, merchant name and button pushes,
 * and the confirm callback.
 *
 * Each value is pushed after every `IFRAME_READY`, and afterwards only when
 * `update()` changes it.
 */
export function attachWalletButtonListeners<TButtonProps>(
  iframe: HTMLIFrameElement,
  options: WalletButtonListenerOptions<TButtonProps>,
  wallet: {
    /** Post this wallet's button message. */
    sendButton: (button: WalletButton<TButtonProps>) => void;
    /** Messages only this wallet handles. */
    onMessage?: (message: Message) => void;
    /** The buyer authorized and `onConfirm` is about to run. */
    onConfirmStart?: () => void;
    /** `onConfirm` settled, either way. */
    onConfirmSettled?: () => void;
    onDestroy?: () => void;
  },
): WalletButtonController<TButtonProps> {
  let current: WalletButtonListenerOptions<TButtonProps> = { ...options };
  // React calls `update()` on first paint, before the iframe has left
  // about:blank. Queue until IFRAME_READY so postMessage targetOrigin matches.
  let ready = false;
  const sent = createSentPayloads();
  const handshakeReload = armIframeHandshakeReload(iframe, {
    onBeforeReload: () => {
      ready = false;
    },
  });

  function pushChanged(): void {
    if (sent.changed("amount", current.amount)) {
      updateAmount({ iframe, amount: current.amount });
    }
    if (sent.changed("merchantName", current.merchantName)) {
      updateMerchantName({ iframe, merchantName: current.merchantName });
    }
    const button: WalletButton<TButtonProps> = {
      height: current.height ?? DEFAULT_WALLET_BUTTON_HEIGHT,
      props: current.buttonProps,
      phoneRequired: current.phoneRequired,
      shippingAddressRequired: current.shippingAddressRequired,
    };
    if (sent.changed("button", button)) {
      wallet.sendButton(button);
    }
  }

  function handleMessage(event: MessageEvent<Message>) {
    // Ignore messages from other frames / windows.
    if (!isMessageFromEmbedIframe(event, iframe)) {
      return;
    }

    switch (event.data.type) {
      case "IFRAME_READY":
        handshakeReload.noteReady();
        ready = true;
        sent.reset();
        sendParentReadyMessage(iframe);
        updateAppearance({
          iframe,
          appearance: appearanceWithDefaults({}, { initial: true }),
        });
        pushChanged();
        current.onIframeReady?.();
        break;

      case "UPDATE_HEIGHT":
        current.onHeightChange?.(event.data.height);
        break;

      case "UPDATED_APPEARANCE":
        current.onAppearanceReady?.();
        break;

      case "CREATE_PAYMENT_INTENT":
        wallet.onConfirmStart?.();
        void current
          .onConfirm({
            paymentIntentCreateAttributes:
              event.data.paymentIntentCreateAttributes,
            customerCreateAttributes: event.data.customerCreateAttributes,
            confirmPayment: (token) => confirmPayment({ iframe, token }),
          })
          .catch(() => ({ status: "failed" as const }))
          .finally(() => {
            wallet.onConfirmSettled?.();
          });
        break;

      default:
        wallet.onMessage?.(event.data);
    }
  }

  window.addEventListener("message", handleMessage);

  return {
    update(patch) {
      current = { ...current, ...patch };
      if (ready) {
        pushChanged();
      }
    },
    destroy() {
      handshakeReload.cancel();
      window.removeEventListener("message", handleMessage);
      wallet.onDestroy?.();
    },
  };
}
