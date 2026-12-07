# Amos JavaScript SDK

`@amos.com/amos-js` is a framework-agnostic JavaScript SDK for embedding Amos payment methods (credit card, bank account, Google Pay, Apple Pay) into your web app via secure iframes, along with the external bank account form (link a bank account to pay out to) and the application form (onboard an organization), and for communicating with those iframes from the host page.

It is the foundation for `@amos.com/react-amos-js`, but is fully usable on its own from vanilla JavaScript / TypeScript / any other framework.

## Installation

```bash
npm install @amos.com/amos-js @amos.com/node
```

`@amos.com/node` is a **peer dependency** (requires `>=0.1.80`). Install it for OpenAPI schema types (for example `components["schemas"]["PaymentIntent"]`).

## What it gives you

- **Types** for the `postMessage` protocol used between your page and the Amos iframe (`Message`, `Appearance`, `OnboardingAppearance`, `ThemeVariable`, `ConfirmPaymentResult`, `ConfirmSetupResult`). OpenAPI schema types (for example `components["schemas"]["PaymentIntent"]`) come from `@amos.com/node`.
- **Iframe-targeted helpers** to validate the form, confirm a payment intent, confirm a setup intent, update appearance, etc.
- **Mount functions** (`mountAmosCreditCardPaymentMethodForm`, `mountAmosBankAccountPaymentMethodForm`, `mountAmosExternalBankAccountForm`, `mountAmosOnboarding`, `mountAmosBitcoinCheckout`, `mountAmosGooglePayButton`, `mountAmosApplePayButton`) that create the iframe, wire up its message protocol, manage its height, and show a loading skeleton (field-shaped for card/bank forms, button-shaped for Google Pay / Apple Pay) with an opaque background over an opacity-1 iframe, until appearance acks or 1.5s after the postMessage handshake starts (`IFRAME_READY`). They return a small controller for updating options and tearing it down.
- **Lower-level building blocks** (`getCreditCardFormSrc`, `attachPaymentMethodFormListeners`, `attachGooglePayButtonListeners`, `attachApplePayButtonListeners`, ...) for integrators (such as `@amos.com/react-amos-js`) that want to render the iframe element themselves.

> **Note:** A server-side SDK (for example `@amos.com/node`) must be used alongside `@amos.com/amos-js` for end-to-end payment processing. `@amos.com/amos-js` is the client-side half.

## Requirements

```
1. Render token (created on dashboard.amos.com, safe to expose to clients)
2. Amos API key (created on dashboard.amos.com, do not expose this to clients)
3. Amos account ID (provided once your application has been approved)
```

The render token configures the iframe's allowed origin(s), allowed payment methods, accepted billing countries or US states, and the range of valid payment amounts. These settings come from the render template and are embedded in the token JWT (`RenderTokenJwt`); billing geography is controlled by `billing_address_options` (`allowed_countries` for international templates, `allowed_states` for US-only). If the render token does not allow an origin, the iframe will not render. Similarly, components corresponding to different payment method types will not render if not allowed by the render token, and billing addresses outside the configured countries or states will be rejected.

> **Note**: The render token also determines the environment (`production` or `sandbox`). Render tokens created on `dashboard.amos.com` have a `production` environment. Render tokens created on `dashboard-sandbox.amos.com` have a `sandbox` environment. Similarly, API keys can only access the environment that they were created in.

## Quick start: credit-card form (vanilla)

```ts
import {
  mountAmosCreditCardPaymentMethodForm,
  validateForm,
  confirmPayment,
} from "@amos.com/amos-js";

const card = mountAmosCreditCardPaymentMethodForm(
  document.querySelector("#card-form")!,
  {
    renderToken: "the-render-token-created-on-dashboard.amos.com",
    additionalFields: { cardholderName: true },
    defaultValues: {
      cardholderName: "Jane Doe",
      billingAddress: {
        line1: "354 Oyster Point Blvd",
        city: "South San Francisco",
        state: "CA",
        postalCode: "94080",
        country: "US",
      },
    },
    appearance: {
      themeVariables: {
        "--primary": "oklch(0.5 0.2 240)",
        "--radius": "0.5rem",
      },
    },
    onValidityChange: ({ isValid }) => {
      document.querySelector("#pay-now")!.disabled = !isValid;
    },
    onEscapeKeyPressed: () => {
      document.querySelector("dialog")?.close();
    },
  },
);

// Wrap the mount in a host `<form>`. Enter in the iframe submits it
// (same as Stripe Elements). No-op if there is no enclosing form.
document.querySelector("#checkout")!.addEventListener(
  "submit",
  async (event) => {
    event.preventDefault();
    const isValid = await validateForm({ iframe: card.iframe });
    if (!isValid) {
      return;
    }

    const response = await fetch("/api/payment-intents", { method: "POST" });
    const { token } = await response.json();
    const result = await confirmPayment({ iframe: card.iframe, token });
    if (result.status === "succeeded") {
      console.log("Authorized", result.paymentIntent.id);
    }
  },
);

// Later, if your theme changes:
card.update({
  appearance: { themeVariables: { "--primary": "oklch(0.6 0.2 30)" } },
});

// On teardown:
card.destroy();
```

## Understanding the flow for creating and confirming payment intents

### Credit Card & Bank Account

The following flow is for credit card and bank account payment method types only.

1. **Set up prerequisites**: create a `renderToken` (safe for client), and keep `apiKey` and `accountId` server-side only.
2. **Render your checkout UI** by calling `mountAmosCreditCardPaymentMethodForm(container, options)` (or `mountAmosBankAccountPaymentMethodForm(...)`) **inside a host `<form>`**. The SDK shows a field-shaped skeleton immediately (sized from `appearance`, `additionalFields`, and `billingAddressRequirement`) and auto-manages iframe height. Enter in the iframe submits that enclosing form (PCI-safe; no field values). No-op without a host form, or while Plaid Embedded Institution Search is showing.
3. **User clicks "Pay now" or presses Enter in the iframe**: call `validateForm({ iframe: form.iframe })`, which returns `Promise<true>` if the embedded form is valid, and `Promise<false>` otherwise.
4. **Create payment intent on your server**: use your server-side Amos client to call `POST /payment_intents`. You may also associate this payment intent with a new or existing customer via `POST /customers`. This must be server-side because it uses your private API key.
5. **Return the payment intent token to the browser**: your backend responds with the embed token (`components["schemas"]["EmbedToken"]`) needed for confirmation.
6. **Confirm the payment intent from the client**: `await confirmPayment({ iframe: form.iframe, token })`. It resolves `{ status: "succeeded", paymentIntent }`, `{ status: "failed", paymentIntent? }` on decline, or `{ status: "failed", error: "timeout" }` if the iframe does not respond within 15 seconds (`isConfirmTimeout(result)`). If the customer took longer to pay than the embed token lasts, it resolves `{ status: "failed", error: "token_expired" }` (`isConfirmTokenExpired(result)`): nothing was charged, so get a new embed token from your server and call `confirmPayment` again.
7. **Handle UX**: show the user a "processing" state while awaiting `confirmPayment`. Do not treat `{ status: "succeeded" }` as settlement proof — verify payment success on your backend via webhooks. Recoverable field errors stay in the iframe; a processor decline still resolves `{ status: "failed" }` (with `paymentIntent` when the confirm API returned a body — inspect `paymentIntent.state`). A timeout is **not** a decline — the charge may still settle; do not retry as a new payment (`isConfirmTimeout`).

### Google Pay & Apple Pay

Google Pay and Apple Pay are forms of express checkout. Their buttons are alternatives to the "Pay now" button in your payment forms. Users can make a payment with either flow.

The key differences between the express and non-express payment flows are:

- The express payment method components accept `onConfirm`. Create a payment intent on your server, then `await confirmPayment(token)`.
- You do not call `validateForm` in an express flow.
- You call `confirmPayment` inside `onConfirm` (the SDK does not auto-confirm).

