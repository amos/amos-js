---
"@amos.com/amos-js": minor
---

Save an Apple Pay or Google Pay card without charging it.

- `mountAmosGooglePayButton` and `mountAmosApplePayButton` (and `attachGooglePayButtonListeners` / `attachApplePayButtonListeners`) take `setup` and `onSetup` in place of `amount` and `onConfirm`. The sheet shows no final amount. `onSetup({ customerCreateAttributes, confirmSetup })` is where you create a setup intent on your server and `return confirmSetup(token)`.
- Google Pay: `setup: true`. The sheet only offers cards saved to the payer's Google Account, because a card that exists only on a device can't be charged again later.
- Apple Pay: `setup: { paymentDescription, managementURL }` (`ApplePaySetupOptions`). Apple requires both: the description is shown in the sheet, and the `https` management URL is where the payer updates or removes the saved payment method. Needs iOS 16 or macOS 13; the button does not appear on older devices.
- `Message` gains `CREATE_SETUP_INTENT`, and `UPDATE_GOOGLE_PAY_BUTTON` / `UPDATE_APPLE_PAY_BUTTON` gain an optional `setup`. `updateGooglePayButton` and `updateApplePayButton` accept `setup`.

Buttons mounted with `amount` and `onConfirm` are unchanged.

A button that saves the card never confirms a payment. An embed that predates wallet setup ignores `setup` and opens a payment sheet; the SDK drops what that sheet authorizes, so the button does nothing useful until the embed is updated.
