/**
 * Parent-side recovery when the embed document loads but never posts
 * `IFRAME_READY` (stale HTML naming a deleted entry chunk, HTML 404
 * body instead of JS, etc.).
 *
 * Clock starts on iframe `load` — not at mount — so a slow download is
 * not treated as a failed handshake. After load, wait
 * {@link HANDSHAKE_RELOAD_GRACE_MS} for READY, then rewrite `src` once
 * with {@link HANDSHAKE_RELOAD_PARAM} so the next document is a real
 * navigation (same-src assignment is unreliable).
 */

export const HANDSHAKE_RELOAD_PARAM = "amosReload";
export const HANDSHAKE_RELOAD_GRACE_MS = 1500;

/**
 * How long after mount the iframe has to post `IFRAME_READY` before
 * `onLoadError` fires. Counted from mount, not `load`: when a device
 * content restriction or a network filter blocks the iframe's origin,
 * `load` may never fire, or fires for the browser's own block page.
 */
export const IFRAME_LOAD_TIMEOUT_MS = 15_000;

/**
 * The iframe did not post `IFRAME_READY` within
 * {@link IFRAME_LOAD_TIMEOUT_MS}. Most often its origin is blocked on this
 * device or network (iOS Content & Privacy Restrictions, a work firewall,
 * an ad or content blocker), so its own error reporting never ran. Report
 * it from the host page, and tell the customer the payment fields could
 * not load. `onIframeReady` can still follow on a very slow connection.
 */
export type IframeLoadErrorEvent = {
  reason: "timeout";
  /**
   * The iframe fired `load`. `false`: the request never finished.
   * `true`: something loaded that was not the embed app, such as a block
   * page or an error page.
   */
  loaded: boolean;
  /** The SDK already reloaded the iframe once after a failed handshake. */
  reloaded: boolean;
  elapsedMs: number;
  /** The iframe's origin, such as `https://js.amos.com`. */
  origin: string;
};

function originOf(src: string): string {
  try {
    return new URL(src).origin;
  } catch {
    return "";
  }
}

export function withHandshakeReloadParam(
  src: string,
  timestamp: number = Date.now(),
): string {
  const url = new URL(src);
  url.searchParams.set(HANDSHAKE_RELOAD_PARAM, String(timestamp));
  return url.toString();
}

/**
 * Arm a one-shot handshake reload on `iframe`, and a one-shot
 * `onLoadError` if no `IFRAME_READY` arrives within
 * {@link IFRAME_LOAD_TIMEOUT_MS}.
 *
 * Attach **before** inserting the iframe into the document so the
 * `load` event is not missed. Call `noteReady()` from the `IFRAME_READY`
 * handler and `cancel()` from `destroy()`.
 */
export function armIframeHandshakeReload(
  iframe: HTMLIFrameElement,
  options?: {
    onBeforeReload?: () => void;
    onLoadError?: (event: IframeLoadErrorEvent) => void;
  },
): { noteReady: () => void; cancel: () => void } {
  let cancelled = false;
  let reloaded = false;
  let loaded = false;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const armedAt = Date.now();
  const loadErrorTimer = setTimeout(() => {
    if (cancelled) {
      return;
    }
    options?.onLoadError?.({
      reason: "timeout",
      loaded,
      reloaded,
      elapsedMs: Date.now() - armedAt,
      origin: originOf(iframe.src),
    });
  }, IFRAME_LOAD_TIMEOUT_MS);

  function clearGrace(): void {
    if (graceTimer !== undefined) {
      clearTimeout(graceTimer);
      graceTimer = undefined;
    }
  }

  function stop(): void {
    cancelled = true;
    iframe.removeEventListener("load", onLoad);
    clearGrace();
    clearTimeout(loadErrorTimer);
  }

  function onLoad(): void {
    loaded = true;
    if (cancelled || reloaded) {
      return;
    }
    clearGrace();
    graceTimer = setTimeout(() => {
      if (cancelled || reloaded) {
        return;
      }
      reloaded = true;
      options?.onBeforeReload?.();
      iframe.src = withHandshakeReloadParam(iframe.src);
    }, HANDSHAKE_RELOAD_GRACE_MS);
  }

  iframe.addEventListener("load", onLoad);

  return {
    noteReady: stop,
    cancel: stop,
  };
}
