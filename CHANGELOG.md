# @amos.com/amos-js

## 0.20.0

### Minor Changes

- Tell the host page when a confirm failed because the embed token expired.
  
  - `confirmPayment`, `confirmSetup` and `confirmBitcoinPayment` can resolve `{ status: "failed", error: "token_expired" }`. The customer took longer to pay than the embed token lasts, and the API refused it. Nothing was charged or saved.
  - `isConfirmTokenExpired(result)` detects it. Get a new embed token from your server and confirm again. This is the opposite of a `timeout`, which is uncertain and must not be retried as a new payment.
  - New exports: `CONFIRM_TOKEN_EXPIRED_ERROR`, `ConfirmTokenExpiredError`, `ConfirmTokenExpiredResult`, `isConfirmTokenExpired`.
  
  Embeds that predate it post a bare `{ status: "failed" }` for an expired token, as before, so nothing changes until the embed sends the new error.

## 0.19.0

### Minor Changes

- Tell the host page when payment fields never load.
  
  - Card, bank, Google Pay and Apple Pay mounts (and `attachPaymentMethodFormListeners`, `attachGooglePayButtonListeners`, `attachApplePayButtonListeners`) take `onLoadError(event)`. It is called once if the iframe has not posted `IFRAME_READY` within `IFRAME_LOAD_TIMEOUT_MS` (15 seconds) of mount.
  - `event` is `IframeLoadErrorEvent`: `{ reason: "timeout", loaded, reloaded, elapsedMs, origin }`. `loaded: false` means the iframe request never finished; `loaded: true` means something other than the embed loaded, such as a block page.
  
  When the iframe's origin is blocked on the device or network (iOS Content & Privacy Restrictions, a work firewall, a content blocker), the embed's own error reporting never runs, so only the host page can see the failure. Report it from there and tell the customer the payment fields could not load.
  
  Mounts without `onLoadError` are unchanged. The one-time `amosReload` retry still happens first.

## 0.18.0

### Minor Changes

- Wallet setup sheets can show what you will charge, and the Apple Pay overlay no longer says "payment" when nothing is charged.
  
  - `setup` takes an optional `recurring` charge (`WalletRecurringCharge`: `amount`, `intervalUnit`, `intervalCount`), so the sheet shows it instead of $0.00. Apple Pay: `setup: { paymentDescription, managementURL, recurring }`; Apple lists it as a recurring payment with its interval. Google Pay: `setup: { recurring }` (new `GooglePaySetupOptions`) as well as `setup: true`; Google shows the amount as an estimated total, with no interval. It only changes what the sheet shows: nothing is charged and nothing is scheduled. Embeds that predate it ignore it and show $0.00.
  - `UPDATE_GOOGLE_PAY_BUTTON.setup` and `updateGooglePayButton({ setup })` accept `GooglePaySetupOptions` as well as `true`.
  - The Apple Pay waiting overlay follows the button. A button that saves the card says "Finish saving your card in the open Apple Pay window…", "Cancel" and "Saving your card…". A button that charges keeps the payment copy.
  - README: `update()` compares values before posting, so passing an unchanged value, even as a new object, sends nothing to the iframe.

## 0.17.0

### Minor Changes

- 78f04ec: Save an Apple Pay or Google Pay card without charging it.
  
  - `mountAmosGooglePayButton` and `mountAmosApplePayButton` (and `attachGooglePayButtonListeners` / `attachApplePayButtonListeners`) take `setup` and `onSetup` in place of `amount` and `onConfirm`. The sheet shows no final amount. `onSetup({ customerCreateAttributes, confirmSetup })` is where you create a setup intent on your server and `return confirmSetup(token)`.
  - Google Pay: `setup: true`. The sheet only offers cards saved to the payer's Google Account, because a card that exists only on a device can't be charged again later.
  - Apple Pay: `setup: { paymentDescription, managementURL }` (`ApplePaySetupOptions`). Apple requires both: the description is shown in the sheet, and the `https` management URL is where the payer updates or removes the saved payment method. Needs iOS 16 or macOS 13; the button does not appear on older devices.
  - `Message` gains `CREATE_SETUP_INTENT`, and `UPDATE_GOOGLE_PAY_BUTTON` / `UPDATE_APPLE_PAY_BUTTON` gain an optional `setup`. `updateGooglePayButton` and `updateApplePayButton` accept `setup`.
  
  Buttons mounted with `amount` and `onConfirm` are unchanged.
  
  A button that saves the card never confirms a payment. An embed that predates wallet setup ignores `setup` and opens a payment sheet; the SDK drops what that sheet authorizes, so the button does nothing useful until the embed is updated.

