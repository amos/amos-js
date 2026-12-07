/// <reference types="googlepay" />

import type { components } from "@amos.com/node";

/**
 * @deprecated The bank form only verifies a bank instantly, so it never
 * reports a micro-deposit status. Will be removed in the next breaking
 * release.
 */
export type BankVerificationStatus =
  | "pending_manual_verification"
  | "pending_automatic_verification"
  | "unsent"
  | "verification_failed"
  | "verification_expired"
  | "manually_verified"
  | "automatically_verified"
  | "database_matched";

/**
 * @deprecated Never reported: the bank form only verifies a bank instantly.
 * Will be removed in the next breaking release.
 */
export type BankVerificationState = {
  id?: string;
  status: BankVerificationStatus;
};

/**
 * PCI-safe snapshot of card/bank form validity, posted when HTML
 * constraint validation changes. Use this to enable or disable a host
 * checkout button.
 */
export type PaymentMethodFormValidityChangeEvent = {
  isValid: boolean;
  /**
   * @deprecated Never set: the bank form only verifies a bank instantly.
   * Will be removed in the next breaking release.
   */
  bankVerification?: BankVerificationState;
};

/**
 * @deprecated The bank form no longer keeps a micro-deposit verification
 * pending, so confirm does not fail with these. Will be removed in the next
 * breaking release.
 */
export const BANK_VERIFICATION_CONFIRM_ERRORS = [
  "bank_verification_pending",
  "bank_verification_failed",
  "bank_verification_expired",
] as const;

/** @deprecated See {@link BANK_VERIFICATION_CONFIRM_ERRORS}. */
export type BankVerificationConfirmError =
  (typeof BANK_VERIFICATION_CONFIRM_ERRORS)[number];

/** @deprecated See {@link BANK_VERIFICATION_CONFIRM_ERRORS}. */
export function isBankVerificationConfirmError(
  error: string | undefined,
): error is BankVerificationConfirmError {
  return (
    error !== undefined &&
    (BANK_VERIFICATION_CONFIRM_ERRORS as ReadonlyArray<string>).includes(error)
  );
}

/**
 * Plaid credentials sent with a confirm. The SDK only sends the Instant Auth
 * public token.
 *
 * @deprecated The `verification_id` member is never sent. Use
 * `PlaidCredentials`; this alias will be removed in the next breaking
 * release.
 */
export type PlaidConfirmCredentials =
  | components["schemas"]["PlaidCredentialsInput"]
  | { verification_id: string };

/**
 * Detected card network from the PAN prefix inside the iframe.
 * `null` when the field is empty or the digits do not match a known brand.
 */
export type CardBrand =
  | "visa"
  | "mastercard"
  | "amex"
  | "discover"
  | "diners"
  | "jcb";

/**
 * PCI-safe card brand update from the credit-card iframe. Does not
 * include the PAN, last4, or BIN.
 */
export type PaymentMethodFormCardBrandChangeEvent = {
  brand: CardBrand | null;
};

/**
 * Billing postal code committed inside the card or bank iframe.
 *
 * `postalCode` is a finished code, or `null` when a finished code
 * becomes incomplete. Incomplete keystrokes are not posted. US and PR
 * are 5 digits, Canada is `A1A 1A1`, and the UK is a full postcode.
 * Not sent for `defaultValues` writes.
 */
export type PaymentMethodFormPostalCodeChangeEvent = {
  postalCode: string | null;
  country: string;
};

/**
 * Confirm never heard back from the iframe (or the iframe aborted
 * hung `/confirm`). Not a processor decline — the charge may still
 * settle. Do not retry as a new payment.
 */
export const CONFIRM_TIMEOUT_ERROR = "timeout" as const;

export type ConfirmTimeoutError = typeof CONFIRM_TIMEOUT_ERROR;

export type ConfirmTimeoutResult = {
  status: "failed";
  error: ConfirmTimeoutError;
};

/**
 * The embed token expired before the confirm reached the API: the customer
 * took longer to pay than the token lasts. Nothing was charged or saved.
 * Get a new embed token from your server and confirm again.
 */
export const CONFIRM_TOKEN_EXPIRED_ERROR = "token_expired" as const;

export type ConfirmTokenExpiredError = typeof CONFIRM_TOKEN_EXPIRED_ERROR;

export type ConfirmTokenExpiredResult = {
  status: "failed";
  error: ConfirmTokenExpiredError;
};

/**
 * Dead-iframe backstop for `confirmPayment` / `confirmSetup`.
 *
 * Embed aborts hung `/confirm` at 10s and posts
 * `{ status: "failed", error: "timeout" }`. This wait must stay strictly
 * above that abort plus `postMessage` — do not set it to 10s.
 */
export const CONFIRM_TIMEOUT_MS = 15_000;

/**
 * Outcome of `confirmPayment`. This is not settlement proof — capture
 * may still finish asynchronously after a succeeded authorization.
 *
 * Recoverable field errors stay in the iframe. The Promise still
 * resolves `{ status: "failed" }`. `paymentIntent` is present when the
 * confirm API returned a body (success or processor decline).
 *
 * `{ status: "failed", error: "timeout" }` means the iframe did not
 * post `CONFIRMATION_RESULT` within {@link CONFIRM_TIMEOUT_MS}, or
 * posted a `/confirm` abort. That is uncertain, not a decline.
 *
 * `{ status: "failed", error: "token_expired" }` means the embed token
 * expired before the confirm. Nothing was charged: get a new token from
 * your server and confirm again. Embeds that predate it post a bare
 * `{ status: "failed" }` instead.
 */
export type ConfirmPaymentResult =
  | {
      status: "succeeded";
      paymentIntent: components["schemas"]["PaymentIntent"];
    }
  | ConfirmTimeoutResult
  | ConfirmTokenExpiredResult
  | {
      status: "failed";
      error: BankVerificationConfirmError;
      paymentIntent?: components["schemas"]["PaymentIntent"];
    }
  | {
      status: "failed";
      paymentIntent?: components["schemas"]["PaymentIntent"];
    };

/**
 * The bitcoin QR code expired before a payment arrived. Create a new
 * payment intent and call `confirmBitcoinPayment` again.
 */
export const BITCOIN_CHECKOUT_EXPIRED_ERROR = "expired" as const;

export type BitcoinCheckoutExpiredError = typeof BITCOIN_CHECKOUT_EXPIRED_ERROR;

