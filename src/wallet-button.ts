import type { components } from "@amos.com/node";
import { appearanceWithDefaults } from "./appearance-defaults";
import {
  armIframeHandshakeReload,
  type IframeLoadErrorEvent,
} from "./handshake-reload";
import { isMessageFromEmbedIframe } from "./iframe-message";
import {
  confirmPayment,
  confirmSetup,
  sendParentReadyMessage,
  updateAmount,
  updateAppearance,
  updateMerchantName,
} from "./messaging";
import { createSentPayloads } from "./sent-payloads";
import type {
  ConfirmPaymentResult,
  ConfirmSetupResult,
  Message,
  WalletContactRequirements,
  WalletCustomerCreateAttributes,
} from "./types";

const DEFAULT_WALLET_BUTTON_HEIGHT = "48px";

/** Called when the payer authorizes a wallet sheet that charges now. */
type WalletConfirmHandler = ({
  paymentIntentCreateAttributes,
  customerCreateAttributes,
  confirmPayment,
}: {
  paymentIntentCreateAttributes: components["schemas"]["CreatePaymentIntentInput"];
  customerCreateAttributes: WalletCustomerCreateAttributes;
  confirmPayment: (token: string) => Promise<ConfirmPaymentResult>;
}) => Promise<ConfirmPaymentResult>;

/** Called when the payer authorizes a wallet sheet that saves the card. */
type WalletSetupHandler = ({
  customerCreateAttributes,
  confirmSetup,
}: {
  customerCreateAttributes: WalletCustomerCreateAttributes;
  confirmSetup: (token: string) => Promise<ConfirmSetupResult>;
}) => Promise<ConfirmSetupResult>;

/** A wallet button that charges `amount` when the payer authorizes. */
type WalletPaymentOptions = {
  /**
   * Major-currency decimal string shown in the wallet sheet
   * (e.g. `"50.00"` for $50.00). Converted to cents in
   * `paymentIntentCreateAttributes.amount`.
   */
  amount: string;
  /**
   * Called when the buyer authorizes in the wallet sheet. Create a
   * payment intent on your server, then `await confirmPayment(token)`.
   * `customerCreateAttributes` is {@link WalletCustomerCreateAttributes},
   * not Amos `CreateCustomerInput`.
   */
  onConfirm: WalletConfirmHandler;
  setup?: undefined;
  onSetup?: undefined;
};

/**
 * A wallet button that saves the payer's card without charging it, so you
 * can charge it later. The sheet shows no final amount.
 */
type WalletSetupOptions<TSetup> = {
  /**
   * Save the card instead of charging it. The wallet returns a card you
   * can charge again, where an ordinary payment sheet returns one that is
   * good for a single charge.
   */
  setup: TSetup;
  /**
   * Called when the payer authorizes in the wallet sheet. Create a setup
   * intent on your server, then `await confirmSetup(token)`.
   * `customerCreateAttributes` is {@link WalletCustomerCreateAttributes},
   * not Amos `CreateCustomerInput`.
   */
  onSetup: WalletSetupHandler;
  amount?: undefined;
  onConfirm?: undefined;
};

/** The options a wallet button takes whether it charges or saves. */
type WalletButtonSharedOptions<TButtonProps> = WalletContactRequirements & {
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
   * Called once if the iframe has not posted `IFRAME_READY` within
   * `IFRAME_LOAD_TIMEOUT_MS` (15 s) of mount, usually because its origin is
   * blocked on this device or network. Report it from the host page and
   * tell the customer the payment fields could not load.
   */
  onLoadError?: (event: IframeLoadErrorEvent) => void;
};

/**
 * Options shared by the Apple Pay and Google Pay button listeners: either
 * `amount` and `onConfirm` to charge now, or `setup` and `onSetup` to save
 * the card. `TButtonProps` is the wallet's own button attributes and
 * `TSetup` is what that wallet needs to save a card.
 */
export type WalletButtonListenerOptions<TButtonProps, TSetup> =
  WalletButtonSharedOptions<TButtonProps> &
    (WalletPaymentOptions | WalletSetupOptions<TSetup>);

/**
 * What `update()` accepts: any of the options. To switch a mounted button
 * between charging and saving, clear the other mode's options in the same
 * call (`{ setup: undefined, onSetup: undefined, amount, onConfirm }`).
 */