## 0.16.0

### Minor Changes

- Bitcoin checkout.
  
  - `mountAmosBitcoinCheckout(container, { renderToken })` mounts an iframe that shows a QR code the payer scans with a bitcoin wallet.
  - `confirmBitcoinPayment({ iframe, token })` starts the checkout and resolves when the payment arrives (`succeeded`), when the QR code expires unpaid (`failed` with `error: "expired"`), or when the checkout could not start (`failed`). Unlike `confirmPayment`, it stays pending while the payer pays, which can take minutes.
  - `onCheckoutStarted({ expiresAt })` is called when the QR code is on screen.
  - `attachBitcoinCheckoutListeners`, `getBitcoinCheckoutSrc` and `getBitcoinCheckoutInitialHeight` are the building blocks for rendering the iframe yourself.
  - `isConfirmTimeout` also accepts a `ConfirmBitcoinPaymentResult`.
  
  The bitcoin iframe is not available in every environment yet. Until it is, the mounted frame does not load.

## 0.15.0

### Minor Changes

- 9ced7c3: Onboarding form fixes, and one export removed.
  
  - **Breaking:** `getOnboardingFormSrc` is no longer exported. An iframe built from that address could not work, because the form asks the SDK for its tokens; use `mountAmosOnboarding`.
  - `onApplicationCreated` is called once when two create requests overlap, not once per request.
  - The application is sent to the form once when the form is ready before its `load` event, so it is no longer read twice on some loads.
  - The loading skeleton no longer shows an EIN field, which the start screen does not have.

## 0.14.1

### Patch Changes

