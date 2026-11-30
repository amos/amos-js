import { embedIframeSearchParams } from "./embed-src";
import { isMessageFromEmbedIframe } from "./iframe-message";
import { getEmbedOrigin } from "./jwt";
import { post as postToIframe } from "./messaging";
import { openPlaidPopupLink, plaidAccountIdFromMetadata } from "./plaid";
import type {
  Message,
  OnboardingAppearance,
  OnboardingCreateApplicationInput,
  OnboardingCreateApplicationResult,
  OnboardingOrganization,
  OnboardingStateEvent,
  OnboardingSubmittedEvent,
} from "./types";

/**
 * What the onboarding form needs from the host page. The mount options are
 * these plus the render token.
 */
export type OnboardingUiOptions = {
  /**
   * The legal entity application to fill in. Omit it (or pass `null`) to
   * start a new one: the form opens on its start screen, then calls
   * `createApplication`.
   */
  applicationId?: string | null;
  /**
   * Theme variables, fonts and per-part rules, as on the payment forms,
   * plus the parts only this form has (`.Button--primary`, `.Notice`,
   * `.PickerItem`, …). Update it with `update({ appearance })`.
   */
  appearance?: OnboardingAppearance;
  /**
   * Mint an embed token for the application with your server's
   * `POST /legal_entity_applications/:id/embed_token`. Called before each
   * call the iframe makes, because the token expires within seconds.
   */
  getEmbedToken: (applicationId: string) => Promise<string>;
  /**
   * Create the application with your server's
   * `POST /legal_entity_applications`, using `application` as the body: the
   * legal name and entity type from the start screen. Required when there
   * is no `applicationId`. Resolve with the API's 422 `errors` to show them
   * on the form. `organization` is what the applicant chose there (name,
   * organization type, category), for your own records; it is `undefined`
   * for a government agency.
   */
  createApplication?: (
    application: OnboardingCreateApplicationInput,
    organization?: OnboardingOrganization,
  ) => Promise<OnboardingCreateApplicationResult>;
  /** Called once `createApplication` returns an id. Save it to resume later. */
  onApplicationCreated?: (event: { applicationId: string }) => void;
  /**
   * Called after every read and save with the application's state, the
   * screen shown, and the requirements still open. Holds no field values.
   */
  onStateChange?: (event: OnboardingStateEvent) => void;
  /** Called when the applicant submits or resubmits. Verify with the webhook. */
  onSubmitted?: (event: OnboardingSubmittedEvent) => void;
};

type OnboardingSession = { refresh: () => void };

const sessions = new WeakMap<HTMLIFrameElement, OnboardingSession>();

/**
 * The form's address. Not part of the public API: an iframe built from it
 * alone cannot work, because the form asks this module for its tokens.
 */