/**
 * Outcome of `confirmBitcoinPayment`. Unlike a card confirm, this is
 * reported when the payer has paid or the QR code has expired, which can
 * be minutes after the call.
 *
 * `{ status: "failed", error: "timeout" }` means the iframe did not
 * answer. That is uncertain, not a decline: the payer may still pay.
 * A bare `{ status: "failed" }` means the checkout could not start.
 * `{ status: "failed", error: "token_expired" }` means it could not start
 * because the embed token had expired: confirm again with a new one.
 *
 * This is not settlement proof. Record the payment from the
 * `payment_intent.succeeded` webhook or by retrieving the intent.
 */
export type ConfirmBitcoinPaymentResult =
  | {
      status: "succeeded";
      paymentIntent: components["schemas"]["PaymentIntent"];
    }
  | ConfirmTimeoutResult
  | ConfirmTokenExpiredResult
  | {
      status: "failed";
      error: BitcoinCheckoutExpiredError;
      paymentIntent?: components["schemas"]["PaymentIntent"];
    }
  | {
      status: "failed";
      paymentIntent?: components["schemas"]["PaymentIntent"];
    };

/** The bitcoin QR code is on screen and the iframe is waiting for payment. */
export type BitcoinCheckoutStartedEvent = {
  /** ISO 8601 time the QR code stops being payable. */
  expiresAt: string;
};

/**
 * Outcome of `confirmSetup`. This is not settlement proof — verify
 * setup success on your backend via webhooks.
 *
 * Recoverable field errors stay in the iframe. The Promise still
 * resolves `{ status: "failed" }`. `setupIntent` is present when the
 * confirm API returned a body (success or failure).
 *
 * `{ status: "failed", error: "timeout" }` is the same uncertain
 * confirm as on {@link ConfirmPaymentResult}, and
 * `{ status: "failed", error: "token_expired" }` the same expired token.
 */
export type ConfirmSetupResult =
  | {
      status: "succeeded";
      setupIntent: components["schemas"]["SetupIntent"];
    }
  | ConfirmTimeoutResult
  | ConfirmTokenExpiredResult
  | {
      status: "failed";
      error: BankVerificationConfirmError;
      setupIntent?: components["schemas"]["SetupIntent"];
    }
  | {
      status: "failed";
      setupIntent?: components["schemas"]["SetupIntent"];
    };

/** True when confirm settled as a timeout, not a processor decline. */
export function isConfirmTimeout(
  result:
    | ConfirmPaymentResult
    | ConfirmSetupResult
    | ConfirmBitcoinPaymentResult
    | null
    | undefined,
): result is ConfirmTimeoutResult {
  return (
    result?.status === "failed" &&
    "error" in result &&
    result.error === CONFIRM_TIMEOUT_ERROR
  );
}

/**
 * True when confirm failed because the embed token had expired. Nothing was
 * charged or saved, so it is safe to confirm again with a new token.
 */
export function isConfirmTokenExpired(
  result:
    | ConfirmPaymentResult
    | ConfirmSetupResult
    | ConfirmBitcoinPaymentResult
    | null
    | undefined,
): result is ConfirmTokenExpiredResult {
  return (
    result?.status === "failed" &&
    "error" in result &&
    result.error === CONFIRM_TOKEN_EXPIRED_ERROR
  );
}

/**
 * Street fields on {@link WalletCustomerCreateAttributes} billing and
 * shipping addresses. Names match Amos `BillingAddressInput`
 * (`address_line1`, `state`, `postal_code`).
 */
export type WalletPostalAddress = Pick<
  components["schemas"]["BillingAddressInput"],
  | "address_line1"
  | "address_line2"
  | "city"
  | "state"
  | "postal_code"
  | "country"
>;

/**
 * Customer snapshot posted on wallet `CREATE_PAYMENT_INTENT` /
 * `CREATE_SETUP_INTENT` and passed to Apple Pay / Google Pay `onConfirm` /
 * `onSetup`. Name, email, and billing
 * address are always requested; `phone` and `shippingAddress` are only
 * present when the host opted in (`phoneRequired` /
 * `shippingAddressRequired`).
 *
 * Nested `billingAddress` / `shippingAddress` use Amos billing field
 * names (`address_line1`, `state`, `postal_code`). This is not Amos API
 * `CreateCustomerInput`.
 */
export type WalletCustomerCreateAttributes = {
  email?: string;
  name?: string;
  phone?: string;
  billingAddress?: WalletPostalAddress;
  shippingAddress?: WalletPostalAddress;
};

/**
 * What Apple requires to save a card through Apple Pay instead of charging
 * it. Pass as `setup` to the Apple Pay button.
 */
export type ApplePaySetupOptions = {
  /** What the payer is agreeing to, shown in the Apple Pay sheet. */
  paymentDescription: string;
  /**
   * An `https` page on your site where the payer can update or remove the
   * saved payment method. Apple links to it from the payer's Wallet.
   */
  managementURL: string;
  /**
   * What you will charge the saved card, so the sheet shows it instead of
   * $0.00. Apple lists it as a recurring payment with its interval. An
   * embed that predates this field ignores it and shows $0.00.
   */
  recurring?: WalletRecurringCharge;
};

/**
 * What to show in a Google Pay setup sheet. Pass as `setup` to the Google
 * Pay button, or pass `setup: true` to show $0.00.
 */
export type GooglePaySetupOptions = {
  /**
   * What you will charge the saved card, so the sheet shows it instead of
   * $0.00. Google shows the amount as an estimated total; it has no place
   * for the interval, so say how often you charge on your page. An embed
   * that predates this field ignores it and shows $0.00.
   */
  recurring?: WalletRecurringCharge;
};

/**
 * A charge you will make on a card saved through a wallet setup sheet.
 * The sheet only shows it: nothing is charged when the payer authorizes,
 * and Amos does not schedule anything from it.
 */
export type WalletRecurringCharge = {
  /** Major-currency decimal string, e.g. `"25.00"` for $25.00. */
  amount: string;
  /**
   * How often the charge repeats.
   * @default "month"
   */
  intervalUnit?: "day" | "month" | "year";
  /**
   * How many `intervalUnit`s between charges.
   * @default 1
   */
  intervalCount?: number;
};

/**
 * Optional wallet sheet contact fields. Name, email, and billing
 * address are always required. Omitted flags default to `false`.
 * These are top-level mount / listener options, not `buttonProps`.
 */
export type WalletContactRequirements = {
  /**
   * Collect a phone number in the wallet sheet.
   * @default false
   */
  phoneRequired?: boolean;
  /**
   * Collect a shipping postal address in the wallet sheet.
   * @default false
   */
  shippingAddressRequired?: boolean;
};

