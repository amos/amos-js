---
"@amos.com/amos-js": minor
---

Onboarding form fixes, and one export removed.

- **Breaking:** `getOnboardingFormSrc` is no longer exported. An iframe built from that address could not work, because the form asks the SDK for its tokens; use `mountAmosOnboarding`.
- `onApplicationCreated` is called once when two create requests overlap, not once per request.
- The application is sent to the form once when the form is ready before its `load` event, so it is no longer read twice on some loads.
- The loading skeleton no longer shows an EIN field, which the start screen does not have.