export type WalletButtonUpdate<TButtonProps, TSetup> = Partial<
  WalletButtonSharedOptions<TButtonProps> & {
    amount: string;
    onConfirm: WalletConfirmHandler;
    setup: TSetup;
    onSetup: WalletSetupHandler;
  }
>;

/** What a wallet button listener returns. */
export type WalletButtonController<TButtonProps, TSetup> = {
  update: (patch: WalletButtonUpdate<TButtonProps, TSetup>) => void;
  destroy: () => void;
};

/** The parts of the button a wallet pushes into its iframe. */
type WalletButton<TButtonProps, TSetup> = {
  height: string;
  props: TButtonProps | undefined;
  phoneRequired: boolean | undefined;
  shippingAddressRequired: boolean | undefined;
  /** Set when the button saves the card instead of charging it. */
  setup: TSetup | undefined;
};

/**
 * Host-page side of the wallet iframe protocol, shared by Apple Pay and
 * Google Pay: the handshake, the amount, merchant name and button pushes,
 * and the confirm or setup callback.
 *
 * Each value is pushed after every `IFRAME_READY`, and afterwards only when
 * `update()` changes it.
 */
export function attachWalletButtonListeners<TButtonProps, TSetup>(
  iframe: HTMLIFrameElement,
  options: WalletButtonListenerOptions<TButtonProps, TSetup>,
  wallet: {
    /** Post this wallet's button message. */
    sendButton: (button: WalletButton<TButtonProps, TSetup>) => void;
    /** Messages only this wallet handles, with the options as they are now. */
    onMessage?: (
      message: Message,
      current: WalletButtonUpdate<TButtonProps, TSetup>,
    ) => void;
    /** The buyer authorized and `onConfirm` or `onSetup` is about to run. */
    onConfirmStart?: () => void;
    /** `onConfirm` or `onSetup` settled, either way. */
    onConfirmSettled?: () => void;
    onDestroy?: () => void;
  },
): WalletButtonController<TButtonProps, TSetup> {
  let current: WalletButtonUpdate<TButtonProps, TSetup> = { ...options };
  // React calls `update()` on first paint, before the iframe has left
  // about:blank. Queue until IFRAME_READY so postMessage targetOrigin matches.
  let ready = false;
  const sent = createSentPayloads();
  const handshakeReload = armIframeHandshakeReload(iframe, {
    onBeforeReload: () => {
      ready = false;
    },
    onLoadError: (event) => current.onLoadError?.(event),
  });

  function pushChanged(): void {
    // A button that saves the card has no amount to show.
    const { amount, merchantName } = current;
    if (amount !== undefined && sent.changed("amount", amount)) {
      updateAmount({ iframe, amount });
    }
    if (
      merchantName !== undefined &&
      sent.changed("merchantName", merchantName)
    ) {
      updateMerchantName({ iframe, merchantName });
    }
    const button: WalletButton<TButtonProps, TSetup> = {
      height: current.height ?? DEFAULT_WALLET_BUTTON_HEIGHT,
      props: current.buttonProps,
      phoneRequired: current.phoneRequired,
      shippingAddressRequired: current.shippingAddressRequired,
      setup: current.setup,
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

      case "CREATE_PAYMENT_INTENT": {
        // A button that saves the card must never charge it. An embed that
        // predates wallet setup ignores `setup` and opens a payment sheet;
        // drop what it authorized instead of confirming a payment.
        const { onConfirm } = current;
        if (current.setup !== undefined || !onConfirm) {
          wallet.onConfirmSettled?.();
          break;
        }
        wallet.onConfirmStart?.();
        void onConfirm({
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
      }

      case "CREATE_SETUP_INTENT": {
        const { onSetup } = current;
        if (current.setup === undefined || !onSetup) {
          wallet.onConfirmSettled?.();
          break;
        }
        wallet.onConfirmStart?.();
        void onSetup({
          customerCreateAttributes: event.data.customerCreateAttributes,
          confirmSetup: (token) => confirmSetup({ iframe, token }),
        })
          .catch(() => ({ status: "failed" as const }))
          .finally(() => {
            wallet.onConfirmSettled?.();
          });
        break;
      }

      default:
        wallet.onMessage?.(event.data, current);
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