/**
 * CSS custom properties that control the appearance of the embedded
 * Amos iframe UI. Only the variables you provide are sent; omitted
 * variables keep their defaults.
 *
 * This list is the single declaration: {@link ThemeVariable} and the
 * allowlists that check a `var(--token)` are derived from it.
 */
export const THEME_VARIABLES = [
  /*
   * Page body and base surface color.
   *
   * Default: oklch(1 0 0) (white)
   */
  "--background",
  /*
   * Default text color applied to the body.
   *
   * Default: oklch(0.145 0 0) (near-black)
   */
  "--foreground",
  /*
   * Default button fill and input text-selection highlight.
   *
   * Default: oklch(0.205 0 0)
   */
  "--primary",
  /*
   * Text on primary-colored surfaces (buttons, selections).
   *
   * Default: oklch(0.985 0 0)
   */
  "--primary-foreground",
  /*
   * Secondary button fill.
   *
   * Default: oklch(0.97 0 0)
   */
  "--secondary",
  /*
   * Text on secondary-colored surfaces.
   *
   * Default: oklch(0.205 0 0)
   */
  "--secondary-foreground",
  /*
   * Muted surface color (e.g. chips, subdued fills).
   *
   * Default: oklch(0.97 0 0)
   */
  "--muted",
  /*
   * Placeholder text, helper labels, and muted icons.
   *
   * Default: oklch(0.556 0 0)
   */
  "--muted-foreground",
  /*
   * Hover/focus highlight for interactive items (buttons, dropdown rows,
   * skeleton pulse).
   *
   * Default: oklch(0.97 0 0)
   */
  "--accent",
  /*
   * Text color on accent-highlighted items.
   *
   * Default: oklch(0.205 0 0)
   */
  "--accent-foreground",
  /*
   * Error/invalid state borders, icons, and field error text.
   *
   * Default: oklch(0.577 0.245 27.325)
   */
  "--destructive",
  /*
   * Text on destructive-colored surfaces (e.g. destructive buttons).
   *
   * Default: oklch(0.45 0.24 27.325)
   */
  "--destructive-foreground",
  /*
   * General border color applied to all elements via the base layer.
   *
   * Default: oklch(0.922 0 0)
   */
  "--border",
  /*
   * Dropdown / popover panel background.
   *
   * Default: oklch(1 0 0)
   */
  "--popover",
  /*
   * Dropdown / popover panel text color.
   *
   * Default: oklch(0.145 0 0)
   */
  "--popover-foreground",
  /*
   * Input field border color.
   *
   * Default: oklch(0.922 0 0)
   */
  "--input",
  /*
   * Input field background fill. Falls back to `--background` when unset.
   *
   * Default: var(--background)
   */
  "--input-background",
  /*
   * Height of text inputs and form controls (e.g. `2.25rem`, `48px`).
   *
   * Default: 2.25rem
   */
  "--input-height",
  /*
   * Font size of text inputs and dropdown fields (e.g. `0.875rem`, `16px`).
   *
   * Default: 0.875rem
   */
  "--input-font-size",
  /*
   * Font weight of typed input values and dropdown fields (e.g. `400`, `normal`).
   *
   * Default: 400
   */
  "--input-font-weight",
  /*
   * Horizontal padding inside inputs and aligned floating labels (e.g. `0.75rem`, `12px`).
   *
   * Default: 0.75rem
   */
  "--input-padding",
  /*
   * Input field border width (e.g. `1px`).
   *
   * Default: 1px
   */
  "--input-border-width",
  /*
   * Input field box shadow (e.g. `none`, `0 1px 2px 0 rgb(0 0 0 / 0.05)`).
   *
   * Default: 0 1px 2px 0 rgb(0 0 0 / 0.05)
   */
  "--input-shadow",
  /*
   * Height of text inputs when labels are floating (e.g. `3.25rem`, `52px`).
   *
   * Default: 3.25rem
   */
  "--floating-input-height",
  /*
   * Font size of floating labels when the field is focused or filled
   * (e.g. `0.75rem`, `12px`). Does not affect the typed input value.
   *
   * Default: 0.75rem
   */
  "--floating-label-font-size",
  /*
   * Font size of floating labels in the empty / unfocused position
   * (e.g. `0.9375rem`, `15px`). Falls back to `--input-font-size` when unset.
   *
   * Default: var(--input-font-size)
   */
  "--floating-label-empty-font-size",
  /*
   * Font weight of floating labels (e.g. `400`, `500`, `normal`, `bold`).
   *
   * Default: 500
   */
  "--floating-label-font-weight",
  /*
   * Color of floating labels in the empty / unfocused position.
   *
   * Default: var(--muted-foreground)
   */
  "--floating-label-color",
  /*
   * Color of floating labels when focused or filled. Falls back to
   * `--floating-label-color` when unset, so overriding only
   * `--floating-label-color` still recolors both states.
   *
   * Default: var(--floating-label-color)
   */
  "--floating-label-floated-color",
  /*
   * Top offset of the shrunk floating label inside the control (e.g. `0.625rem`).
   *
   * Default: 0.625rem
   */
  "--floating-label-offset",
  /*
   * Top padding of the typed value when the floating label is floated
   * (e.g. `1.5rem`).
   *
   * Default: calc(var(--floating-label-offset) + var(--floating-label-font-size) + 0.125rem)
   */
  "--floating-value-padding-top",
  /*
   * Bottom padding of the typed value when the floating label is floated
   * (e.g. `0.625rem`).
   *
   * Default: var(--floating-label-offset)
   */
  "--floating-value-padding-bottom",
  /*
   * Font size of above-style field labels and radio option labels.
   *
   * Default: 0.875rem
   */
  "--label-font-size",
  /*
   * Font weight of above-style field labels and radio option labels.
   *
   * Default: 500
   */
  "--label-font-weight",
  /*
   * Vertical gap between stacked form fields (e.g. `1rem`, `16px`).
   *
   * Default: 1rem
   */
  "--field-gap",
  /*
   * Horizontal gap between side-by-side controls (e.g. expiry + CVC).
   *
   * Default: 0.5rem
   */
  "--control-gap",
  /*
   * Font size of field-level error messages.
   *
   * Default: 0.875rem
   */
  "--error-font-size",
  /*
   * Size of radio buttons on the bank account form (e.g. `1rem`, `16px`).
   *
   * Default: 1rem
   */
  "--radio-size",
  /*
   * Focus ring and outline color for inputs and buttons.
   *
   * Default: oklch(0.708 0 0)
   */
  "--ring",
  /*
   * Focus ring width for inputs (e.g. `3px`).
   *
   * Default: 3px
   */
  "--ring-width",
  /*
   * Base border-radius; derived into --radius-sm/md/lg/xl.
   *
   * Default: 0.625rem
   */
  "--radius",
  /*
   * Font stack for the iframe UI. Pair with `appearance.fonts` so the
   * named family is actually loaded. When omitted, the SDK sends Inter
   * (`Inter, ui-sans-serif, system-ui, sans-serif`) on first paint and
   * on any `themeVariables` replace that does not set this key, unless
   * this payload has `fonts: []` (system stack instead).
   *
   * Default: Inter, ui-sans-serif, system-ui, sans-serif
   */
  "--font-family",
] as const;

