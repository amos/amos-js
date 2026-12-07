import type { components } from "@amos.com/node";
import { isMessageFromEmbedIframe } from "./iframe-message";
import { decodeJwt } from "./jwt";
import { getBankPlaidSession } from "./plaid-session";
import { randomRequestId } from "./random-id";
import {
  type Appearance,
  type ApplePayButtonElementProps,
  type ApplePaySetupOptions,
  type BankVerificationConfirmError,
  CONFIRM_TIMEOUT_MS,
  type ConfirmPaymentResult,
  type ConfirmSetupResult,
  type ConfirmTimeoutResult,
  type ConfirmTokenExpiredResult,
  createMessage,
  type GooglePayButtonElementProps,
  type GooglePaySetupOptions,
  isBankVerificationConfirmError,
  isConfirmTimeout,
  isConfirmTokenExpired,
  type Message,
  type PaymentMethodFormDefaultValues,
  type PaymentMethodFormField,
} from "./types";

type Iframe = HTMLIFrameElement | null | undefined;

/**
 * Resolve the Amos embed origin from an iframe's configured `src`.
 *
 * Integrators are expected to set `src` via the SDK's `get*Src` helpers
 * before calling messaging functions.
 */
export function getIframeTargetOrigin(iframe: HTMLIFrameElement): string {
  return new URL(iframe.src).origin;
}

/**
 * Post one message to the embed iframe, addressed to its own origin.
 * Returns `false` without posting when the iframe has no window yet.
 */
export function post(iframe: Iframe, message: Message): boolean {
  if (!iframe?.contentWindow) {
    return false;
  }

  iframe.contentWindow.postMessage(
    createMessage(message),
    getIframeTargetOrigin(iframe),
  );
  return true;
}

/**
 * Wait for the embed iframe to post a message of `type` that `matches`.
 *
 * Resolves with that message, or `undefined` after `timeoutMs`. Messages
 * from any other window or origin are ignored. The listener is attached
 * before this returns, so call it before posting the request.
 */
function awaitReply<TType extends Message["type"]>({
  iframe,
  type,
  timeoutMs,
  matches = () => true,
}: {
  iframe: Iframe;
  type: TType;
  timeoutMs: number;
  matches?: (message: Extract<Message, { type: TType }>) => boolean;
}): Promise<Extract<Message, { type: TType }> | undefined> {
  function isReply(
    message: Message,
  ): message is Extract<Message, { type: TType }> {
    return message.type === type;
  }

  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      window.removeEventListener("message", handleMessage);
      resolve(undefined);
    }, timeoutMs);

    function handleMessage(event: MessageEvent<Message>) {
      if (!iframe || !isMessageFromEmbedIframe(event, iframe)) {
        return;
      }
      const message = event.data;
      if (!isReply(message) || !matches(message)) {
        return;
      }
      window.removeEventListener("message", handleMessage);
      clearTimeout(timeoutId);
      resolve(message);
    }

    window.addEventListener("message", handleMessage);
  });
}

/**
 * Notify the embedded iframe that the host page is ready to receive
 * messages. The SDK calls this internally after receiving an
 * `IFRAME_READY` event from the iframe.
 */
export function sendParentReadyMessage(iframe: Iframe): void {
  post(iframe, { type: "PARENT_ACKNOWLEDGED_IFRAME_READY" });
}

/**
 * Push appearance overrides into the embedded iframe.
 *
 * Uses a replace model for `themeVariables`, `fonts`, and `rules`: each
 * message that includes those keys sets the full override set. Omit a
 * key to leave the previous value unchanged. Pass `fonts: []` or
 * `rules: {}` to clear.
 *
 * Card, bank, and wallet listeners send Inter (`fonts` +
 * `--font-family`) on the first handshake when the merchant omitted
 * them. This function posts the payload as given.
 */
export function updateAppearance({
  iframe,
  appearance = {},
}: {
  iframe: Iframe;
  appearance?: Appearance;
}): void {
  post(iframe, { type: "UPDATE_APPEARANCE", appearance });
}

/**
 * Push name and billing-address defaults into the embedded card or bank
 * iframe. Provided keys overwrite matching form fields, including ones
 * the customer already edited. Omitted keys are left as-is.
 * `cardholderName` applies only when that input is shown.
 */
export function updateDefaultValues({
  iframe,
  defaultValues = {},
}: {
  iframe: Iframe;
  defaultValues?: PaymentMethodFormDefaultValues;
}): void {
  post(iframe, { type: "UPDATE_DEFAULT_VALUES", defaultValues });
}