- Fixes
  
  - `decodeJwt` (and so `getEmbedOrigin` and every mount function) now reads base64url tokens correctly. A token whose payload encoded to `-` or `_`, or held a non-ASCII claim, used to throw or decode as garbled text.
  - `validateForm` only accepts the answer from its own iframe, like the other requests.
  - A `rules` key that is not a rule property (for example `constructor`) is ignored by the host-page skeleton.
  
  Fewer messages to the iframe
  
  - `update({ appearance })` and `update({ defaultValues })` are skipped when the value equals the last one sent. Re-rendering a host component with the same values no longer makes the form reload its fonts or overwrite fields the customer already edited. If you relied on re-sending identical `defaultValues` to reset a field, call `resetForm` instead. Everything is sent again whenever the iframe reloads.
  - The Apple Pay and Google Pay buttons push the amount, merchant name and button options only when they change.
  
  Bank form: instant verification only
  
  - The bank account payment method form no longer keeps a Plaid micro-deposit verification pending. Amos only issues instant-verification Link sessions for this form, so that path could not be reached. A bank that Plaid returns as pending, failed or expired now shows "This bank account could not be verified" and lets the customer connect another one.
  - Deprecated, and ignored: the `plaidVerificationId` option. Deprecated, and never set: `bankVerification` on `onValidityChange`. Deprecated types: `BankVerificationState`, `BankVerificationStatus`, `BankVerificationConfirmError`, `PlaidConfirmCredentials`, `BANK_VERIFICATION_CONFIRM_ERRORS`, `isBankVerificationConfirmError`. They will be removed in the next breaking release. `mountAmosExternalBankAccountForm` is unchanged and still supports micro-deposits.
  
  Deprecations
  
  - These internals are still exported from the package root but are deprecated there, and will leave it in the next breaking release: the font constants (`DEFAULT_FONTS`, `DEFAULT_FONT_CSS_SRC`, `DEFAULT_FONT_FAMILY`, `SYSTEM_FONT_FAMILY`), the skeleton builders (`createPaymentMethodFormSkeleton`, `createWalletButtonSkeleton`, `ensureSkeletonStyles`, `resolveWalletButtonSkeletonBorderRadius`, `SKELETON_STYLES`, `skeletonRulesToCss`, `SKELETON_REVEAL_TIMEOUT_MS` and their types), `sendParentReadyMessage`, `iframeNameFromMessage`, and the Plaid plumbing (`loadPlaidScript`, `mountPlaidEmbeddedLink`, `linkedBankLabelFromMetadata`, `majorAmountToMinorUnits`, `plaidLinkOutcome`, `plaidVerificationStatusFromMetadata`, `isPendingBankVerificationStatus`, `PENDING_BANK_VERIFICATION_STATUSES` and their types).
  - Adds the `@amos.com/amos-js/internal` entry, which Amos's own packages use for those building blocks. It is not covered by semver.
  
  Additions
  
  - `THEME_VARIABLES` and `ONBOARDING_THEME_VARIABLES`: the theme variable names as arrays. `ThemeVariable` and `OnboardingThemeVariable` are derived from them.
  - The package is marked `"sideEffects": false`.
  
  Behaviour note (every SDK version)
  
  - The Amos iframe no longer links a `fonts[].cssSrc` stylesheet. It fetches it and uses only its `@font-face` rules; `@import` and all other rules are ignored. The stylesheet's host must send `Access-Control-Allow-Origin` (Google Fonts does), otherwise the form keeps its fallback font. This is a change in the iframe, so it applies to every SDK version, not only this release.

## 0.14.0

### Minor Changes

- `mountAmosOnboarding`: `appearance` is now an `OnboardingAppearance`, the payment forms' appearance API with the application form's own parts. `rules` takes every `AppearanceRuleSelector` plus `.Heading`, `.SectionTitle`, `.Hint`, `.Button` (with `:hover`, `:focus`, `:disabled`, and the `--primary`, `--secondary` and `--ghost` variants), `.Link`, `.Block`, `.PickerItem` (and `--selected`), `.Checkbox` (and `--checked`), `.CheckboxLabel`, `.Notice` (and `--error`, `--warning`, `--success`) and `.Badge`. `themeVariables` gains `--success` and `--warning` for status colors. The form's fields, labels and errors now follow `--input-font-size`, `--input-padding`, `--input-border-width`, `--input-shadow`, `--label-font-size`, `--error-font-size` and the `.Label` / `.Error` rules like the payment forms do. An `Appearance` is still accepted; there is no `labels` (labels are always above the field). Adds the `OnboardingAppearance`, `OnboardingAppearanceRuleSelector` and `OnboardingThemeVariable` types.

## 0.13.5

### Patch Changes

- Add Plaid

## 0.13.4

### Patch Changes

- Refactor

## 0.13.3

### Patch Changes

- `mountAmosOnboarding`: the survey step's answers are now saved to the application on Amos (`application_survey`) like every other step, so the form no longer hands them to your page. Removes `onSurveyCompleted`, the `ONBOARDING_SURVEY` message and the `OnboardingSurvey`, `OnboardingSurveyChannel` and `OnboardingSurveyEvent` types; read the answers with the API instead. `OnboardingOrganization` drops `religiousAffiliation`, which was always `null` (the question moved to the survey). The `survey` step itself is unchanged.

## 0.13.2

### Patch Changes

- `mountAmosOnboarding`: a new application opens on a start screen (legal name, DBA, organization type and sub-category), and a survey step comes before review. `createApplication` now receives only `legal_name` plus the `entity_type` and `ownership_type` the organization type implies, so the EIN no longer passes through your page, and a second argument, `organization`, with what the applicant chose. `onSurveyCompleted` receives the survey's answers, which Amos does not store. `OnboardingStep` gains `start` and `survey`; adds the `OnboardingOrganization`, `OnboardingOrganizationType`, `OnboardingSurvey`, `OnboardingSurveyChannel` and `OnboardingSurveyEvent` types.