/** One of {@link THEME_VARIABLES}. */
export type ThemeVariable = (typeof THEME_VARIABLES)[number];

/**
 * A stylesheet that declares `@font-face` rules (Google Fonts CSS, a
 * self-hosted CSS file, etc.). `cssSrc` must be an `https:` URL.
 */
export type CssFontSource = {
  cssSrc: string;
};

/**
 * A single custom `@font-face` rule. `src` is a CSS `src` list of
 * `url("https://…")` / `url(https://…)` plus optional `format(…)`.
 */
export type CustomFontSource = {
  family: string;
  src: string;
  /**
   * @default "swap"
   */
  display?: string;
  style?: string;
  unicodeRange?: string;
  weight?: string;
};

/**
 * A webfont to load inside the payment iframe. Either a CSS stylesheet
 * URL or a custom `@font-face` descriptor.
 */
export type FontSource = CssFontSource | CustomFontSource;

/**
 * Stripe-style class names for {@link Appearance.rules}. Mapped onto
 * iframe `data-slot` targets internally; the DOM is not the public API.
 */
export type AppearanceRuleSelector =
  | ".Input"
  | ".Input:hover"
  | ".Input:focus"
  | ".Input:disabled"
  | ".Input--invalid"
  | ".Input::placeholder"
  | ".Label"
  | ".Label--floating"
  | ".Error"
  | ".Dropdown"
  | ".DropdownItem"
  | ".DropdownItem--highlight"
  | ".RadioIcon"
  | ".RadioIcon--checked"
  | ".RadioIconInner";

/**
 * CamelCase CSS properties allowed on {@link Appearance.rules}.
 */
export type AppearanceRuleProperty =
  | "fontFamily"
  | "fontSize"
  | "fontWeight"
  | "fontStyle"
  | "lineHeight"
  | "letterSpacing"
  | "textTransform"
  | "color"
  | "backgroundColor"
  | "border"
  | "borderColor"
  | "borderWidth"
  | "borderStyle"
  | "borderRadius"
  | "boxShadow"
  | "outline"
  | "padding"
  | "margin"
  | "opacity";

export type AppearanceRuleDeclarations = Partial<
  Record<AppearanceRuleProperty, string>
>;

/**
 * Placement of field labels in payment method forms.
 *
 * - `above` — label text is rendered above the control (default).
 * - `floating` — label sits inside the control and shrinks when focused or filled.
 * - `placeholder` — no visible label; use placeholder text and `aria-label` only.
 */
export type AppearanceLabels = "above" | "floating" | "placeholder";

/**
 * Appearance overrides for the embedded Amos iframe UI.
 */
export type Appearance = {
  /**
   * CSS custom properties to override. Each update that includes
   * `themeVariables` **replaces** the full override set: only the
   * variables you list are overridden; unlisted variables revert to
   * iframe defaults. Omit `themeVariables` to keep the previous set.
   * A payload that omits `--font-family` still gets Inter filled in
   * (system stack if that payload also has `fonts: []`).
   */
  themeVariables?: Partial<Record<ThemeVariable, string>>;
  /**
   * Field label placement for card and bank account forms.
   *
   * @default "above"
   */
  labels?: AppearanceLabels;
  /**
   * Webfonts to load in the iframe. Omitted on first paint, the SDK
   * sends Google Fonts Inter. Omitted on `update({ appearance })` keeps
   * the previous set; a provided array replaces it. `[]` clears the
   * webfont; omitted `--font-family` on that payload uses a system
   * stack instead of Inter.
   */
  fonts?: Array<FontSource>;
  /**
   * Per-part CSS, keyed by Stripe-style class names (`.Input`, `.Label`,
   * `.Error`, …). Overrides `themeVariables` for the properties it sets.
   * Values may use `var(--token)` for allowlisted theme variables.
   * Omitted on `update({ appearance })` keeps the previous set; a
   * provided object replaces it (`{}` clears).
   */
  rules?: Partial<Record<AppearanceRuleSelector, AppearanceRuleDeclarations>>;
};

/**
 * The status colors only the application form uses, on top of
 * {@link THEME_VARIABLES}.
 */
export const ONBOARDING_THEME_VARIABLES = [
  /*
   * Done / verified / approved: status badges and success notices.
   *
   * Default: oklch(0.55 0.14 155)
   */
  "--success",
  /*
   * Needs attention: status badges and warning notices.
   *
   * Default: oklch(0.7 0.15 70)
   */
  "--warning",
] as const;

/**
 * Theme variables for {@link OnboardingAppearance}: every
 * {@link ThemeVariable}, plus the status colors only the application form
 * uses.
 */
export type OnboardingThemeVariable =
  | ThemeVariable
  | (typeof ONBOARDING_THEME_VARIABLES)[number];

/**
 * Class names for {@link OnboardingAppearance.rules}: every
 * {@link AppearanceRuleSelector}, plus the parts only the application form
 * has. Mapped onto iframe `data-slot` targets internally; the DOM is not
 * the public API.
 */
export type OnboardingAppearanceRuleSelector =
  | AppearanceRuleSelector
  /* Screen titles. */
  | ".Heading"
  /* Titles of the groups of fields inside a screen. */
  | ".SectionTitle"
  /* Help text under a field. */
  | ".Hint"
  /* Every button except text links: primary, secondary and ghost. */
  | ".Button"
  | ".Button:hover"
  | ".Button:focus"
  | ".Button:disabled"
  /* The main action of a screen (Save, Continue, Submit). */
  | ".Button--primary"
  | ".Button--primary:hover"
  /* Outlined buttons. */
  | ".Button--secondary"
  | ".Button--secondary:hover"
  /* Borderless buttons (Back, Cancel, Remove). */
  | ".Button--ghost"
  | ".Button--ghost:hover"
  /* Buttons drawn as text links. */
  | ".Link"
  | ".Link:hover"
  /* Bordered containers: the task list, cards, summaries, the upload area. */
  | ".Block"
  /* One option of a pick-one group of cards. */
  | ".PickerItem"
  | ".PickerItem:hover"
  | ".PickerItem--selected"
  /* The box of a checkbox. */
  | ".Checkbox"
  | ".Checkbox--checked"
  /* The text next to a checkbox. */
  | ".CheckboxLabel"
  /* Every notice, whatever its tone. */
  | ".Notice"
  | ".Notice--error"
  | ".Notice--warning"
  | ".Notice--success"
  /* Status pills (Completed, Verified, Submitted, ...). */
  | ".Badge";

