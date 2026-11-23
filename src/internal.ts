/**
 * `@amos.com/amos-js/internal`: the SDK's own building blocks, for Amos
 * packages (`@amos.com/react-amos-js`, the embed app) that are released with
 * it. Not covered by semver; integrators should import from the package root.
 */

export {
  DEFAULT_FONT_CSS_SRC,
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONTS,
  SYSTEM_FONT_FAMILY,
} from "./appearance-defaults";
export type {
  PaymentMethodFormSkeleton,
  PaymentMethodFormSkeletonKind,
  PaymentMethodFormSkeletonOptions,
  WalletButtonSkeleton,
  WalletButtonSkeletonOptions,
} from "./form-skeleton";
export {
  createPaymentMethodFormSkeleton,
  createWalletButtonSkeleton,
  ensureSkeletonStyles,
  resolveWalletButtonSkeletonBorderRadius,
  SKELETON_STYLES,
  skeletonRulesToCss,
} from "./form-skeleton";
export {
  iframeNameFromMessage,
  isMessageFromEmbedIframe,
} from "./iframe-message";
export { sendParentReadyMessage } from "./messaging";
export { SKELETON_REVEAL_TIMEOUT_MS } from "./mount";
export type {
  MountPlaidEmbeddedLinkInput,
  OpenPlaidPopupLinkInput,
  PendingBankVerificationStatus,
  PlaidLinkOnSuccessMetadata,
  PlaidLinkOutcome,
} from "./plaid";
export {
  isPendingBankVerificationStatus,
  linkedBankLabelFromMetadata,
  loadPlaidScript,
  majorAmountToMinorUnits,
  mountPlaidEmbeddedLink,
  openPlaidPopupLink,
  PENDING_BANK_VERIFICATION_STATUSES,
  plaidAccountIdFromMetadata,
  plaidLinkOutcome,
  plaidVerificationStatusFromMetadata,
} from "./plaid";
export type { Message } from "./types";
export { CONFIRM_TIMEOUT_ERROR, createMessage } from "./types";