## 0.13.1

### Patch Changes

- Add `mountAmosOnboarding`, the whole legal entity application in one iframe. The iframe calls `/embed/legal_entity_applications/…` with a fresh embed token from `getEmbedToken` before each request. Without an `applicationId` it collects the first step and asks `createApplication` to create the application on your server. `refreshOnboarding` re-reads it. Requires `@amos.com/node` 0.1.80 or later for the application types.

## 0.13.0

### Minor Changes

- 45d2bb9: `mountAmosExternalBankAccountForm` requires `getEmbedToken(intentId)`. The
  iframe now reads the intent and mints its Plaid Link token with an embed token
  instead of its own API key, which only worked for an intent in that key's
  organization. It asks for one before each call over
  `EXTERNAL_BANK_ACCOUNT_TOKEN_REQUEST`, and the SDK answers with
  `EXTERNAL_BANK_ACCOUNT_TOKEN`, carrying the token or the error from minting it.

## 0.12.2

### Patch Changes

- b554a30: Keep a Plaid micro-deposit handoff pending until the bank account is verified, and resume it with `plaidVerificationId`.

## 0.12.1

### Patch Changes

- Add `mountAmosExternalBankAccountForm` and `confirmExternalBankAccountIntent` for linking a bank account to pay out to through an external bank account intent. The SDK runs Plaid Link on the host page (Embedded Institution Search for a first link, Link's overlay for micro-deposit codes), combines it with the iframe's account holder fields into one `onValidityChange`, and manages the confirm idempotency key so a retry after a timeout never links twice.

## 0.12.0

### Minor Changes

- 404c0e4: Add the external bank account intent primitives.
  
  `openPlaidPopupLink()` opens a regular (popup) Link session. This is the only
  kind of session Plaid allows for an `update` link token — Embedded Institution
  Search cannot resume an existing connection — so the mode now has to be chosen
  rather than assumed. It rejects when the Link script loads without
  `Plaid.create` instead of reporting a session that never opened.
  
  The `Message` union gains `EXTERNAL_BANK_ACCOUNT_INTENT`,
  `CONFIRM_EXTERNAL_BANK_ACCOUNT_INTENT`, `EXTERNAL_BANK_ACCOUNT_STATE`,
  `EXTERNAL_BANK_ACCOUNT_LINK_TOKEN` and `EXTERNAL_BANK_ACCOUNT_INTENT_RESULT`,
  plus `ExternalBankAccountScreen` and `ExternalBankAccountConfirmResult`, so
  the host page and the iframe share one definition of the flow. The host sends
  only the intent id to load; the iframe reads the intent and posts its screen.
  Confirm requires an `idempotencyKey`. `requires_verification` is a waiting
  outcome, not a decline, and a timeout can be retried with the same key.
  
  Nothing mounts these yet; the host-side component comes next.

## 0.11.33

### Patch Changes

- Replace defaultValues name with the field it fills

## 0.11.32

### Patch Changes

- d63eb19: Name payment iframes with their title instead of role="presentation"

## 0.11.31

### Patch Changes

- Hide skeleton after handshake starts

## 0.11.30

### Patch Changes

- Add sandbox, async, width & height attributes. Add preload.

## 0.11.29

### Patch Changes

- Add debug overlay

## 0.11.28

### Patch Changes

- Keep iframe opacity at 1 (under skeleton)

## 0.11.27

### Patch Changes

- Hide the payment iframe at opacity 0, at its default pixel height, while the skeleton shows, and reveal it 1.5s after mount if appearance never acks.

## 0.11.26

### Patch Changes

- Update @amos.com/node

## 0.11.25

### Patch Changes

- Redesign Plaid disconnect state

## 0.11.24

### Patch Changes

- Add onPostalCodeChange so hosts can react when the customer commits or clears a billing postal code, without events for incomplete keystrokes or defaultValues writes.

## 0.11.23

### Patch Changes

- Keep the payment iframe visible under the skeleton overlay so WebKit runs its JS, and match embed messages by origin plus iframe name when WindowProxy identity disagrees.

## 0.11.22

### Patch Changes

- Update @amos.com/node

## 0.11.21

### Patch Changes

- Remove deprecated wallet contact fields

## 0.11.20

### Patch Changes

- Update README and types

## 0.11.19

### Patch Changes

- Wallet `onConfirm` receives `WalletCustomerCreateAttributes`. Name, email, and billing are always collected; `phoneRequired` / `shippingAddressRequired` default to false.

## 0.11.18

### Patch Changes

- Keep Plaid after requireAchVerification toggle

## 0.11.17

### Patch Changes

- Add Plaid skeleton

## 0.11.16

### Patch Changes

- Distinguish timeout from decline

## 0.11.15

### Patch Changes

- Autoreload, appearance font and rules

## 0.11.14

### Patch Changes

- Prevent 307s and force iframe reloading if needed

## 0.11.13

### Patch Changes

- Support older browsers

## 0.11.12

### Patch Changes

- Load payment iframes from `https://js.amos.com` (production) and `https://js-sandbox.amos.com` (sandbox). Add those origins to CSP `frame-src` and `Permissions-Policy payment=` before upgrading. Older SDK versions continue to use `embed.amos.com` / `embed-sandbox.amos.com`.

## 0.11.11

### Patch Changes

- Keep Apple Pay waiting until confirm

## 0.11.10

### Patch Changes

- Propagate escape key press

## 0.11.9

### Patch Changes

- Propagate form submit

## 0.11.8

### Patch Changes

- Bump @amos.com/node

## 0.11.7

### Patch Changes

- Bump @amos.com/node

## 0.11.6

### Patch Changes

- Populate and focus form fields

## 0.11.5

### Patch Changes

- Restore intent responses

## 0.11.4

### Patch Changes

- Use embedded Plaid

## 0.11.3

### Patch Changes

- Remove deprecated code

## 0.11.2

### Patch Changes

- Update dependencies

## 0.11.1

### Patch Changes

- Handle sync authorization

## 0.10.6

### Patch Changes

- Improve postMessage flow

## 0.10.5

### Patch Changes

- Revert debug

## 0.10.2

### Patch Changes

- Handle render token verification settings

## 0.10.1

### Patch Changes

- Require amount for bank account form

## 0.10.0

### Minor Changes

- Add onCardBrandChanged so hosts can react when the credit-card iframe detects Visa, Mastercard, Amex, Discover, Diners Club, or JCB.

## 0.9.18

### Patch Changes

- Support Plaid

## 0.9.17

### Patch Changes

- Add Google Pay/Apple Pay skeleton

## 0.9.16

### Patch Changes

- Improve comments

## 0.9.15

### Patch Changes

- Breaking API changes

## 0.9.14

### Patch Changes

- Add appearance variables

## 0.9.13

### Patch Changes

- Styling improvements

## 0.9.12

### Patch Changes

- Add form skeleton

## 0.9.11

### Patch Changes

- Add onValidityChange

## 0.9.10

### Patch Changes

- Forward props to Apple Pay and Google Pay

## 0.9.9

### Patch Changes

- Add appearance variables

## 0.9.8

### Patch Changes

- Add appearance variables

## 0.9.7

### Patch Changes

- Update amos-node

## 0.9.6

### Patch Changes

- Move @amos.com/node to peer dependency

## 0.9.5

### Patch Changes

- Add resetForm API. Restrict postMessage origin.

## 0.9.4

### Patch Changes

- Fix SVG

## 0.9.3

### Patch Changes

- Update amos-node

## 0.9.2

### Patch Changes

- Add `reason` on `status: "incomplete"` (`field_errors` | `validation_failed`) so hosts can distinguish recoverable iframe states.
- Ignore `postMessage` events from windows other than the mounted iframe (`event.source` check on card/bank and Google Pay listeners).
- Fix `ConfirmationResult` JSDoc to match the `incomplete` behavior.

## 0.8.1

### Patch Changes

- Update amos-node and other dependencies

## 0.9.0

### Minor Changes

- Replace confirmation success/failure callbacks and messages with a single `CONFIRMATION_RESULT` / `onResult` flow. Recoverable field validation stays in the iframe (`status: "incomplete"`); verify settlement via webhooks.

## 0.7.2

### Patch Changes

- Update amos-node

## 0.7.1

### Patch Changes

- Show Apple Pay overlay

## 0.7.0

### Minor Changes

- Drop Apple Pay iframe expand/collapse (`EXPAND_IFRAME` / `COLLAPSE_IFRAME`) and `UPDATE_NATIVE_APPLE_PAY_SESSION` / `hasNativeApplePaySession`. QR handoff uses Apple's popup (`renderApplePayCodeAs: "window"`).

### Patch Changes

- 764dbec: Refactor Apple Pay

## 0.6.1

### Patch Changes

- Detect native `ApplePaySession` on the parent (`UPDATE_NATIVE_APPLE_PAY_SESSION` / `hasNativeApplePaySession`) so the embed expands only for Chrome's in-iframe QR handoff.

## 0.6.0

### Minor Changes

- Keep Apple Pay button/session in the Amos embed iframe (Amos-only Apple domain registration). Expand the iframe to a full-viewport overlay on EXPAND_IFRAME so Chrome's QR handoff UI is not clipped; restore on COLLAPSE_IFRAME.

## 0.5.0

### Minor Changes

- Add mountAmosApplePayButton for Apple Pay express checkout

## 0.4.1

### Patch Changes

- Restrict `billingAddressRequirement` to `"country" | "full"` (removed `"postalCode"` and `"postalCodeAndCountry"`). Default is now `"country"`. Postal / ZIP is collected only for Canada, Puerto Rico, the United Kingdom, and the United States (labeled ZIP for US).

## 0.4.0

### Minor Changes

- Support billingAddressRequirement option

## 0.3.24

### Patch Changes

- Update amos-node

## 0.3.23

### Patch Changes

- Update amos-node

## 0.3.22

### Patch Changes

- Update amos-node

## 0.3.21

### Patch Changes

- Update amos-node

## 0.3.20

### Patch Changes

- Add input font size variable

## 0.3.19

### Patch Changes

- Update amos-node

## 0.3.18

### Patch Changes

- Update amos-node and clean up types

## 0.3.17

### Patch Changes

- Update amos-node

## 0.3.16

### Patch Changes

- Update amos-node

## 0.3.15

### Patch Changes

- Update amos-node

## 0.3.14

### Patch Changes

- Update amos-node

## 0.3.13

### Patch Changes

- Update amos-node

## 0.3.12

### Patch Changes

- 34ab73d: Bump @amos.com/node dependency.

## 0.3.11

### Patch Changes

- Fix build

## 0.3.10

### Patch Changes

- Fix build

## 0.3.9

### Patch Changes

- Update amos-node and dependencies

## 0.3.8

### Patch Changes

- Bump @amos.com/node dependency.

## 0.3.7

### Patch Changes

- Bump @amos.com/node dependency.

## 0.3.6

### Patch Changes

- Bump @amos.com/node dependency.

## 0.3.5

### Patch Changes

- Bump @amos.com/node dependency.

## 0.3.4

### Patch Changes

- Update amos-node

## 0.3.3

### Patch Changes

- Update amos-node

## 0.3.2

### Patch Changes

- Update amos-node

## 0.3.1

### Patch Changes

- Update README

## 0.3.0

### Minor Changes

- Support label placement config

## 0.2.0

### Minor Changes

- Add css variables for appearance API

## 0.1.2

### Patch Changes

- Update package.json

## 0.1.1

### Patch Changes

- Update README