/**
 * Focus a named control inside the embedded card or bank iframe.
 *
 * No-op if the iframe is not ready, the field is not rendered (for
 * example hidden cardholder name, or street fields in `country` billing
 * mode), or Plaid Embedded Institution Search is showing instead of
 * the bank form. Call from a user-gesture handler; some browsers
 * ignore focus that is not tied to a click or keydown.
 */
export function focusField({
  iframe,
  field,
}: {
  iframe: Iframe;
  field: PaymentMethodFormField;
}): void {
  // Same branch as validateForm: the routing/account iframe is hidden
  // behind Plaid, and focusing it steals input from Institution Search.
  if (getBankPlaidSession(iframe)?.requiresVerification) {
    return;
  }

  post(iframe, { type: "FOCUS_FIELD", field });
}

/**
 * Push Apple Pay button visual options and contact flags into the
 * embedded iframe.
 */
export function updateApplePayButton({
  iframe,
  props,
  height,
  phoneRequired,
  shippingAddressRequired,
  setup,
}: {
  iframe: Iframe;
  props: ApplePayButtonElementProps;
  height?: string;
  phoneRequired?: boolean;
  shippingAddressRequired?: boolean;
  /** Save the card instead of charging it. */
  setup?: ApplePaySetupOptions;
}): void {
  post(iframe, {
    type: "UPDATE_APPLE_PAY_BUTTON",
    height,
    props,
    phoneRequired,
    shippingAddressRequired,
    ...(setup ? { setup } : {}),
  });
}

/**
 * Push Google Pay button visual options and contact flags into the
 * embedded iframe.
 */
export function updateGooglePayButton({
  iframe,
  props,
  height,
  phoneRequired,
  shippingAddressRequired,
  setup,
}: {
  iframe: Iframe;
  props: GooglePayButtonElementProps;
  height?: string;
  phoneRequired?: boolean;
  shippingAddressRequired?: boolean;
  /** Save the card instead of charging it. */
  setup?: boolean | GooglePaySetupOptions;
}): void {
  post(iframe, {
    type: "UPDATE_GOOGLE_PAY_BUTTON",
    height,
    props,
    phoneRequired,
    shippingAddressRequired,
    ...(setup ? { setup } : {}),
  });
}

/**
 * Push the express-checkout amount into the embedded wallet iframe.
 * `amount` is a major-currency decimal string (e.g. `"50.00"` for $50.00).
 */
export function updateAmount({
  iframe,
  amount,
}: {
  iframe: Iframe;
  amount: string;
}): void {
  post(iframe, { type: "UPDATE_AMOUNT", amount });
}

/**
 * Push the user-visible merchant name into the embedded Google Pay
 * iframe.
 */
export function updateMerchantName({
  iframe,
  merchantName,
}: {
  iframe: Iframe;
  merchantName: string;
}): void {
  post(iframe, { type: "UPDATE_MERCHANT_NAME", merchantName });
}

const VALIDATE_FORM_TIMEOUT_MS = 5000;

/**
 * Ask the embedded credit-card or bank-account iframe form to validate
 * its inputs.
 *
 * Resolves to `true` if the form is valid, `false` if it is not, or
 * `false` if the iframe does not respond within 5 seconds.
 */
export function validateForm({ iframe }: { iframe: Iframe }): Promise<boolean> {
  const session = getBankPlaidSession(iframe);
  if (session?.requiresVerification) {
    return Promise.resolve(Boolean(session.plaid));
  }

  const requestId = randomRequestId();
  const reply = awaitReply({
    iframe,
    type: "VALIDATE_FORM",
    timeoutMs: VALIDATE_FORM_TIMEOUT_MS,
    matches: (message) => message.requestId === requestId,
  });
  post(iframe, { type: "VALIDATE_FORM", requestId });

  return reply.then((message) => message?.isValid ?? false);
}

const PLAID_LINK_TOKEN_TIMEOUT_MS = 10_000;

/**
 * Ask the bank iframe to mint a Plaid Link token (`POST /plaid_link_tokens`
 * on embed). Resolves with `link_token`, or rejects on error / timeout.
 */