/**
 * Appearance overrides for the application form
 * ({@link mountAmosOnboarding}). The same shape as {@link Appearance}, so
 * one object can style the payment forms and the application form, with
 * more `themeVariables` and `rules` for the parts only the application
 * form has. There is no `labels`: its labels are always above the field.
 */
export type OnboardingAppearance = {
  /**
   * CSS custom properties to override. Each update that includes
   * `themeVariables` **replaces** the full override set, as in
   * {@link Appearance.themeVariables}.
   */
  themeVariables?: Partial<Record<OnboardingThemeVariable, string>>;
  /** Webfonts to load in the iframe. See {@link Appearance.fonts}. */
  fonts?: Array<FontSource>;
  /**
   * Per-part CSS, keyed by class name (`.Input`, `.Button--primary`,
   * `.Notice`, …). Overrides `themeVariables` for the properties it sets.
   * Values may use `var(--token)` for allowlisted theme variables.
   * Omitted on `update({ appearance })` keeps the previous set; a
   * provided object replaces it (`{}` clears).
   */
  rules?: Partial<
    Record<OnboardingAppearanceRuleSelector, AppearanceRuleDeclarations>
  >;
};

/**
 * Apple's `<apple-pay-button>` attributes. `@types/applepayjs` only
 * covers `ApplePaySession`, so this bag is the custom element's HTML
 * attributes plus inner `style`. Posted as-is on `buttonProps`.
 *
 * Omitted fields keep the painted button's defaults. Height belongs on
 * the mount `height` option.
 *
 * @see https://developer.apple.com/documentation/apple_pay_on_the_web/apple-pay-button
 */
export type ApplePayButtonElementProps = {
  /**
   * Apple Pay button color.
   *
   * @default "black"
   */
  buttonstyle?: string;
  /**
   * Apple Pay button label / verb.
   *
   * @default "plain"
   */
  type?: string;
  /**
   * BCP 47 locale for the button label (e.g. `"en-US"`).
   *
   * @default "en-US"
   */
  locale?: string;
  /**
   * Inline style for the `<apple-pay-button>`. Omitted keys keep fill
   * (`width: 100%` and `--apple-pay-button-width`).
   */
  style?: Record<string, string | number | undefined>;
};

/**
 * Google Pay button visuals: {@link google.payments.api.ButtonOptions}
 * without the fields that cannot go through `postMessage`, plus inner
 * `style`. Posted as-is on `buttonProps`.
 *
 * Omitted fields keep the painted button's defaults (`buttonType:
 * "plain"`, `buttonSizeMode: "fill"`). Height belongs on the mount
 * `height` option.
 *
 * @see https://developers.google.com/pay/api/web/guides/resources/customize
 */
export type GooglePayButtonElementProps = Omit<
  google.payments.api.ButtonOptions,
  "onClick" | "buttonRootNode" | "allowedPaymentMethods"
> & {
  /**
   * Inline style for the Google Pay button wrapper. Omitted keys keep
   * fill (`width: 100%`).
   */
  style?: Record<string, string | number | undefined>;
};

/**
 * Non-PCI values the host can seed into the card or bank iframe.
 *
 * `accountHolderName` prefills the bank account-holder input.
 * `cardholderName` prefills the cardholder input and is sent on confirm
 * only when that field is shown (`additionalFields.cardholderName`).
 *
 * Billing fields that are not shown still go on the confirm payload when
 * present, including `billingAddress.name`, `email`, and `phone`.
 *
 * Never send PAN, CVC, account number, or routing number here.
 */