```ts
import {
  mountAmosApplePayButton,
  mountAmosGooglePayButton,
  type ConfirmPaymentResult,
  type WalletCustomerCreateAttributes,
} from "@amos.com/amos-js";
import type { components } from "@amos.com/node";

async function createPaymentIntentToken({
  paymentIntentCreateAttributes,
  customerCreateAttributes,
}: {
  paymentIntentCreateAttributes: components["schemas"]["CreatePaymentIntentInput"];
  customerCreateAttributes: WalletCustomerCreateAttributes;
}): Promise<string> {
  const response = await fetch("/api/payment-intents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      // Map WalletCustomerCreateAttributes on your server — it is not
      // CreateCustomerInput.
      customer: customerCreateAttributes,
      paymentIntent: paymentIntentCreateAttributes,
    }),
  });
  const { token } = (await response.json()) as { token: string };
  return token;
}

const shared = {
  renderToken: "the-render-token-created-on-dashboard.amos.com",
  amount: "50.00",
  merchantName: "Example Store",
  onConfirm: async ({
    paymentIntentCreateAttributes,
    customerCreateAttributes,
    confirmPayment,
  }: {
    paymentIntentCreateAttributes: components["schemas"]["CreatePaymentIntentInput"];
    customerCreateAttributes: WalletCustomerCreateAttributes;
    confirmPayment: (token: string) => Promise<ConfirmPaymentResult>;
  }): Promise<ConfirmPaymentResult> => {
    const token = await createPaymentIntentToken({
      paymentIntentCreateAttributes,
      customerCreateAttributes,
    });
    return confirmPayment(token);
  },
};

const googlePay = mountAmosGooglePayButton("#google-pay", shared);
const applePay = mountAmosApplePayButton("#apple-pay", shared);

googlePay.update({ amount: "75.00" });
applePay.update({ amount: "75.00" });
```

Do not call `validateForm` from the host in an express flow — create a payment intent inside `onConfirm`, then `await confirmPayment(token)`. Size the mount slot; omitted `buttonProps` keep paint defaults and fill the iframe. Name, email, and billing address are always collected. Pass `phoneRequired: true` if you still need a phone (Apple Pay previously always collected one). Pass `shippingAddressRequired: true` to collect a shipping postal address.

`customerCreateAttributes` is `WalletCustomerCreateAttributes`, not `CreateCustomerInput`. Nested `billingAddress` / `shippingAddress` use Amos billing field names (`address_line1`, `state`, `postal_code`). `phone` and `shippingAddress` are omitted unless you opted in.

`update()` compares each value with the last one sent, so calling it with an unchanged `amount`, `buttonProps` or `setup` (even a new object with the same contents) posts nothing to the iframe. Callbacks are stored, not sent: the latest `onConfirm` or `onSetup` is the one called when the payer authorizes.

On Safari, Apple Pay uses the native payment sheet. On other browsers, Apple's QR handoff opens in a popup (`pay.apple.com`); while that popup is open, the SDK shows a waiting overlay with **Cancel payment**. After the buyer authorizes, Cancel is removed and the overlay shows **Completing your payment…** until `onConfirm` settles. A button that saves the card says **Finish saving your card…**, **Cancel** and **Saving your card…** instead, because nothing is charged in the sheet.

#### Saving a wallet card without charging it

To save the payer's Apple Pay or Google Pay card for later (a subscription, a pledge, a card on file) pass `setup` and `onSetup` in place of `amount` and `onConfirm`. Nothing is charged in the sheet.

```ts
mountAmosGooglePayButton("#google-pay", {
  renderToken,
  merchantName: "Acme",
  setup: true,
  onSetup: async ({ customerCreateAttributes, confirmSetup }) => {
    // Create a setup intent on your server (POST /setup_intents).
    const { token } = await createSetupIntent({ customerCreateAttributes });
    return confirmSetup(token);
  },
});

mountAmosApplePayButton("#apple-pay", {
  renderToken,
  merchantName: "Acme",
  setup: {
    paymentDescription: "Monthly gift to Acme",
    managementURL: "https://acme.example/account/payment-methods",
  },
  onSetup: async ({ customerCreateAttributes, confirmSetup }) => {
    const { token } = await createSetupIntent({ customerCreateAttributes });
    return confirmSetup(token);
  },
});
```

By default the sheet shows $0.00. If you will charge the saved card (a $25 monthly gift, say), add `recurring` so the sheet shows that instead:

```ts
mountAmosGooglePayButton("#google-pay", {
  // ...
  setup: { recurring: { amount: "25.00" } },
});

mountAmosApplePayButton("#apple-pay", {
  // ...
  setup: {
    paymentDescription: "$25 monthly gift to Acme",
    managementURL: "https://acme.example/account/payment-methods",
    recurring: { amount: "25.00", intervalUnit: "month" },
  },
});
```

`recurring` is `WalletRecurringCharge`: `amount` (major-currency string), `intervalUnit` (`"day"`, `"month"` or `"year"`, default `"month"`) and `intervalCount` (default `1`). It only changes what the sheet shows. Nothing is charged when the payer authorizes, and Amos doesn't schedule anything from it: create the subscription or charge yourself, as before. Apple shows it as a recurring payment with its interval. Google shows the amount as an estimated total and has no place for the interval, so say how often you charge on your page. Embeds that predate `recurring` ignore it and show $0.00.

To change it, call `update({ setup })` with the new value; the button stays mounted.

A button either charges or saves: pass `amount` and `onConfirm`, or `setup` and `onSetup`, not both. A card authorized in a setup sheet can't be confirmed against a payment intent, and the reverse.

A payment sheet returns a card that is good for one charge, so a setup sheet asks the wallet for one you can charge again. That changes what the payer is offered:

- **Google Pay** only offers cards saved to the payer's Google Account. A card that exists only on the payer's device is not offered.
- **Apple Pay** asks for a merchant token with a recurring payment request, which Apple requires you to describe. `paymentDescription` is shown in the sheet. `managementURL` must be an `https` page on your site where the payer can update or remove the saved payment method; Apple links to it from the payer's Wallet. The button stays disabled until both are valid, and it does not appear on devices older than iOS 16 or macOS 13.

### Bitcoin

Bitcoin is paid from the payer's own wallet, so the result arrives minutes after the confirm, not inside it.

1. Mount the checkout with `mountAmosBitcoinCheckout`. It shows a short notice.
2. When the payer submits your form, create a USD payment intent on your server and pass the embed token to `confirmBitcoinPayment({ iframe, token })` straight away. The token lasts 10 seconds.
3. The iframe shows a QR code and `onCheckoutStarted({ expiresAt })` is called. Show a waiting state on your page.
4. The Promise resolves `{ status: "succeeded", paymentIntent }` when the payment arrives, or `{ status: "failed", error: "expired" }` when the QR code expires unpaid. After an expiry, create a new payment intent and call `confirmBitcoinPayment` again.

```ts
import {
  confirmBitcoinPayment,
  isConfirmTimeout,
  mountAmosBitcoinCheckout,
} from "@amos.com/amos-js";

const bitcoin = mountAmosBitcoinCheckout("#bitcoin", {
  renderToken,
  onCheckoutStarted: () => showWaitingForPayment(),
});

async function payWithBitcoin() {
  const { token } = await createPaymentIntentOnYourServer();
  const result = await confirmBitcoinPayment({ iframe: bitcoin.iframe, token });

  if (result.status === "succeeded") {
    showThankYou();
  } else if (isConfirmTimeout(result)) {
    // Uncertain: the payer may still pay. Check the intent on your server.
  } else if ("error" in result && result.error === "expired") {
    // Offer to try again with a new payment intent.
  }
}
```

A payer can still pay after your page stopped waiting, for example after they closed the tab. Record the payment on your server from the `payment_intent.succeeded` webhook or by retrieving the intent. Bitcoin payments are USD only, one-time only, and the payment method cannot be saved or used for a setup intent.

## Understanding the flow for creating and confirming setup intents

Setup intents are used to save payment methods for future use (e.g. recurring payments, subscriptions) without charging the customer immediately. The flow is identical to a payment intent, except:

- On the server, call `POST /setup_intents` instead of `POST /payment_intents`. Setup intents are organization-scoped (`X-Account-Id` is ignored if sent). The embed JWT carries `organization_id` + `setup_intent_id` (`account_id` is null). Payment-intent tokens remain account-scoped (`account_id` + `payment_intent_id`).
- On the client, `await confirmSetup({ iframe, token })` instead of `confirmPayment({ iframe, token })`. `confirmSetup` reads `setup_intent_id` from the JWT; it does not need `account_id`.
- Both resolve with a status and the matching intent object when the confirm API returned a body (`ConfirmPaymentResult` / `ConfirmSetupResult`).

The same `mountAmosCreditCardPaymentMethodForm` / `mountAmosBankAccountPaymentMethodForm` controllers support both payment intents and setup intents — they are differentiated by which confirmation function you call. The Google Pay and Apple Pay buttons are different: a wallet has to be asked up front for a card that can be saved, so you mount the button with `setup` and `onSetup` (see "Saving a wallet card without charging it"). For bank setup, pass `intent: "setup"` so Plaid is always shown (unless the render token disables verification).

## Understanding PCI DSS compliance requirements

The flows above are designed so your systems and any third-party servers you control do not handle card or bank account data in either raw or encrypted form.

Why this matters:

- The payment method UI is rendered inside Amos-hosted iframes, so sensitive input fields are not part of your DOM.
- Raw payment details are submitted from the iframe directly to Amos-controlled infrastructure.
- Your backend only creates payment intents (or setup intents) and returns a short-lived token used to continue the iframe flow.
- `confirmPayment` / `confirmSetup` send the token back to the iframe to complete confirmation; they do not pass full payment method payloads through your app server.
- In express flows (e.g. Google Pay, Apple Pay), the iframe handles payment data exchange and calls `onConfirm` so your server can create a payment intent token, then you `await confirmPayment(token)`.

In short, your app orchestrates the payment flow, while sensitive payment data stays within Amos-controlled components and APIs.

## Appearance