export function getOnboardingFormSrc(renderToken: string): string {
  const params = embedIframeSearchParams({ token: renderToken });
  return `${getEmbedOrigin(renderToken)}/iframe/onboarding?${params.toString()}`;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Host-page half of the onboarding form. The iframe owns every field and
 * calls `/embed/legal_entity_applications/…` itself. This side answers its
 * requests for embed tokens, before an application exists asks the platform
 * to create one, and opens Plaid Link when the form needs it (a payout bank
 * account, a principal's identity), since Link cannot run inside the iframe.
 */
export function attachOnboardingUi({
  iframe,
  options,
}: {
  iframe: HTMLIFrameElement;
  options: OnboardingUiOptions;
}): {
  update: (patch: Partial<Omit<OnboardingUiOptions, "applicationId">>) => void;
  refresh: () => void;
  destroy: () => void;
} {
  const current = { ...options };
  let applicationId = options.applicationId ?? null;
  let applicationSent = false;
  let loaded = false;
  let readyBeforeLoad = false;
  let creating: Promise<OnboardingCreateApplicationResult> | undefined;

  function post(message: Message): void {
    postToIframe(iframe, message);
  }

  function sendApplication(): void {
    applicationSent = true;
    post({ type: "ONBOARDING_APPLICATION", applicationId });
  }

  /** Answer an `ONBOARDING_TOKEN_REQUEST`, even when minting fails. */
  async function provideToken(
    requestId: string,
    forApplicationId: string,
  ): Promise<void> {
    const reply = {
      type: "ONBOARDING_TOKEN",
      applicationId: forApplicationId,
      requestId,
    } as const;
    try {
      const token = await current.getEmbedToken(forApplicationId);
      post(
        token
          ? { ...reply, token }
          : { ...reply, error: "Could not mint an embed token." },
      );
    } catch (error) {
      post({
        ...reply,
        error: errorText(error, "Could not mint an embed token."),
      });
    }
  }

  async function create(
    requestId: string,
    application: OnboardingCreateApplicationInput,
    organization: OnboardingOrganization | undefined,
  ): Promise<void> {
    const reply = { type: "ONBOARDING_CREATED", requestId } as const;
    // A second request for the same form (a double click, a retry after a
    // lost reply) gets the application the first one made.
    if (applicationId) {
      post({ ...reply, applicationId });
      return;
    }
    if (!current.createApplication) {
      post({
        ...reply,
        error: "This page can't start an application. Ask the platform to.",
      });
      return;
    }
    try {
      creating ??= current.createApplication(application, organization);
      const result = await creating;
      if ("applicationId" in result && result.applicationId) {
        // Overlapping requests share one creation and each lands here; the
        // platform hears about the application once.
        if (!applicationId) {
          applicationId = result.applicationId;
          current.onApplicationCreated?.({ applicationId });
        }
        post({ ...reply, applicationId });
      } else if ("errors" in result) {
        post({ ...reply, errors: result.errors });
      } else {
        post({ ...reply, error: "Could not start the application." });
      }
    } catch (error) {
      post({
        ...reply,
        error: errorText(error, "Could not start the application."),
      });
    } finally {
      creating = undefined;
    }
  }

  /** Destroys the Link session on screen, if there is one. */
  let closePlaid: (() => void) | undefined;

  /**
   * Open Plaid Link for the form: the iframe made the link token, and gets
   * back what Link answered. One session at a time; a new request replaces
   * the last.
   */
  async function openPlaid(
    requestId: string,
    linkToken: string,
  ): Promise<void> {
    const reply = { type: "ONBOARDING_PLAID_RESULT", requestId } as const;
    closePlaid?.();
    closePlaid = undefined;
    post({ ...reply, status: "opened" });
    try {
      const close = await openPlaidPopupLink({
        token: linkToken,
        onSuccess: (publicToken, metadata) => {
          const account = metadata.account ?? metadata.accounts?.[0];
          const accountId = plaidAccountIdFromMetadata(metadata);
          const institutionName = metadata.institution?.name;
          post({
            ...reply,
            status: "success",
            publicToken: publicToken ?? "",
            ...(metadata.link_session_id
              ? { linkSessionId: metadata.link_session_id }
              : {}),
            ...(accountId ? { accountId } : {}),
            ...(institutionName ? { institutionName } : {}),
            ...(account?.mask ? { mask: account.mask } : {}),
          });
        },
        onExit: () => post({ ...reply, status: "exit" }),
      });
      closePlaid = close;
    } catch (error) {
      post({
        ...reply,
        status: "error",
        error: errorText(error, "Could not open Plaid."),
      });
    }
  }

  function handleMessage(event: MessageEvent<Message>): void {
    if (!isMessageFromEmbedIframe(event, iframe)) {
      return;
    }
    const data = event.data;
    switch (data.type) {
      case "IFRAME_READY":
        if (!loaded) {
          readyBeforeLoad = true;
        }
        if (!applicationSent) {
          sendApplication();
        }
        return;
      case "ONBOARDING_TOKEN_REQUEST":
        if (data.applicationId === applicationId) {
          void provideToken(data.requestId, data.applicationId);
        }
        return;
      case "ONBOARDING_CREATE_REQUEST":
        void create(data.requestId, data.application, data.organization);
        return;
      case "ONBOARDING_STATE":
        current.onStateChange?.({
          applicationId: data.applicationId,
          applicationState: data.applicationState,
          step: data.step,
          openRequirements: data.openRequirements,
        });
        return;
      case "ONBOARDING_SUBMITTED":
        current.onSubmitted?.({
          applicationId: data.applicationId,
          applicationState: data.applicationState,
        });
        return;
      case "ONBOARDING_PLAID_OPEN":
        void openPlaid(data.requestId, data.linkToken);
        return;
      case "ONBOARDING_SCROLL_INTO_VIEW":
        if (iframe.getBoundingClientRect().top < 0) {
          iframe.scrollIntoView({ block: "start", behavior: "smooth" });
        }
        return;
      default:
        return;
    }
  }

  /**
   * A reloaded iframe forgets the application; send it on the next handshake.
   *
   * The form's script can announce itself before its own document's `load`
   * event, and keeps announcing until it is acknowledged. That first `load`
   * is not a reload: treating it as one would send the application a second
   * time, and the form would read everything twice.
   */
  function handleLoad(): void {
    const firstLoad = !loaded;
    loaded = true;
    if (firstLoad && readyBeforeLoad) {
      return;
    }
    applicationSent = false;
  }

  window.addEventListener("message", handleMessage);
  iframe.addEventListener("load", handleLoad);
  sessions.set(iframe, { refresh: sendApplication });

  return {
    update(patch) {
      Object.assign(current, patch);
    },
    refresh() {
      sendApplication();
    },
    destroy() {
      closePlaid?.();
      closePlaid = undefined;
      window.removeEventListener("message", handleMessage);
      iframe.removeEventListener("load", handleLoad);
      sessions.delete(iframe);
    },
  };
}

/**
 * Read the application again and show where it stands, e.g. after your
 * server gets a `legal_entity_application.*` webhook. No-op if the form is
 * not mounted.
 */
export function refreshOnboarding({
  iframe,
}: {
  iframe: HTMLIFrameElement | null | undefined;
}): void {
  if (iframe) {
    sessions.get(iframe)?.refresh();
  }
}