export function requestPlaidLinkToken({
  iframe,
}: {
  iframe: Iframe;
}): Promise<string> {
  if (!iframe?.contentWindow) {
    return Promise.reject(new Error("Bank form is not ready."));
  }

  const requestId = randomRequestId();
  const reply = awaitReply({
    iframe,
    type: "PLAID_LINK_TOKEN",
    timeoutMs: PLAID_LINK_TOKEN_TIMEOUT_MS,
    matches: (message) => message.requestId === requestId,
  });
  post(iframe, { type: "CREATE_PLAID_LINK_TOKEN", requestId });

  return reply.then((message) => {
    if (!message) {
      throw new Error("Timed out waiting for Plaid Link token.");
    }
    if (!message.link_token) {
      throw new Error(message.error ?? "Could not create Plaid Link token.");
    }
    return message.link_token;
  });
}

/**
 * Clear all field values and API errors in the embedded credit-card or
 * bank-account iframe form.
 */
export function resetForm({ iframe }: { iframe: Iframe }): void {
  getBankPlaidSession(iframe)?.clearLinked?.();
  post(iframe, { type: "RESET_FORM" });
}

type ConfirmationResult = Extract<
  Message,
  { type: "CONFIRMATION_RESULT" }
>["result"];

/** What a confirm settled as, before it is named for a payment or a setup. */
type ConfirmOutcome<TIntent> =
  | { status: "succeeded"; intent: TIntent }
  | { status: "timeout" }
  | { status: "token_expired" }
  | {
      status: "failed";
      error?: BankVerificationConfirmError;
      intent?: TIntent;
    };

const CONFIRM_TIMEOUT_RESULT: ConfirmTimeoutResult = {
  status: "failed",
  error: "timeout",
};

const CONFIRM_TOKEN_EXPIRED_RESULT: ConfirmTokenExpiredResult = {
  status: "failed",
  error: "token_expired",
};

/**
 * Read the iframe's confirm result for one kind of intent.
 *
 * No result at all is a timeout. A success without its intent is a
 * failure. Only a timeout, an expired token or a known bank verification
 * `error` is kept; any other `error` string is dropped.
 */
function toConfirmOutcome<TIntent>(
  result: ConfirmationResult | undefined,
  readIntent: (result: ConfirmationResult) => TIntent | undefined,
): ConfirmOutcome<TIntent> {
  if (!result || isConfirmTimeout(result)) {
    return { status: "timeout" };
  }
  if (isConfirmTokenExpired(result)) {
    return { status: "token_expired" };
  }

  const intent = readIntent(result);
  if (result.status === "succeeded") {
    return intent === undefined
      ? { status: "failed" }
      : { status: "succeeded", intent };
  }

  const error =
    "error" in result && isBankVerificationConfirmError(result.error)
      ? result.error
      : undefined;
  return { status: "failed", error, intent };
}

/**
 * Post a confirm to the iframe and wait for its `CONFIRMATION_RESULT`, or
 * for {@link CONFIRM_TIMEOUT_MS}.
 */
function confirmIntent<TIntent>({
  iframe,
  type,
  token,
  id,
  defaultValues,
  readIntent,
}: {
  iframe: HTMLIFrameElement;
  type: "CONFIRM_PAYMENT_INTENT" | "CONFIRM_SETUP_INTENT";
  token: string | undefined;
  id: string | null | undefined;
  defaultValues?: PaymentMethodFormDefaultValues;
  readIntent: (result: ConfirmationResult) => TIntent | undefined;
}): Promise<ConfirmOutcome<TIntent>> {
  const reply = awaitReply({
    iframe,
    type: "CONFIRMATION_RESULT",
    timeoutMs: CONFIRM_TIMEOUT_MS,
  });

  const session = getBankPlaidSession(iframe);
  const plaid = session?.plaid;
  // Plaid mode: do not confirm leftover routing/account numbers.
  if (session?.requiresVerification && !plaid) {
    post(iframe, { type: "RESET_FORM" });
  }
  post(iframe, {
    type,
    token,
    id: id ?? undefined,
    ...(plaid ? { plaid } : {}),
    ...(defaultValues ? { defaultValues } : {}),
  });

  return reply.then((message) => toConfirmOutcome(message?.result, readIntent));
}

