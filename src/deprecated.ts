/**
 * Internals that the package root exported before there was an
 * `@amos.com/amos-js/internal` entry. Each is re-exported under its old name
 * so existing imports keep working, and marked deprecated so editors flag
 * them. Delete this file in the next breaking release.
 */

import * as appearanceDefaults from "./appearance-defaults";
import * as formSkeleton from "./form-skeleton";
import * as iframeMessage from "./iframe-message";
import * as messaging from "./messaging";
import * as mount from "./mount";
import * as plaid from "./plaid";

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const DEFAULT_FONT_CSS_SRC = appearanceDefaults.DEFAULT_FONT_CSS_SRC;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const DEFAULT_FONT_FAMILY = appearanceDefaults.DEFAULT_FONT_FAMILY;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const DEFAULT_FONTS = appearanceDefaults.DEFAULT_FONTS;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const SYSTEM_FONT_FAMILY = appearanceDefaults.SYSTEM_FONT_FAMILY;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const createPaymentMethodFormSkeleton =
  formSkeleton.createPaymentMethodFormSkeleton;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const createWalletButtonSkeleton =
  formSkeleton.createWalletButtonSkeleton;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const ensureSkeletonStyles = formSkeleton.ensureSkeletonStyles;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const resolveWalletButtonSkeletonBorderRadius =
  formSkeleton.resolveWalletButtonSkeletonBorderRadius;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const SKELETON_STYLES = formSkeleton.SKELETON_STYLES;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const skeletonRulesToCss = formSkeleton.skeletonRulesToCss;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type PaymentMethodFormSkeleton = formSkeleton.PaymentMethodFormSkeleton;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type PaymentMethodFormSkeletonKind =
  formSkeleton.PaymentMethodFormSkeletonKind;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type PaymentMethodFormSkeletonOptions =
  formSkeleton.PaymentMethodFormSkeletonOptions;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type WalletButtonSkeleton = formSkeleton.WalletButtonSkeleton;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type WalletButtonSkeletonOptions =
  formSkeleton.WalletButtonSkeletonOptions;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const iframeNameFromMessage = iframeMessage.iframeNameFromMessage;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const sendParentReadyMessage = messaging.sendParentReadyMessage;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const SKELETON_REVEAL_TIMEOUT_MS = mount.SKELETON_REVEAL_TIMEOUT_MS;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const isPendingBankVerificationStatus =
  plaid.isPendingBankVerificationStatus;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const linkedBankLabelFromMetadata = plaid.linkedBankLabelFromMetadata;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const loadPlaidScript = plaid.loadPlaidScript;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const majorAmountToMinorUnits = plaid.majorAmountToMinorUnits;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const mountPlaidEmbeddedLink = plaid.mountPlaidEmbeddedLink;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const PENDING_BANK_VERIFICATION_STATUSES =
  plaid.PENDING_BANK_VERIFICATION_STATUSES;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const plaidLinkOutcome = plaid.plaidLinkOutcome;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export const plaidVerificationStatusFromMetadata =
  plaid.plaidVerificationStatusFromMetadata;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type MountPlaidEmbeddedLinkInput = plaid.MountPlaidEmbeddedLinkInput;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type PendingBankVerificationStatus = plaid.PendingBankVerificationStatus;

/**
 * @deprecated Internal to the SDK. Still exported here for now; it moves to
 * `@amos.com/amos-js/internal` and leaves the package root in the next
 * breaking release.
 */
export type PlaidLinkOutcome = plaid.PlaidLinkOutcome;