Card and bank mount functions (and `attachPaymentMethodFormListeners`) accept an optional `appearance` option, as does `mountAmosExternalBankAccountForm`; `mountAmosOnboarding` takes a superset (see [Application form](#application-form)). It controls the look of the iframe UI and contains a `themeVariables` object whose keys are CSS custom-property names and whose values are strings, an optional `labels` setting for field label placement, and optional `fonts` to load webfonts inside the iframe. You can update appearance after page load via the controller's `update({ appearance })` method. Wallet buttons do not take `appearance`.

```ts
form.update({
  appearance: {
    labels: "floating",
    fonts: [
      { cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500&display=swap" },
    ],
    themeVariables: {
      "--primary": "oklch(0.5 0.2 240)",
      "--radius": "0.25rem",
      "--font-family": "Inter, ui-sans-serif, system-ui, sans-serif",
    },
  },
});
```

`themeVariables` uses a **replace** model: each update that includes `themeVariables` sets the full override set. Only the variables you list are overridden; unlisted variables revert to iframe defaults. Omit `themeVariables` to leave existing overrides unchanged.

`fonts` uses the same replace model: omit `fonts` to keep the previous set; pass a new array to replace it (`[]` clears the webfont). The iframe does not wait for webfonts before revealing — custom faces use `font-display: swap`.

### Fonts

When you omit `fonts` and `--font-family`, the SDK sends Google Fonts Inter on the first `UPDATE_APPEARANCE` (same stylesheet the embed used to load globally) and sets `--font-family` to `Inter, ui-sans-serif, system-ui, sans-serif`. That is what lets js.amos.com drop its own Inter `<link>` once every client is on this SDK.

Pass Stripe-style font sources on `appearance.fonts` to replace that default. Pair them with `--font-family` so the iframe uses the loaded face (see the example above). A custom `@font-face` source looks like `{ family: "MyFont", src: 'url(https://cdn.example.com/my.woff2)', display: "swap" }`.

Pass `fonts: []` to skip the webfont. If you also omit `--font-family` on that payload, the SDK uses `ui-sans-serif, system-ui, sans-serif` instead of Inter.

- **`cssSrc`** — an `https:` stylesheet URL that declares `@font-face` (Google Fonts CSS, a self-hosted CSS file). The iframe fetches it and uses only its `@font-face` rules (`font-family`, `src`, `font-display`, `font-style`, `font-weight`, `unicode-range`); `@import` and every other rule are ignored. Relative font URLs resolve against the stylesheet. The stylesheet's host must send `Access-Control-Allow-Origin` (Google Fonts does); without it the form keeps its fallback font.
- **Custom source** — `family` plus a CSS `src` list of `url("https://…")` / `url(https://…)` and optional `format(…)`. Optional `display` (default `"swap"`), `style`, `weight`, and `unicodeRange`.

### Rules

Per-part CSS, keyed by Stripe-style class names. The iframe maps these onto its own slots; you cannot target the iframe DOM from the host page. Pair `fontFamily` with `appearance.fonts` so the face is loaded.

```ts
appearance: {
  fonts: [
    { cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500&display=swap" },
    { cssSrc: "https://fonts.googleapis.com/css2?family=Source+Serif+4&display=swap" },
  ],
  themeVariables: {
    "--font-family": "Inter, ui-sans-serif, system-ui, sans-serif",
  },
  rules: {
    ".Label": { fontFamily: "Source Serif 4, ui-serif, serif" },
    ".Input": { fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" },
    ".Input--invalid": { boxShadow: "0 0 0 2px oklch(0.55 0.245 27.325)" },
  },
}
```

`rules` uses the same **replace** model as `themeVariables` and `fonts`: omit `rules` to keep the previous set; pass a new object to replace it (`{}` clears). Unknown class names and properties are ignored.

Rules override `themeVariables` for the properties they set (Stripe). `--input-height` / `--floating-input-height` are a **minimum**; `.Input` `padding`, `fontSize`, and `lineHeight` can grow the field. Floated input text padding is `--floating-value-padding-top` and `--floating-value-padding-bottom`. Rule values may reference allowlisted tokens as `var(--primary)` (no fallback argument).

The host skeleton (shown until `UPDATED_APPEARANCE`, or for 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks) copies `themeVariables` and resting **`.Input` / `.Label`** declarations (the same allowlisted properties as iframe rules). Its background is `--background`, so it covers the iframe. The iframe stays at opacity 1 with an explicit pixel width and height underneath, and is `inert` until reveal, so WebKit lays it out and still runs iframe JS. It does not inject webfonts: it uses `--font-family` / `fontFamily` when that face is already on the host page, and falls back to `ui-sans-serif, system-ui, sans-serif`. Hover, invalid, placeholder, dropdown, and radio rules have no skeleton equivalent. Floating labels sit inside the control, so `.Label` / `.Label--floating` do not change skeleton height.

| Selector | Targets |
| --- | --- |
| `.Input` | Text fields, country select, state trigger |
| `.Input:hover`, `.Input:focus`, `.Input:disabled` | Those controls in the given state |
| `.Input--invalid` | Invalid text fields / selects |
| `.Input::placeholder` | Input placeholders |
| `.Label` | All labels (above, floating, radio option text, group titles) |
| `.Label--floating` | Extra styles on floating labels (overrides `.Label`) |
| `.Error` | Field-level error text |
| `.Dropdown` | State list panel |
| `.DropdownItem` | State list rows |
| `.DropdownItem--highlight` | Highlighted state row |
| `.RadioIcon` | Bank radio circle |
| `.RadioIcon--checked` | Checked radio circle |
| `.RadioIconInner` | Radio filled dot |

Allowed declaration keys (camelCase): `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `lineHeight`, `letterSpacing`, `textTransform`, `color`, `backgroundColor`, `border`, `borderColor`, `borderWidth`, `borderStyle`, `borderRadius`, `boxShadow`, `outline`, `padding`, `margin`, `opacity`. Values cannot include `url()`, `@font-face`, `<`, `>`, `\`, or `var()` except `var(--token)` for an allowlisted theme variable (`--primary`, `--input-height`, …).

### Label placement

Set `labels` to control how field labels are rendered in card and bank account forms:

| Value             | Behavior                                                  |
| ----------------- | --------------------------------------------------------- |
| `above` (default) | Label text above each input                               |
| `floating`        | Label inside the control; moves up when focused or filled |
| `placeholder`     | No visible label; placeholder and `aria-label` only       |

Radio groups (e.g. account type) always use an above-style group label regardless of this setting.

### Available theme variables

| Variable                           | Purpose                                                  | Default                         |
| ---------------------------------- | -------------------------------------------------------- | ------------------------------- |
| `--background`                     | Page body and base surface color                         | `oklch(1 0 0)`                  |
| `--foreground`                     | Default text color                                       | `oklch(0.145 0 0)`              |
| `--primary`                        | Button fill and input text-selection highlight           | `oklch(0.205 0 0)`              |
| `--primary-foreground`             | Text on primary-colored surfaces                         | `oklch(0.985 0 0)`              |
| `--secondary`                      | Secondary button fill                                    | `oklch(0.97 0 0)`               |
| `--secondary-foreground`           | Text on secondary-colored surfaces                       | `oklch(0.205 0 0)`              |
| `--muted`                          | Muted surface color                                      | `oklch(0.97 0 0)`               |
| `--muted-foreground`               | Placeholder text, helper labels, muted icons             | `oklch(0.556 0 0)`              |
| `--accent`                         | Hover/focus highlight for interactive items              | `oklch(0.97 0 0)`               |
| `--accent-foreground`              | Text on accent-highlighted items                         | `oklch(0.205 0 0)`              |
| `--destructive`                    | Error/invalid state borders, icons, and field error text | `oklch(0.577 0.245 27.325)`     |
| `--destructive-foreground`         | Text on destructive-colored surfaces                     | `oklch(0.45 0.24 27.325)`       |
| `--border`                         | General border color                                     | `oklch(0.922 0 0)`              |
| `--popover`                        | Dropdown / popover panel background                      | `oklch(1 0 0)`                  |
| `--popover-foreground`             | Dropdown / popover panel text color                      | `oklch(0.145 0 0)`              |
| `--input`                          | Input field border color                                 | `oklch(0.922 0 0)`              |
| `--input-background`               | Input field background fill                              | `var(--background)`             |
| `--input-height`                   | Height of text inputs and form controls                  | `2.25rem`                       |
| `--input-font-size`                | Font size of text inputs and dropdown fields             | `0.875rem`                      |
| `--input-font-weight`              | Font weight of typed input values                        | `400`                           |
| `--input-padding`                  | Horizontal padding inside inputs                         | `0.75rem`                       |
| `--input-border-width`             | Input field border width                                 | `1px`                           |
| `--input-shadow`                   | Input field box shadow                                   | `0 1px 2px 0 rgb(0 0 0 / 0.05)` |
| `--floating-input-height`          | Height of inputs when labels are floating                | `3.25rem`                       |
| `--floating-label-font-size`       | Font size of floating labels when focused or filled      | `0.75rem`                       |
| `--floating-label-empty-font-size` | Font size of floating labels when empty (unfocused)      | `var(--input-font-size)`        |
| `--floating-label-font-weight`     | Font weight of floating labels                           | `500`                           |
| `--floating-label-color`           | Color of floating labels when empty (unfocused)          | `var(--muted-foreground)`       |
| `--floating-label-floated-color`   | Color of floating labels when focused or filled          | `var(--floating-label-color)`   |
| `--floating-label-offset`          | Top offset of the shrunk floating label                  | `0.625rem`                      |
| `--floating-value-padding-top`     | Top padding of the typed value when the label is floated | `calc(var(--floating-label-offset) + var(--floating-label-font-size) + 0.125rem)` |
| `--floating-value-padding-bottom`  | Bottom padding of the typed value when the label is floated | `var(--floating-label-offset)` |
| `--label-font-size`                | Font size of above-style field labels                    | `0.875rem`                      |
| `--label-font-weight`              | Font weight of above-style field labels                  | `500`                           |
| `--field-gap`                      | Vertical gap between stacked form fields                 | `1rem`                          |
| `--control-gap`                    | Horizontal gap between side-by-side controls             | `0.5rem`                        |
| `--error-font-size`                | Font size of field-level error messages                  | `0.875rem`                      |
| `--radio-size`                     | Size of radio buttons on the bank account form           | `1rem`                          |
| `--ring`                           | Focus ring and outline color (inputs)                    | `oklch(0.708 0 0)`              |
| `--ring-width`                     | Focus ring width                                         | `3px`                           |
| `--radius`                         | Base border-radius (derived into sm/md/lg/xl)            | `0.625rem`                      |
| `--font-family`                    | Font stack for the iframe UI                             | `Inter, ui-sans-serif, system-ui, sans-serif` |


### Application form

`mountAmosOnboarding` takes the same `appearance` (type `OnboardingAppearance`), so one object can style your payment forms and the application form. `themeVariables`, `fonts` and `rules` work as above, with the same replace model on `update({ appearance })`. Its labels are always above the field, so there is no `labels`, and the floating-label, `--field-gap`, `--control-gap` and `--radio-size` variables do nothing there.

```ts
mountAmosOnboarding("#application", {
  renderToken,
  getEmbedToken,
  appearance: {
    themeVariables: {
      "--primary": "oklch(0.5 0.2 240)",
      "--radius": "0.25rem",
      "--success": "oklch(0.6 0.15 150)",
    },
    rules: {
      ".Input": { borderRadius: "0" },
      ".Heading": { fontFamily: "Source Serif 4, ui-serif, serif" },
      ".Button": { borderRadius: "999px" },
      ".Button--primary": { backgroundColor: "var(--primary)" },
      ".Notice--warning": { borderColor: "var(--warning)" },
    },
  },
});
```

Two more theme variables color its statuses: `--success` (default `oklch(0.55 0.14 155)`) for completed, verified and approved, and `--warning` (default `oklch(0.7 0.15 70)`) for what needs attention. Rule values may use them as `var(--success)` / `var(--warning)`.

`rules` accepts the selectors above (`.Input`, `.Label`, `.Error`, …; it has no dropdown or radio parts) and these for the parts only this form has:

| Selector | Targets |
| --- | --- |
| `.Heading` | Screen titles |
| `.SectionTitle` | Titles of groups of fields and of cards |
| `.Hint` | Help text under a field |
| `.Button` | Every button except text links |
| `.Button:hover`, `.Button:focus`, `.Button:disabled` | Those buttons in the given state |
| `.Button--primary`, `.Button--primary:hover` | The main action of a screen (Save, Continue, Submit) |
| `.Button--secondary`, `.Button--secondary:hover` | Outlined buttons |
| `.Button--ghost`, `.Button--ghost:hover` | Borderless buttons (Back, Cancel, Remove) |
| `.Link`, `.Link:hover` | Buttons drawn as text links (Change, Replace, Fix) |
| `.Block` | Bordered containers: the task list, cards, summaries, the upload area |
| `.PickerItem`, `.PickerItem:hover` | One option of a pick-one group of cards |
| `.PickerItem--selected` | The chosen option |
| `.Checkbox`, `.Checkbox--checked` | The box of a checkbox |
| `.CheckboxLabel` | The text next to a checkbox |
| `.Notice` | Every notice, whatever its tone |
| `.Notice--error`, `.Notice--warning`, `.Notice--success` | Notices of that tone |
| `.Badge` | Status pills (Completed, Verified, Submitted, …) |

A variant or state (`.Button--primary`, `.Button:hover`) overrides its part (`.Button`) whichever comes first. Between two that both apply, such as `.Button--primary` and `.Button:hover`, the later key wins; `.Button--primary:hover` beats both. These selectors are ignored by the payment forms, and need an embed that knows them: until then the form keeps its defaults for those parts.

## API reference

### `mountAmosCreditCardPaymentMethodForm(container, options)`

Mount the secure credit-card payment method form into a container element (an `HTMLElement` or a CSS selector string).

**Required `options`:**

- `renderToken` (`string`)

**Optional `options`:**

- `appearance` (`{ themeVariables?: Partial<Record<ThemeVariable, string>>; labels?: "above" | "floating" | "placeholder"; fonts?: FontSource[]; rules?: Partial<Record<AppearanceRuleSelector, AppearanceRuleDeclarations>> }`)
- `additionalFields` (`{ cardholderName: boolean }`, defaults to `{ cardholderName: false }`)
- `billingAddressRequirement` (`"country" | "full"`, defaults to `"country"`) — how much billing address the iframe collects. `country` collects country / region and, for CA / PR / GB / US, a postal code (labeled ZIP for the United States). `full` shows a full street address form with Smarty autocomplete.
- `defaultValues` (`{ accountHolderName?: string; cardholderName?: string; billingAddress?: { name?, email?, phone?, line1?, line2?, city?, state?, postalCode?, country? } }`) — seed account-holder name, cardholder name, and billing address. Provided keys overwrite matching fields, including ones the customer already edited. `cardholderName` is applied and confirmed only when that input is shown. Billing fields are sent on confirm even when those inputs are hidden (`country` billing mode). Never send PAN, CVC, account number, or routing number.
- `onValidityChange` (`(event: { isValid: boolean }) => void`) — called when form validity changes. `isValid` is true when all required fields are present and valid. Does not include PCI data. Use this to enable or disable your checkout button.
- `onCardBrandChanged` (`(event: { brand: CardBrand | null }) => void`) — called when the detected card brand changes. `brand` is `"visa"`, `"mastercard"`, `"amex"`, `"discover"`, `"diners"`, or `"jcb"`, or `null` when the field is empty or the number does not match a known brand. Does not include PCI data. Credit-card form only.
- `onPostalCodeChange` (`(event: { postalCode: string | null; country: string }) => void`) — called when the customer commits a billing postal code, or clears one. `postalCode` is a finished code, or `null` when a finished code is deleted or the country changes. Incomplete keystrokes are not reported. US and PR commit at 5 digits (ZIP+4 is reported as the first 5). Canada commits as `A1A 1A1`. The UK commits at a full postcode. Not called for `defaultValues` or `update({ defaultValues })`, so a host can copy its own postal field into the iframe until the first callback and then stop. Debounce shipping-rate requests on the host. Card and bank forms only — not Apple Pay or Google Pay.
- `onEscapeKeyPressed` (`() => void`) — called when the customer presses Escape in the iframe. PCI-safe — no field values. Use this to close a host modal that contains the iframe. Not fired while an iframe dropdown or address suggestion list is open (that Escape dismisses the overlay first), or while Plaid Embedded Institution Search is showing. The parent cannot attach a keydown listener for this itself because the iframe is cross-origin.
- `onLoadError` (`(event: IframeLoadErrorEvent) => void`) — called once if the iframe has not posted `IFRAME_READY` within 15 seconds of mount (`IFRAME_LOAD_TIMEOUT_MS`). Usually the iframe's origin is blocked on this device or network (iOS Content & Privacy Restrictions, a work firewall, a content blocker), so nothing inside the iframe can report it. `event` is `{ reason: "timeout", loaded, reloaded, elapsedMs, origin }`: `loaded: false` means the request never finished, `loaded: true` means something other than the embed loaded (such as a block page). Report it to your own error tracker and tell the customer the payment fields could not load, for example to try another network. On a very slow connection `onIframeReady` can still follow.
- `onHeightChange`, `onAppearanceReady` (advanced — override the default iframe styling logic). The skeleton is removed and the iframe uncovered (it stays at opacity 1; `inert` is cleared) when `onAppearanceReady` fires, or 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks.

Enter in a card or bank iframe field submits the enclosing host `<form>` via `requestSubmit()` (same as Stripe Elements). Listen to that form's `submit` event — do not attach a keydown listener on the parent, which cannot see keys typed in the cross-origin iframe. No-op if the mount is not inside a `<form>`, or while Plaid Embedded Institution Search is showing.

**Returns** `AmosPaymentMethodFormMountController`:

- `iframe` — the underlying `<iframe>` element.
- `update(patch)` — patch any of the options listed above (including `defaultValues`). An `appearance` or `defaultValues` equal to the last one sent is not sent again, so re-rendering with the same values does not overwrite what the customer typed.
- `focus(field)` — focus a named iframe control (see `focusField` below).
- `destroy()` — remove the iframe (and any loading skeleton) and detach listeners.

### `mountAmosBankAccountPaymentMethodForm(container, options)`

Same shape as `mountAmosCreditCardPaymentMethodForm`, minus `additionalFields`. Supports the same `billingAddressRequirement` option.

When `requireAchVerification` is true (or `intent` is `"setup"`), and the render token allows verification, the SDK hides the routing/account iframe and mounts [Plaid Embedded Institution Search](https://plaid.com/docs/link/embedded-institution-search/) (`Plaid.createEmbedded`) in the parent. A **350px pulse skeleton** covers that slot until Plaid's `onLoad` (1.5s fallback). Do not overlay a host loader. Hosts do not proxy Pay API (`POST /plaid_link_tokens`); embed does that with `PAY_API_KEY`. Do not put Plaid secrets in the browser.

After Link succeeds, Institution Search is replaced by a connected-account row: institution name, masked account (`****` plus last4, or "Connected"), and an outline Disconnect button. Disconnect clears the linked account and shows Institution Search again. The row uses existing `appearance.themeVariables` (`--border`, `--background`, `--foreground`, `--muted` falling back to `--accent`, `--muted-foreground`, `--accent`, `--accent-foreground`, `--radius`, `--ring`). In dark mode the Disconnect border uses `--input`. No new theme variable or appearance rule is required.

**Additional `options` (ACH verification):**

- `requireAchVerification` (`boolean`, defaults to `false`) — when true, show Plaid Embedded Link instead of routing/account fields. Ignored for `intent: "setup"` (always Plaid) and when the render token has bank `verification: false`. Hosts that still have an ACH threshold should compute this themselves (for example with `requiresAchVerification({ amount, achThreshold })`) and pass `update({ requireAchVerification })` when the charge changes. Toggling this flag hides or shows Link; it does not destroy the Embedded handler. Call `destroy()` to tear it down.
- `intent` (`"payment" | "setup"`, defaults to `"payment"`) — `"setup"` always shows Plaid unless the render token disables verification. Use this when saving a bank account for later charges.

```ts
import { mountAmosBankAccountPaymentMethodForm } from "@amos.com/amos-js";

const bank = mountAmosBankAccountPaymentMethodForm("#bank-form", {
  renderToken,
  requireAchVerification: true,
});

bank.update({ requireAchVerification: false });
```

Setup (always Plaid, unless the render token disables verification):

```ts
mountAmosBankAccountPaymentMethodForm("#bank-form", {
  renderToken,
  intent: "setup",
});
```

`validateForm` / `confirmPayment` / `confirmSetup` stay iframe-based. When Plaid succeeded, confirm sends `payment_method.plaid` (`public_token`, `account_id`) and does not require typed account numbers.

**CSP:** the parent page must allow Plaid’s script and frames, for example `script-src https://cdn.plaid.com` and `frame-src https://cdn.plaid.com https://*.plaid.com`. Amos never loads `PLAID_SECRET` / `PLAID_CLIENT_ID` in the SDK or embed iframe.

### `mountAmosExternalBankAccountForm(container, options)`

Links a bank account to pay out to through an external bank account intent. The iframe reads the intent, shows its status, and collects the account holder. Plaid Link runs on the host page below it: Embedded Institution Search for a first link (`connect`), or a button that opens Link's overlay to enter micro-deposit codes (`code`). Same Plaid CSP as `mountAmosBankAccountPaymentMethodForm`.

Options: `renderToken` (any valid render token; it doesn't need to allow a particular payment method), `intentId`, and `getEmbedToken(intentId)` (required), `appearance`, `onStateChange({ screen, institutionName, mask, error? })`, `onValidityChange({ isValid })` (true once the holder is filled in and the bank step is done), and `onEscapeKeyPressed`. The controller has `iframe`, `update(patch)`, `refresh()` (read the intent again, e.g. while `verifying`), and `destroy()`.

`getEmbedToken` returns a `Promise<string>` of an embed token your server mints with `POST /external_bank_account_intents/:id/embed_token`. Embed tokens expire within seconds, so the form calls it before each call it makes for the intent: reading it, and minting the Plaid Link token.

```js
import {
  confirmExternalBankAccountIntent,
  mountAmosExternalBankAccountForm,
} from "@amos.com/amos-js";

const form = mountAmosExternalBankAccountForm("#payout-bank", {
  renderToken,
  intentId,
  // Your server calls POST /external_bank_account_intents/:id/embed_token.
  getEmbedToken: (id) => mintEmbedToken(id),
  onStateChange: ({ screen }) => {
    submit.hidden = !["connect", "code", "finish"].includes(screen);
  },
  onValidityChange: ({ isValid }) => {
    submit.disabled = !isValid;
  },
});

// On submit:
const result = await confirmExternalBankAccountIntent({
  iframe: form.iframe,
  token: await mintEmbedToken(intentId),
});
```

### `confirmExternalBankAccountIntent({ iframe, token, metadata?, idempotencyKey? })` / `refreshExternalBankAccountIntent({ iframe })`

`confirmExternalBankAccountIntent` resolves `{ status: "succeeded" }`, `{ status: "requires_verification" }` (micro-deposits sent), or `{ status: "failed", reason, retryable, error? }`, and never throws. The SDK sends the picked bank only on a first link and manages the idempotency key: a new one per submit, reused only after a `timeout`, so a retry never links twice. Pass `idempotencyKey` only to override that. After 15 seconds without an answer it resolves `{ status: "failed", reason: "timeout", retryable: true }`. `refreshExternalBankAccountIntent` reads the intent again, like `controller.refresh()`.

### `mountAmosOnboarding(container, options)`

The whole legal entity application in one iframe. A new applicant starts by giving the legal name and saying what kind of organization it is (nonprofit, for-profit business or government agency; a for-profit picks its entity type, a nonprofit its category); from then on the form opens on a task list of six sections, each with a status, done in any order and saved as they go: Legal Entity, Merchant, Principals, Bank Account, Supporting Documentation (the IRS EIN letter) and Survey, then a check-your-answers page to submit from. Under Principals, the applicant adds themselves if they are an owner or officer, confirming their email with a 6-digit code, and invites the others, who each complete their own details and verify their identity from an emailed link. Nobody has to verify before invites go out or before submitting, but Amos keeps the application pending until one owner or officer has verified both their email and their identity. If an underwriter asks for more (another principal, merchant application or EIN letter), the request shows on the task list and the applicant resubmits from the same form. The iframe calls `/embed/legal_entity_applications/{id}/…` itself with a fresh embed token per call; field values never reach your page, except the start screen below.

Options: `renderToken` (any valid render token) and `getEmbedToken(applicationId)` (required); `applicationId` (omit or `null` to start a new application); `createApplication(application, organization)` (required without an `applicationId`); `onApplicationCreated({ applicationId })`; `appearance` (`OnboardingAppearance`, see [Application form](#application-form)); `onStateChange({ applicationId, applicationState, step, openRequirements })`; `onSubmitted({ applicationId, applicationState })`. The controller has `iframe`, `update(patch)`, `refresh()` (read the application again) and `destroy()`.

- `getEmbedToken` returns a `Promise<string>` your server mints with `POST /legal_entity_applications/:id/embed_token`. Tokens expire within seconds, so the form asks before each call.
- Without an `applicationId`, the form opens on its start screen and calls `createApplication` when the applicant clicks **Start application**. `application` is the body for `POST /legal_entity_applications`: `legal_name`, plus the `entity_type` the applicant's choices settle and, when that settles it, the `ownership_type`. Create the application on your server and resolve `{ applicationId }`, or `{ errors }` with the API's 422 field errors to show them on the form. Save the id (`onApplicationCreated`) and pass it next time to resume. `organization` is `{ doingBusinessAs, organizationType, businessCategory }`, for your own records: `doingBusinessAs` is the legal name at this point, and it is `undefined` for a government agency, which the SDK has no organization type for. The form saves the name and category to the merchant application itself. Nothing sensitive passes through your page: the EIN is collected after the application exists.
- Plaid Link opens on your page, as an overlay, when the applicant links the payout bank account or a principal verifies their identity (with a selfie, when the Plaid template asks for one; on a computer Link shows a QR code to finish on a phone). The form makes the link token and records the result; nothing for you to wire up, but your page's CSP has to allow Plaid as it does for `mountAmosBankAccountPaymentMethodForm`. With an SDK older than 0.13.5 the form falls back to typed routing and account numbers and cannot start an identity check.
- The survey step's answers are saved to the application on Amos (`application_survey`), like every other step; read them with the API.
- `onStateChange` carries no field values. `step` is `start`, `overview` (the task list, while the application can still be changed), `business`, `profile`, `principals`, `payouts`, `documents`, `survey`, `review`, `status` (once submitted or decided), `loading` or `unavailable`; treat it as analytics, since the applicant does the sections in any order and steps repeat. `openRequirements` lists `{ requirementType, message }`, with the underwriter's message when they wrote one.

```js
import { mountAmosOnboarding } from "@amos.com/amos-js";

const form = mountAmosOnboarding("#application", {
  renderToken,
  applicationId: savedApplicationId ?? null,
  // Your server calls POST /legal_entity_applications/:id/embed_token.
  getEmbedToken: (id) => mintEmbedToken(id),
  // Your server calls POST /legal_entity_applications.
  createApplication: (application, organization) =>
    createApplication(application, organization),
  onApplicationCreated: ({ applicationId }) => saveApplicationId(applicationId),
  onSubmitted: () => showThanks(),
});

// After a legal_entity_application.* webhook:
form.refresh();
```

### `refreshOnboarding({ iframe })`

Reads the application behind `mountAmosOnboarding` again, like `controller.refresh()`.

### `mountAmosBitcoinCheckout(container, options)`

Mount the bitcoin checkout into a container element. It uses the same loading skeleton and reveal as the card form. The iframe shows a short notice until `confirmBitcoinPayment` is called, then a QR code, and grows to fit it.

**Required `options`:**

- `renderToken` (`string`) — its allowed payment methods must include bitcoin.

**Optional `options`:** `appearance`, `onHeightChange`, `onAppearanceReady`, `onIframeReady`, plus:

- `onCheckoutStarted` (`({ expiresAt }) => void`) — the QR code is on screen and the iframe is waiting for the payer. `expiresAt` is the ISO 8601 time the QR code stops being payable.

**Returns** `AmosBitcoinCheckoutMountController`:

- `iframe`, `update(patch)`, `destroy()`. Pass `iframe` to `confirmBitcoinPayment`.

### `confirmBitcoinPayment({ iframe, token })`

Forward an embed JWT to the bitcoin iframe and wait for the payer. Resolves `ConfirmBitcoinPaymentResult`:

- `{ status: "succeeded", paymentIntent }` — the payment arrived.
- `{ status: "failed", error: "expired" }` — the QR code expired unpaid.
- `{ status: "failed" }` — the checkout could not start.
- `{ status: "failed", error: "token_expired" }` — the embed token expired before the checkout could start. Create the payment intent when the payer submits, then call `confirmBitcoinPayment` again with the new token.
- `{ status: "failed", error: "timeout" }` — the iframe did not answer: no QR code within 15 seconds, or no result by 15 seconds (`BITCOIN_CHECKOUT_EXPIRY_GRACE_MS`) after the expiry. Uncertain, not a decline; `isConfirmTimeout(result)` detects it.

Unlike `confirmPayment`, the Promise stays pending while the payer scans and pays, which can take minutes.

### `attachBitcoinCheckoutListeners(iframe, options)` / `getBitcoinCheckoutSrc(renderToken)` / `getBitcoinCheckoutInitialHeight()`

Building blocks for rendering the bitcoin iframe element yourself. They take the same options as `mountAmosBitcoinCheckout` without `renderToken`.

### `mountAmosGooglePayButton(container, options)`

Mount the secure Google Pay button (express checkout) into a container element. A button-shaped skeleton with an opaque background is shown immediately. The iframe stays at opacity 1 with an explicit pixel width and height, and is `inert`, until appearance is applied, or for 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks.

**Required `options`:**

- `renderToken` (`string`)
- `merchantName` (`string`)
- Either `amount` and `onConfirm` to charge now, or `setup` and `onSetup` to save the card without charging it.
- `amount` (`string`) — major-currency decimal string shown in the wallet sheet (e.g. `"50.00"` for $50.00). The iframe converts this to cents in `paymentIntentCreateAttributes.amount`.
- `setup` (`true | GooglePaySetupOptions`) — save the card instead of charging it. `true` shows $0.00; `{ recurring: { amount } }` shows what you will charge as an estimated total. The sheet only offers cards saved to the payer's Google Account.
- `onSetup` (`({ customerCreateAttributes, confirmSetup }) => Promise<ConfirmSetupResult>`) — called when the payer authorizes a setup sheet. Create a setup intent on your server, then `return confirmSetup(token)`.
- `onConfirm` (`({ paymentIntentCreateAttributes, customerCreateAttributes, confirmPayment }) => Promise<ConfirmPaymentResult>`) — called when the buyer authorizes in the wallet sheet. Create a payment intent on your server, then `return confirmPayment(token)`. `customerCreateAttributes` is `WalletCustomerCreateAttributes`, not `CreateCustomerInput` — map it on your server. Nested `billingAddress` / `shippingAddress` use Amos billing field names (`address_line1`, `state`, `postal_code`). `phone` and `shippingAddress` are omitted unless you passed `phoneRequired` / `shippingAddressRequired`.

**Optional `options`:** `onHeightChange`, `onAppearanceReady`, plus:

- `height` (`string`, defaults to `"48px"`) — painted button height. CSS length (e.g. `"48px"`).
- `buttonProps` — native Google Pay button options. Omitted fields keep `"plain"` / `"fill"`. The button fills the iframe; size the mount slot, not the button. Compact: `buttonProps: { buttonSizeMode: "static", style: { width: "240px" } }`.
- `phoneRequired` (`boolean`, defaults to `false`) — collect a phone number in the Google Pay sheet.
- `shippingAddressRequired` (`boolean`, defaults to `false`) — collect a shipping postal address. Name, email, and billing address are always required.
- `onLoadError` (`(event: IframeLoadErrorEvent) => void`) — called once if the button iframe has not posted `IFRAME_READY` within 15 seconds of mount. Same event as the card form's `onLoadError`.

- `iframeClassName` / `iframeStyle` — applied to the host-page `<iframe>` element. Use CSS values with units (`{ borderRadius: "8px" }`). `width` and `height` are reset to an explicit pixel box. `sandbox` is set by the SDK.

```ts
mountAmosGooglePayButton("#google-pay", {
  // ...required options
  buttonProps: {
    buttonType: "donate",
    buttonBorderType: "no_border",
  },
  iframeStyle: { borderRadius: "8px" },
});
```

The wallet iframe is flush with its mount container (zero margin) and uses an explicit pixel width measured from that container. Card and bank frames add 8px of width so the focus ring can bleed 4px per side; the wrapper clips it. The branded button fills the wallet iframe at 48px tall.

**Returns** `AmosGooglePayButtonMountController`:

- `iframe`, `update(patch)`, `destroy()`. `destroy()` removes the iframe and any loading skeleton. Use `update({ amount, merchantName })` to push new values into the iframe. Use `update({ height, buttonProps, phoneRequired, shippingAddressRequired })` to restyle the button or change sheet contact fields.

### `mountAmosApplePayButton(container, options)`

Mount the secure Apple Pay button (express checkout). Same required options and return shape as `mountAmosGooglePayButton`, except that `setup` is `ApplePaySetupOptions` (`{ paymentDescription: string; managementURL: string; recurring?: WalletRecurringCharge }`; Apple requires the first two) instead of `true | GooglePaySetupOptions`. A button-shaped skeleton with an opaque background is shown immediately. The iframe stays at opacity 1 with an explicit pixel width and height, and is `inert`, until appearance is applied, or for 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks.

**Optional options:**

- `height` (`string`, defaults to `"48px"`) — painted button height. CSS length (e.g. `"48px"`). Apple ignores CSS `height`; Amos maps this for you.
- `buttonProps` — native `<apple-pay-button>` attributes. Omitted fields keep Apple's `black` / `plain` / `en-US`. The button fills the iframe; size the mount slot, not the button. `style.width` also updates `--apple-pay-button-width` unless you set that custom property yourself.
- `phoneRequired` (`boolean`, defaults to `false`) — collect a phone number in the Apple Pay sheet. Pass `true` to keep the previous Apple Pay behavior of always collecting a phone.
- `shippingAddressRequired` (`boolean`, defaults to `false`) — collect a shipping postal address. Name, email, and billing address are always required.

- `iframeClassName` / `iframeStyle` — host-page `<iframe>` chrome (same as Google Pay). `width`, `height`, and `sandbox` stay under SDK control.

```ts
button.update({
  buttonProps: {
    buttonstyle: "white-outline",
    type: "buy",
    locale: "en-GB",
  },
});
```

Only Amos domains need Apple merchant registration. The button and `ApplePaySession` run inside the Amos embed iframe. On Safari, the native payment sheet is used. On other browsers, Apple's QR handoff opens in a popup (`pay.apple.com`); while that popup is open, the SDK automatically shows a full-viewport waiting overlay on the host page with instructions and a **Cancel payment** button. After the buyer authorizes, the overlay switches to **Completing your payment…** and hides Cancel so the donor cannot double-pay. You do not need to implement popup or overlay handling yourself.

### `validateForm({ iframe })`

Validates the embedded card/bank iframe form. Returns `Promise<boolean>` (resolves to `false` after 5 seconds if the iframe does not respond).

### `confirmPayment({ iframe, token, defaultValues? })` / `confirmSetup({ iframe, token, defaultValues? })`

Forward an embed JWT to the iframe and wait for confirmation. `confirmPayment` resolves `ConfirmPaymentResult`; `confirmSetup` resolves `ConfirmSetupResult`. Optional `defaultValues` are applied immediately before building the payment method (including hidden name and extra billing fields) and do not replace the last mount/`update` defaults used by `resetForm`.

If the iframe does not post `CONFIRMATION_RESULT` within 15 seconds (`CONFIRM_TIMEOUT_MS`), the Promise resolves `{ status: "failed", error: "timeout" }` — not a bare `{ status: "failed" }`. Use `isConfirmTimeout(result)` to treat that as uncertain (do not retry). Embed aborts hung `/confirm` at 10s and posts the same timeout result; the SDK wait is strictly above that abort plus `postMessage`.

If the embed token expired before the confirm, the Promise resolves `{ status: "failed", error: "token_expired" }`. Use `isConfirmTokenExpired(result)`: nothing was charged or saved, so get a new embed token from your server and confirm again.

### `resetForm({ iframe })`

Clears all field values and API errors in the embedded card/bank iframe form, then restores the last mount/`update` `defaultValues`. Call after a failed confirm when the customer wants to try again (for example, after a successful payment when starting a new one).

### `focusField({ iframe, field })`

Focus a named control inside the card or bank iframe. No-op if the field is not rendered, or while Plaid Embedded Institution Search is showing instead of the bank form. Call from a click or keydown handler; some browsers ignore focus without a user gesture.

`field` is one of: `cardNumber`, `expiration`, `cvc`, `cardholderName`, `accountHolderName`, `accountNumber`, `confirmAccountNumber`, `routingNumber`, `accountType`, `accountHolderType`, `addressLine1`, `addressLine2`, `city`, `state`, `postalCode`, `country`.

### `updateDefaultValues({ iframe, defaultValues })`

Push name and billing-address defaults into a mounted form. The mount controller's `update({ defaultValues })` does the same.

### `attachPaymentMethodFormListeners(iframe, options)`

Lower-level helper that wires up the host-page side of the credit-card or bank-account iframe message protocol on an existing `<iframe>` element. The iframe is expected to have been added to the DOM with the correct `src` already (see `getCreditCardFormSrc` / `getBankAccountFormSrc`). Returns `{ update, destroy }`. On `FORM_SUBMIT_REQUEST`, submits the enclosing host `<form>` with `requestSubmit()`. On `ESCAPE_KEY_PRESSED`, calls `onEscapeKeyPressed`.

This is what `@amos.com/react-amos-js` uses to integrate with React's rendering model.

### `attachGooglePayButtonListeners(iframe, options)` / `attachApplePayButtonListeners(iframe, options)`

The Google Pay / Apple Pay equivalents of `attachPaymentMethodFormListeners`.

### `getCreditCardFormSrc(renderToken, additionalFields?, billingAddressRequirement?)` / `getBankAccountFormSrc(renderToken, billingAddressRequirement?, intent?)` / `getGooglePayButtonSrc(renderToken)` / `getApplePayButtonSrc(renderToken)`

Build the iframe `src` URL for each form type. Each URL includes the embed's canonical search params (`token`, `additionalFields`, `billingAddressRequirement`, `intent`) so the embed router does not 307 to fill in defaults. When the host page URL contains `amosDebug=1`, that flag is copied onto the iframe URL as well. After the iframe `load` event, if `IFRAME_READY` never arrives (stale HTML, missing JS chunk), the SDK rewrites `src` once with `amosReload` so the next document is a real navigation. Appearance is applied after handshake via `UPDATE_APPEARANCE`. A host-page skeleton with an opaque background covers the iframe until then. The iframe stays at opacity 1 with an explicit pixel width and height, and is uncovered 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks.

### `formatGooglePayPaymentData({ paymentData })`

Transforms raw Google Pay payment data into an Amos-compatible `paymentMethod` payload. Use this when integrating with the raw Google Pay API (e.g. `@google-pay/button-react`) instead of `mountAmosGooglePayButton`. Street and name come from CARD `billingAddress`; email from the top-level field; phone from shipping when present, otherwise billing.

### `createMessage(message)` / `decodeJwt(token)` / `getEmbedOrigin(renderToken)`

Advanced helpers exposed for integrators that need to construct or inspect the message protocol themselves.

### `appearanceWithDefaults(appearance, { initial })`

Fills omitted Inter `fonts` / `--font-family` (or a system stack when `fonts` is `[]`). Listeners call this on handshake with `initial: true` and on later updates with `initial: false`. React wrappers that call it themselves must pass `initial: true` only for the first `UPDATE_APPEARANCE` after `IFRAME_READY`, and must pass the merchant's last `appearance` (so a previous `fonts: []` is not overwritten).

### Exported types

`ConfirmPaymentResult`, `ConfirmSetupResult`, `isConfirmTimeout`, `isConfirmTokenExpired`, `CONFIRM_TIMEOUT_MS`, `CONFIRM_TOKEN_EXPIRED_ERROR`, `PAYMENT_IFRAME_SANDBOX`, `WALLET_IFRAME_SANDBOX`, `Message`, `Appearance`, `ThemeVariable`, `FontSource`, `CssFontSource`, `CustomFontSource`, `AppearanceRuleSelector`, `AppearanceRuleDeclarations`, `FormattedGooglePayPaymentData`, `WalletCustomerCreateAttributes`, `WalletPostalAddress`, `WalletContactRequirements`, `PaymentMethodFormValidityChangeEvent`, `CardBrand`, `PaymentMethodFormCardBrandChangeEvent`, `PaymentMethodFormPostalCodeChangeEvent`, `PaymentMethodFormDefaultValues`, `PaymentMethodFormField`, plus the per-form `*Options` and `*Controller` types. For OpenAPI schema types, import `components` from `@amos.com/node`. Copy `PAYMENT_IFRAME_SANDBOX` or `WALLET_IFRAME_SANDBOX` onto a hand-built iframe before setting `src`.

## Notes and potential gotchas

- **`iframe` argument**: every messaging helper (`validateForm`, `confirmPayment`, `confirmSetup`, `resetForm`, `focusField`, `updateDefaultValues`) accepts the `iframe` element directly. With the mount helpers, use `controller.iframe`.
- **`confirmPayment` / `confirmSetup` are not settlement proof**: `{ status: "succeeded" }` means authorization succeeded (capture may still finish asynchronously). Verify payment or setup success on your backend via webhooks. Recoverable field errors stay in the iframe; a processor decline still resolves `{ status: "failed" }`. Declined confirms include the intent so you can read `state` without a follow-up GET. If the iframe never answers, the Promise resolves `{ status: "failed", error: "timeout" }` after 15 seconds (`CONFIRM_TIMEOUT_MS`, `isConfirmTimeout`) — that is uncertain, not a decline; do not retry as a new payment. `{ status: "failed", error: "token_expired" }` (`isConfirmTokenExpired`) is the opposite case: the embed token expired before the confirm, nothing was charged or saved, and confirming again with a new token is safe. Embeds that predate it resolve a bare `{ status: "failed" }` instead.
- **Same components for payment vs setup intents**: `mountAmosCreditCardPaymentMethodForm` and `mountAmosBankAccountPaymentMethodForm` support both payment intents and setup intents. The flow differs only by which server call you make and which confirmation function you use (`confirmPayment` vs `confirmSetup`). Wallet buttons choose at mount: `amount` + `onConfirm`, or `setup` + `onSetup`.
- **Amount format**: for `mountAmosGooglePayButton` and `mountAmosApplePayButton`, `amount` is a major-currency decimal string (e.g. `"50.00"` for $50.00). For `components["schemas"]["CreatePaymentIntentInput"]` on the server (card/bank create, and the object the wallet iframe sends to `onConfirm`), `amount` is a number in cents (e.g. `5000`).
- **Embed host / CSP**: `getEmbedOrigin` loads iframes from `https://js.amos.com` (production) and `https://js-sandbox.amos.com` (sandbox). Parent pages that pin CSP must allow `frame-src https://js.amos.com https://js-sandbox.amos.com` (and `Permissions-Policy payment=` for those origins) **before** upgrading this package. Older SDK versions still load `embed.amos.com` / `embed-sandbox.amos.com`.
- **Iframe handshake**: iframe URLs include canonical search params so the embed does not 307. When the host page URL contains `amosDebug=1`, that flag is copied onto the iframe URL. If the document loads but never posts `IFRAME_READY`, the SDK rewrites `src` once with `amosReload`. If there is still no `IFRAME_READY` 15 seconds after mount, card, bank, Google Pay and Apple Pay mounts call `onLoadError` once. Appearance is applied after handshake. The iframe stays at opacity 1 under an opaque skeleton, with an explicit pixel width and height, until `UPDATED_APPEARANCE`, or for 1.5s after the postMessage handshake starts (`IFRAME_READY`) if appearance never acks. Embed messages match on origin plus `iframeName` when `contentWindow` identity changes.
- **Iframe sandbox**: mount helpers set `sandbox` before `src`. Card and bank frames use `PAYMENT_IFRAME_SANDBOX` (`allow-forms allow-same-origin allow-scripts`). Wallet frames use `WALLET_IFRAME_SANDBOX`, which also allows the payment-sheet popup (`allow-popups allow-popups-to-escape-sandbox`), and set `allow="payment"`. Hand-built iframes should copy the same attribute. Top-level navigation stays blocked.
- **Plaid Embedded Link (ACH verification)**: load `cdn.plaid.com` from the **parent** document (see CSP on `mountAmosBankAccountPaymentMethodForm`). Merchants do not proxy Pay API; the bank iframe mints link tokens. Pass `requireAchVerification: true` when the host wants Plaid, or `intent: "setup"` to always show it, unless the render token disables verification. `update({ requireAchVerification })` hides or shows the existing Embedded handler — it does not reload Institution Search. Confirm still goes through the bank iframe so Amos can attach `plaid` to the payment method. While Link loads, the SDK shows a 350px pulse skeleton until `onLoad` (1.5s fallback) — do not overlay a host loader. After success the same slot is a connected-account row (institution name, mask, outline Disconnect) styled with existing `themeVariables`. Disconnect shows Institution Search again.
- **Apple Pay waiting overlay**: on browsers where Apple's QR handoff opens in a popup (non-Safari), `mountAmosApplePayButton` shows a fixed full-viewport overlay on the host page. **Cancel payment** is available until the buyer authorizes; after that the overlay shows **Completing your payment…** with no Cancel, then hides when `onConfirm` settles. Avoid stacking other fixed UI above it.
- **Browser-only**: the mount and messaging helpers require `window` and the DOM. They are not safe to call during server-side rendering — call them from client-side code only (for example, inside a `useEffect`-like hook in your framework of choice).

---

**Full product docs:** [docs.amos.com](https://docs.amos.com)