export type PaymentMethodFormDefaultValues = {
  /** Bank account-holder prefill. */
  accountHolderName?: string;
  /**
   * Cardholder-name prefill. Applied and confirmed only when the
   * cardholder input is shown.
   */
  cardholderName?: string;
  billingAddress?: {
    name?: string;
    email?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
};

/**
 * Named controls inside the card or bank iframe. Card-only ids are a
 * no-op on the bank form and vice versa. Hidden / unmounted controls
 * are also a no-op.
 */
export type PaymentMethodFormField =
  | "cardNumber"
  | "expiration"
  | "cvc"
  | "cardholderName"
  | "accountHolderName"
  | "accountNumber"
  | "confirmAccountNumber"
  | "routingNumber"
  | "accountType"
  | "accountHolderType"
  | "addressLine1"
  | "addressLine2"
  | "city"
  | "state"
  | "postalCode"
  | "country";

/**
 * Echoed on embed → parent messages as `window.name` so the host can
 * match the sender when `event.source === iframe.contentWindow` disagrees
 * (Firefox / some WebKit WindowProxy identity). Host → embed messages
 * omit this.
 */
export type EmbedIframeName = {
  iframeName?: string;
};

/**
 * Which Plaid session a token can open.
 *
 * `new` mounts Embedded Institution Search. `update` re-enters an existing
 * connection (micro-deposit code entry) and Plaid only allows that in a regular
 * Link session, so the iframe has to say which one it means — the parent cannot
 * infer it from the token.
 */
export type ExternalBankAccountLinkMode = "new" | "update";

/** Intent state, as reported by the API. */
export type ExternalBankAccountState =
  | "requires_bank_account"
  | "requires_verification"
  | "succeeded"
  | "failed"
  | "cancelled";

/** Plaid verification status. `null` means nothing to verify yet. */
export type ExternalBankAccountVerificationStatus =
  | "pending_manual_verification"
  | "pending_automatic_verification"
  | "automatically_verified"
  | "manually_verified"
  | "verification_failed"
  | "verification_expired";

/**
 * What the external bank account iframe is showing, derived from the intent on
 * every read. `connect` and `code` are followed by an
 * `EXTERNAL_BANK_ACCOUNT_LINK_TOKEN` message for the parent to open Link.
 */
export type ExternalBankAccountScreen =
  /** `requires_bank_account`: open a new Link session, then confirm. */
  | "connect"
  /** `pending_manual_verification`: open update-mode Link, then confirm. */
  | "code"
  /** `pending_automatic_verification`: nothing to do yet; re-check later. */
  | "verifying"
  /** Verified: confirm to finish, no Link. */
  | "finish"
  /** Confirm started micro-deposits: come back in 1-3 business days. */
  | "deposits_sent"
  /** `succeeded`. */
  | "done"
  /** Verification failed or expired. Create a new intent. */
  | "failed"
  /** `cancelled`. */
  | "closed"
  /** The intent could not be read or Plaid was unreachable. Re-check later. */
  | "unavailable";

export type ExternalBankAccountFailureReason =
  /** `/confirm` did not answer in time. Re-send with the same idempotency key. */
  | "timeout"
  /** The account holder name or type is missing from the iframe form. */
  | "holder_required"
  /** The embed token is missing, invalid or expired. Mint a fresh one. */
  | "unauthorized"
  /** The embed token belongs to another intent. A bug: do not retry. */
  | "forbidden"
  /** The API refused the confirm. The posted screen says what is next. */
  | "rejected"
  | "unknown";

/**
 * Outcome of a confirm, posted to the host.
 *
 * `requires_verification` is not a failure: micro-deposits are pending and the
 * intent waits. A timeout uses `error: "timeout"` as setup intents do; unlike a
 * payment, re-sending the same idempotency key is safe and replays the first
 * response.
 */
export type ExternalBankAccountConfirmResult =
  | { status: "succeeded"; externalAccountId?: string; mask?: string }
  | {
      status: "requires_verification";
      verificationStatus?: ExternalBankAccountVerificationStatus;
    }
  | {
      status: "failed";
      reason: ExternalBankAccountFailureReason;
      /** True when another confirm on this intent can still succeed. */
      retryable: boolean;
      /** Presentable text, or `"timeout"`. */
      error?: string;
    };

/** A legal entity application's state, as the API reports it. */
export type OnboardingApplicationState =
  components["schemas"]["LegalEntityApplicationStateType"];

/**
 * What the onboarding form's start screen sends before an application
 * exists: the legal name, plus the entity type the applicant's choices
 * settle and the ownership type that follows from it (when either is
 * settled). An application can be created this
 * incomplete; the rest, the EIN included, goes from the iframe to Amos.
 * Passed to `createApplication` when the form starts without an
 * `applicationId`.
 */
export type OnboardingCreateApplicationInput =
  components["schemas"]["CreateLegalEntityApplicationInput"];

/**
 * The kind of organization, as read off the category the applicant picks on
 * the start screen. The start screen itself asks nonprofit, for-profit
 * business or government agency; an agency has no type here.
 */
export type OnboardingOrganizationType =
  | "political"
  | "nonprofit"
  | "church_ministry"
  | "education"
  | "vendor";

/**
 * What the applicant said about the organization on the start screen, next
 * to the application fields. Passed to `createApplication` as its second
 * argument, for platforms that keep their own record of the account.
 */
export type OnboardingOrganization = {
  /** The public name. On the start screen, the legal name. */
  doingBusinessAs: string;
  organizationType: OnboardingOrganizationType;
  /**
   * The category, which becomes the merchant application's
   * `business_category`. A for-profit business has none to choose and gets
   * `vendor`.
   */
  businessCategory: components["schemas"]["MerchantBusinessCategoryType"];
};

/**
 * The screen the onboarding form shows. Report-only (e.g. for analytics):
 * the applicant can move back and forth, so screens repeat.
 *
 * `overview` is the task list: every section with its status, shown while
 * the applicant can still change the application. `principals` covers both
 * the applicant's own details and the other owners and officers. `status` is
 * what an application shows once it is submitted or decided.
 */
export type OnboardingStep =
  | "loading"
  | "start"
  | "overview"
  | "business"
  | "profile"
  | "principals"
  | "payouts"
  | "documents"
  | "survey"
  | "review"
  | "status"
  | "unavailable";

/** One requirement that still blocks submission or approval. */
export type OnboardingRequirement = {
  /** `legal_entity_application_principal`, `merchant_application` or `irs_cp_575`. */
  requirementType: string;
  /** What the underwriter wrote, when they added it by hand. */
  message: string | null;
};

/**
 * What the onboarding form shows, posted after every read and save. Holds
 * no field values: the same facts a webhook gives your server.
 */
export type OnboardingStateEvent = {
  /** `null` until the applicant starts the application. */
  applicationId: string | null;
  applicationState: OnboardingApplicationState | null;
  step: OnboardingStep;
  openRequirements: Array<OnboardingRequirement>;
};

/**
 * What Plaid Link answered for the onboarding form. A bank link carries the
 * `publicToken` and the account picked; an identity verification carries only
 * `linkSessionId`, and its `publicToken` is empty.
 */
export type OnboardingPlaidResult =
  | { status: "opened" }
  | {
      status: "success";
      publicToken: string;
      linkSessionId?: string;
      accountId?: string;
      institutionName?: string;
      mask?: string;
    }
  /** The person closed Link without finishing. */
  | { status: "exit" }
  /** Link could not be opened. Presentable text. */
  | { status: "error"; error: string };

export type OnboardingSubmittedEvent = {
  applicationId: string;
  applicationState: OnboardingApplicationState;
};

/**
 * What `createApplication` resolves with. Return the API's 422 `errors`
 * as they came, so the form can mark the fields they name.
 */
export type OnboardingCreateApplicationResult =
  | { applicationId: string }
  | { errors: Record<string, Array<string>> };

/**
 * Typed `postMessage` payloads exchanged between the host page and the
 * embedded Amos iframe.
 */
export type Message = EmbedIframeName &
  (
    | {
        /** Embed → parent: iframe finished loading and is ready for messages. */
        type: "IFRAME_READY";
      }
    | {
        /** Parent → embed: host acknowledged `IFRAME_READY`. */
        type: "PARENT_ACKNOWLEDGED_IFRAME_READY";
      }
    | {
        /** Embed → parent: iframe content height changed (resize container). */
        type: "UPDATE_HEIGHT";
        height: string;
      }
    | {
        /**
         * Parent → embed: express-checkout amount changed. Major-currency
         * decimal string (e.g. `"50.00"` for $50.00).
         */
        type: "UPDATE_AMOUNT";
        amount: string;
      }
    | {
        /** Parent → embed: express-checkout merchant display name changed. */
        type: "UPDATE_MERCHANT_NAME";
        merchantName: string;
      }
    | {
        /** Parent → embed: push appearance overrides into the iframe. */
        type: "UPDATE_APPEARANCE";
        appearance: Appearance;
      }
    | {
        /** Parent → embed: Apple Pay button visuals and contact flags. */
        type: "UPDATE_APPLE_PAY_BUTTON";
        height?: string;
        props: ApplePayButtonElementProps;
        phoneRequired?: boolean;
        shippingAddressRequired?: boolean;
        /**
         * Save the card instead of charging it. Omit for a payment sheet.
         * An embed that predates wallet setup ignores this.
         */
        setup?: ApplePaySetupOptions;
      }
    | {
        /** Parent → embed: Google Pay button visuals and contact flags. */
        type: "UPDATE_GOOGLE_PAY_BUTTON";
        height?: string;
        props: GooglePayButtonElementProps;
        phoneRequired?: boolean;
        shippingAddressRequired?: boolean;
        /**
         * Save the card instead of charging it. Omit for a payment sheet.
         * An embed that predates wallet setup ignores this. An embed that
         * predates `recurring` treats any object as `true`.
         */
        setup?: boolean | GooglePaySetupOptions;
      }
    | {
        /**
         * Parent → embed: validate form inputs (`requestId` only).
         * Embed → parent: validation response (`isValid` set).
         */
        type: "VALIDATE_FORM";
        requestId: string;
        isValid?: boolean;
      }
    | {
        /** Embed → parent: express checkout requests a payment intent from the host. */
        type: "CREATE_PAYMENT_INTENT";
        paymentIntentCreateAttributes: components["schemas"]["CreatePaymentIntentInput"];
        customerCreateAttributes: WalletCustomerCreateAttributes;
      }
    | {
        /**
         * Embed → parent: the payer authorized a wallet sheet that saves
         * the card (`setup` on the button), and the host should create a
         * setup intent. Answer with `CONFIRM_SETUP_INTENT`.
         */
        type: "CREATE_SETUP_INTENT";
        customerCreateAttributes: WalletCustomerCreateAttributes;
      }
    | ({
        /** Parent → embed: confirm a payment intent with an embed token. */
        type: "CONFIRM_PAYMENT_INTENT";
      } & Pick<components["schemas"]["PaymentIntent"], "id"> &
        Pick<components["schemas"]["EmbedToken"], "token"> & {
          /** Present when ACH verification completed via Plaid Link in the parent. */
          plaid?: PlaidConfirmCredentials;
          /**
           * Applied immediately before building `payment_method`. Does not
           * replace the last mount/`update` defaultValues used by RESET_FORM.
           */
          defaultValues?: PaymentMethodFormDefaultValues;
        })
    | ({
        /** Parent → embed: confirm a setup intent with an embed token. */
        type: "CONFIRM_SETUP_INTENT";
      } & Pick<components["schemas"]["SetupIntent"], "id"> &
        Pick<components["schemas"]["EmbedToken"], "token"> & {
          /** Present when ACH verification completed via Plaid Link in the parent. */
          plaid?: PlaidConfirmCredentials;
          /**
           * Applied immediately before building `payment_method`. Does not
           * replace the last mount/`update` defaultValues used by RESET_FORM.
           */
          defaultValues?: PaymentMethodFormDefaultValues;
        })
    | {
        /** Parent → embed: seed or overwrite name and billing address fields. */
        type: "UPDATE_DEFAULT_VALUES";
        defaultValues: PaymentMethodFormDefaultValues;
      }
    | {
        /** Parent → embed: focus a named form control. No-op if unmounted. */
        type: "FOCUS_FIELD";
        field: PaymentMethodFormField;
      }
    | {
        /**
         * Embed → parent: the interactive confirmation flow finished.
         * Parent → embed: express-checkout initiation failed on the host.
         * Not settlement proof — verify payment/setup success on your
         * backend via webhooks (or by retrieving the intent).
         */
        type: "CONFIRMATION_RESULT";
        result:
          | ConfirmPaymentResult
          | ConfirmSetupResult
          | ConfirmBitcoinPaymentResult;
      }
    | ({
        /**
         * Embed → parent: the bitcoin QR code is showing and the iframe is
         * waiting for the payer. `CONFIRMATION_RESULT` follows when the
         * payment arrives or the QR code expires.
         */
        type: "BITCOIN_CHECKOUT_STARTED";
      } & BitcoinCheckoutStartedEvent)
    | {
        /** Embed → parent: appearance overrides were applied in the iframe. */
        type: "UPDATED_APPEARANCE";
      }
    | {
        /** Embed → parent: Apple Pay Code window / waiting UI should show. */
        type: "APPLE_PAY_WINDOW_OPEN";
      }
    | {
        /**
         * Embed → parent: waiting UI should dismiss (cancel before authorize,
         * abort, or session error — not authorize). After authorize the
         * overlay stays until `onConfirm` settles.
         */
        type: "APPLE_PAY_WINDOW_CLOSE";
      }
    | {
        /**
         * Parent → embed: user cancelled from the host-page waiting overlay.
         * Only offered before authorize; the overlay hides Cancel once
         * `CREATE_PAYMENT_INTENT` arrives.
         */
        type: "APPLE_PAY_CANCEL";
      }
    | {
        /** Parent → embed: clear all form field values and API errors. */
        type: "RESET_FORM";
      }
    | {
        /**
         * Embed → parent: card/bank form validity changed.
         * `isValid` is true when all required fields are present and
         * valid. Does not include PCI data.
         */
        type: "FORM_VALIDITY_CHANGE";
        isValid: boolean;
      }
    | {
        /**
         * Embed → parent: the customer pressed Enter in the iframe form.
         * PCI-safe — no field values. The SDK submits the enclosing host
         * `<form>` (same as Stripe Elements). No-op without a host form,
         * or while Plaid Embedded Institution Search is showing.
         */
        type: "FORM_SUBMIT_REQUEST";
      }
    | {
        /**
         * Embed → parent: the customer pressed Escape in the iframe.
         * PCI-safe — no field values. Use `onEscapeKeyPressed` to close a
         * host modal. Not posted while an iframe dropdown or address
         * suggestion list is open (that Escape dismisses the overlay
         * first). No-op while Plaid Embedded Institution Search is
         * showing.
         */
        type: "ESCAPE_KEY_PRESSED";
      }
    | {
        /**
         * Embed → parent: detected card brand changed. `brand` is the
         * matched network, or `null` when the field is empty or the
         * digits do not match a known brand. Does not include PCI data.
         */
        type: "CARD_BRAND_CHANGE";
        brand: CardBrand | null;
      }
    | {
        /**
         * Embed → parent: the customer committed a billing postal code,
         * or cleared one that was previously committed. `postalCode` is
         * null when a finished code becomes incomplete. Incomplete
         * keystrokes are not posted. Not sent for `defaultValues`.
         * Includes the postal code and country, and no PCI data.
         */
        type: "POSTAL_CODE_CHANGE";
        postalCode: string | null;
        country: string;
      }
    | {
        /** Parent → embed: mint a Plaid Link token for Embedded Link. */
        type: "CREATE_PLAID_LINK_TOKEN";
        requestId: string;
        /**
         * @deprecated Sent only by SDK 0.13.x and 0.14.0 to resume a
         * micro-deposit verification. Current SDKs never set it.
         */
        plaidBankVerificationId?: string;
      }
    | {
        /**
         * Parent → embed: exchange a pending Link public token and store it.
         *
         * @deprecated Sent only by SDK 0.13.x and 0.14.0. The bank form now
         * verifies instantly, so current SDKs never send it.
         */
        type: "REGISTER_PLAID_BANK_VERIFICATION";
        requestId: string;
        publicToken: string;
        accountId: string;
        verificationStatus: string;
        institutionName?: string;
        mask?: string;
      }
    | {
        /**
         * Embed → parent: stored verification id, or `error`.
         *
         * @deprecated Current SDKs never wait for it.
         */
        type: "PLAID_BANK_VERIFICATION";
        requestId: string;
        id?: string;
        status?: string;
        institutionName?: string;
        mask?: string;
        error?: string;
      }
    | {
        /**
         * Parent → embed: refresh a stored verification from Plaid.
         *
         * @deprecated Sent only by SDK 0.13.x and 0.14.0.
         */
        type: "REFRESH_PLAID_BANK_VERIFICATION";
        requestId: string;
        plaidBankVerificationId: string;
      }
    | {
        /** Embed → parent: minted Plaid Link token, or `error`. */
        type: "PLAID_LINK_TOKEN";
        requestId: string;
        link_token?: string;
        error?: string;
      }
    | {
        /**
         * Parent → embed: read this intent and show it. Send again to re-check
         * an intent that is waiting on its bank.
         */
        type: "EXTERNAL_BANK_ACCOUNT_INTENT";
        intentId: string;
      }
    | {
        /**
         * Parent → embed: confirm, from the user's submit. `token` is an embed
         * token minted just now. `idempotencyKey` is one uuid per submit, reused
         * only to retry a timeout. `plaid` is the new session's `onSuccess`
         * values, omitted after update-mode Link and on resumes. The account
         * holder comes from the iframe form.
         */
        type: "CONFIRM_EXTERNAL_BANK_ACCOUNT_INTENT";
        intentId: string;
        token: string;
        idempotencyKey: string;
        plaid?: { public_token: string; account_id: string };
        metadata?: Record<string, string>;
      }
    | {
        /**
         * Parent → embed: the embed token an
         * `EXTERNAL_BANK_ACCOUNT_TOKEN_REQUEST` asked for, or `error`.
         */
        type: "EXTERNAL_BANK_ACCOUNT_TOKEN";
        intentId: string;
        requestId: string;
        token?: string;
        error?: string;
      }
    | {
        /** Embed → parent: the screen, posted after every read. */
        type: "EXTERNAL_BANK_ACCOUNT_STATE";
        intentId: string;
        screen: ExternalBankAccountScreen;
        institutionName: string | null;
        mask: string | null;
        error?: string;
      }
    | {
        /** Embed → parent: open Plaid Link with this token in this mode. */
        type: "EXTERNAL_BANK_ACCOUNT_LINK_TOKEN";
        intentId: string;
        linkToken: string;
        mode: ExternalBankAccountLinkMode;
      }
    | {
        /**
         * Embed → parent: ask for an embed token for one call on this intent.
         * Embed tokens expire within seconds, so the form asks before each.
         */
        type: "EXTERNAL_BANK_ACCOUNT_TOKEN_REQUEST";
        intentId: string;
        requestId: string;
      }
    | {
        /** Embed → parent: how the confirm ended. */
        type: "EXTERNAL_BANK_ACCOUNT_INTENT_RESULT";
        intentId: string;
        result: ExternalBankAccountConfirmResult;
      }
    | {
        /**
         * Parent → embed: show this legal entity application, or start a new
         * one when `applicationId` is `null`. Send again to re-read it.
         */
        type: "ONBOARDING_APPLICATION";
        applicationId: string | null;
      }
    | {
        /**
         * Embed → parent: ask for an embed token for one call on this
         * application. Embed tokens expire within seconds, so the form asks
         * before each call.
         */
        type: "ONBOARDING_TOKEN_REQUEST";
        applicationId: string;
        requestId: string;
      }
    | {
        /** Parent → embed: the token an `ONBOARDING_TOKEN_REQUEST` asked for, or `error`. */
        type: "ONBOARDING_TOKEN";
        applicationId: string;
        requestId: string;
        token?: string;
        error?: string;
      }
    | {
        /**
         * Embed → parent: no application exists yet, so ask the platform to
         * create one from the start screen. An embed from before the start
         * screen sends no `organization`.
         */
        type: "ONBOARDING_CREATE_REQUEST";
        requestId: string;
        application: OnboardingCreateApplicationInput;
        organization?: OnboardingOrganization;
      }
    | {
        /**
         * Parent → embed: the application `ONBOARDING_CREATE_REQUEST` made,
         * the API's field `errors`, or an `error` to show.
         */
        type: "ONBOARDING_CREATED";
        requestId: string;
        applicationId?: string;
        errors?: Record<string, Array<string>>;
        error?: string;
      }
    | ({
        /** Embed → parent: the screen and application state, after every read and save. */
        type: "ONBOARDING_STATE";
      } & OnboardingStateEvent)
    | ({
        /** Embed → parent: the applicant submitted (or resubmitted) the application. */
        type: "ONBOARDING_SUBMITTED";
      } & OnboardingSubmittedEvent)
    | {
        /** Embed → parent: a new screen opened; scroll the form's top into view. */
        type: "ONBOARDING_SCROLL_INTO_VIEW";
      }
    | {
        /**
         * Embed → parent: open Plaid Link on the host page with this link
         * token, to link a payout bank account or to verify a principal's
         * identity. Link cannot run inside the iframe.
         */
        type: "ONBOARDING_PLAID_OPEN";
        requestId: string;
        linkToken: string;
      }
    | ({
        /**
         * Parent → embed: how the Link session `ONBOARDING_PLAID_OPEN` asked
         * for is going. `opened` comes at once, so the form knows this SDK
         * can open Link; one of the others follows.
         */
        type: "ONBOARDING_PLAID_RESULT";
        requestId: string;
      } & OnboardingPlaidResult)
  );

/**
 * Identity helper that brands an object as a typed `Message`.
 *
 * Useful when constructing `postMessage` payloads to ensure they conform
 * to the schema understood by the embedded Amos iframe.
 */
export function createMessage(message: Message): Message {
  return message;
}