/**
 * Confirm a payment intent in the embedded iframe flow.
 *
 * Pass the embed JWT (`token`) returned by your server's
 * `POST /payment_intents` call. The matching `payment_intent_id` is
 * extracted from the JWT payload and forwarded to the iframe.
 *
 * Optional `defaultValues` are applied immediately before building the
 * payment method payload (including hidden name and extra billing
 * fields). They do not replace the last mount/`update` defaults used by
 * {@link resetForm}.
 *
 * Resolves `{ status: "succeeded", paymentIntent }` after processor
 * authorization, `{ status: "failed", paymentIntent? }` on decline, or
 * `{ status: "failed", error: "timeout" }` if the iframe does not post
 * `CONFIRMATION_RESULT` within {@link CONFIRM_TIMEOUT_MS} (15s; embed
 * `/confirm` aborts at 10s). A timeout is not a decline — the charge
 * may still settle; do not retry as a new payment.
 * `{ status: "failed", error: "token_expired" }` means the embed token
 * expired first and nothing was charged: confirm again with a new token.
 * Capture may still finish asynchronously.
 */
export function confirmPayment({
  iframe,
  token,
  defaultValues,
}: {
  iframe: Iframe;
  defaultValues?: PaymentMethodFormDefaultValues;
} & Pick<
  components["schemas"]["EmbedToken"],
  "token"
>): Promise<ConfirmPaymentResult> {
  if (!iframe?.contentWindow) {
    return Promise.resolve({ status: "failed" });
  }

  const { payment_intent_id: id }: components["schemas"]["EmbedTokenJwt"] =
    decodeJwt(token).payload;

  return confirmIntent({
    iframe,
    type: "CONFIRM_PAYMENT_INTENT",
    token,
    id,
    defaultValues,
    readIntent: (result) =>
      "paymentIntent" in result ? result.paymentIntent : undefined,
  }).then((outcome): ConfirmPaymentResult => {
    if (outcome.status === "timeout") {
      return CONFIRM_TIMEOUT_RESULT;
    }
    if (outcome.status === "token_expired") {
      return CONFIRM_TOKEN_EXPIRED_RESULT;
    }
    if (outcome.status === "succeeded") {
      return { status: "succeeded", paymentIntent: outcome.intent };
    }
    return {
      status: "failed",
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.intent ? { paymentIntent: outcome.intent } : {}),
    };
  });
}

/**
 * Confirm a setup intent in the embedded iframe flow.
 *
 * Pass the embed JWT (`token`) returned by your server's
 * `POST /setup_intents` call. Setup tokens are organization-scoped
 * (`organization_id` + `setup_intent_id`; `account_id` is null).
 * `setup_intent_id` is extracted from the JWT and forwarded to the
 * iframe. Payment-intent tokens remain account-scoped.
 *
 * Optional `defaultValues` are applied immediately before building the
 * payment method payload. They do not replace the last mount/`update`
 * defaults used by {@link resetForm}.
 *
 * Resolves `{ status: "succeeded", setupIntent }` after verification,
 * `{ status: "failed", setupIntent? }` on decline, or
 * `{ status: "failed", error: "timeout" }` if the iframe does not post
 * `CONFIRMATION_RESULT` within {@link CONFIRM_TIMEOUT_MS}. Same
 * uncertain-vs-decline rule as {@link confirmPayment}.
 */
export function confirmSetup({
  iframe,
  token,
  defaultValues,
}: {
  iframe: Iframe;
  defaultValues?: PaymentMethodFormDefaultValues;
} & Pick<
  components["schemas"]["EmbedToken"],
  "token"
>): Promise<ConfirmSetupResult> {
  if (!iframe?.contentWindow) {
    return Promise.resolve({ status: "failed" });
  }

  const { setup_intent_id: id }: components["schemas"]["EmbedTokenJwt"] =
    decodeJwt(token).payload;

  return confirmIntent({
    iframe,
    type: "CONFIRM_SETUP_INTENT",
    token,
    id,
    defaultValues,
    readIntent: (result) =>
      "setupIntent" in result ? result.setupIntent : undefined,
  }).then((outcome): ConfirmSetupResult => {
    if (outcome.status === "timeout") {
      return CONFIRM_TIMEOUT_RESULT;
    }
    if (outcome.status === "token_expired") {
      return CONFIRM_TOKEN_EXPIRED_RESULT;
    }
    if (outcome.status === "succeeded") {
      return { status: "succeeded", setupIntent: outcome.intent };
    }
    return {
      status: "failed",
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.intent ? { setupIntent: outcome.intent } : {}),
    };
  });
}

/**
 * Notify the iframe that confirmation finished with a failure (used by
 * wallet `onConfirm` when creating the payment intent rejects).
 */
export function sendConfirmationResult({
  iframe,
  result,
}: {
  iframe: Iframe;
  result: Extract<Message, { type: "CONFIRMATION_RESULT" }>["result"];
}): void {
  post(iframe, { type: "CONFIRMATION_RESULT", result });
}
