import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  armIframeHandshakeReload,
  HANDSHAKE_RELOAD_GRACE_MS,
  IFRAME_LOAD_TIMEOUT_MS,
} from "./handshake-reload";

function iframe(): HTMLIFrameElement {
  const element = document.createElement("iframe");
  element.src = "https://js.amos.com/iframe/card?token=x";
  return element;
}

describe("armIframeHandshakeReload onLoadError", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("fires once when nothing ever loads", () => {
    const onLoadError = vi.fn();
    armIframeHandshakeReload(iframe(), { onLoadError });

    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS - 1);
    expect(onLoadError).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).toHaveBeenCalledOnce();
    expect(onLoadError).toHaveBeenCalledWith({
      reason: "timeout",
      loaded: false,
      reloaded: false,
      elapsedMs: IFRAME_LOAD_TIMEOUT_MS,
      origin: "https://js.amos.com",
    });
  });

  test("says a page loaded and the SDK reloaded when a block page answers", () => {
    const onLoadError = vi.fn();
    const element = iframe();
    armIframeHandshakeReload(element, { onLoadError });

    element.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(HANDSHAKE_RELOAD_GRACE_MS);
    element.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).toHaveBeenCalledWith(
      expect.objectContaining({ loaded: true, reloaded: true }),
    );
  });

  test("does not fire once the iframe is ready", () => {
    const onLoadError = vi.fn();
    const handshake = armIframeHandshakeReload(iframe(), { onLoadError });

    handshake.noteReady();
    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).not.toHaveBeenCalled();
  });

  test("does not fire after cancel", () => {
    const onLoadError = vi.fn();
    const handshake = armIframeHandshakeReload(iframe(), { onLoadError });

    handshake.cancel();
    vi.advanceTimersByTime(IFRAME_LOAD_TIMEOUT_MS);

    expect(onLoadError).not.toHaveBeenCalled();
  });
});
