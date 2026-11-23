import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { requestPlaidLinkToken } from "./messaging";
import type { PlaidLinkOnSuccessMetadata } from "./plaid";
import { attachPlaidBankUi } from "./plaid-bank-ui";
import { createMessage } from "./types";

type MountHandlers = {
  onLoad?: () => void;
  onSuccess?: (
    publicToken: string,
    metadata: PlaidLinkOnSuccessMetadata,
  ) => void;
  onExit?: (error: { error_code?: string } | null) => void;
  signal?: AbortSignal;
};

const { destroyLink, mountPlaidEmbeddedLink, lastMount } = vi.hoisted(() => {
  const destroyLink = vi.fn();
  const lastMount: { current?: MountHandlers } = {};
  const mountPlaidEmbeddedLink = vi.fn(async (config: MountHandlers) => {
    lastMount.current = config;
    if (config.signal?.aborted) {
      return () => {};
    }
    config.onLoad?.();
    return destroyLink;
  });
  return { destroyLink, mountPlaidEmbeddedLink, lastMount };
});

vi.mock("./messaging", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./messaging")>();
  return {
    ...actual,
    requestPlaidLinkToken: vi.fn(async () => "link-sandbox-token"),
  };
});

vi.mock("./plaid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./plaid")>();
  return {
    ...actual,
    loadPlaidScript: vi.fn(async () => {}),
    mountPlaidEmbeddedLink,
  };
});

function unsignedJwt(payload: object): string {
  const encode = (value: object) => btoa(JSON.stringify(value));
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(payload)}.sig`;
}

function mountHost(): {
  host: HTMLElement;
  iframe: HTMLIFrameElement;
  panel: () => HTMLElement | null;
} {
  const host = document.createElement("div");
  const wrap = document.createElement("div");
  const iframe = document.createElement("iframe");
  iframe.src = `${location.origin}/`;
  wrap.append(iframe);
  host.append(wrap);
  document.body.append(host);
  return {
    host,
    iframe,
    panel: () => host.querySelector<HTMLElement>("[data-amos-plaid-panel]"),
  };
}

function signalIframeReady(iframe: HTMLIFrameElement): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: createMessage({ type: "IFRAME_READY" }),
      origin: location.origin,
      source: iframe.contentWindow,
    }),
  );
}

describe("attachPlaidBankUi requireAchVerification", () => {
  beforeEach(() => {
    destroyLink.mockClear();
    mountPlaidEmbeddedLink.mockClear();
    lastMount.current = undefined;
    vi.mocked(requestPlaidLinkToken).mockClear();
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  test("toggling requireAchVerification hides Link without destroying it", async () => {
    const { host, iframe, panel } = mountHost();
    const ui = attachPlaidBankUi({
      host,
      iframe,
      options: {
        renderToken: unsignedJwt({}),
        requireAchVerification: true,
      },
    });

    signalIframeReady(iframe);
    await vi.waitFor(() => {
      expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(1);
    });
    expect(panel()?.dataset["mode"]).toBe("embed");

    ui.update({ requireAchVerification: false });
    expect(destroyLink).not.toHaveBeenCalled();
    expect(panel()?.dataset["mode"]).toBe("hidden");
    expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(1);

    ui.update({ requireAchVerification: true });
    expect(destroyLink).not.toHaveBeenCalled();
    expect(panel()?.dataset["mode"]).toBe("embed");
    expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(1);

    ui.destroy();
    expect(destroyLink).toHaveBeenCalledTimes(1);
  });

  async function mountReady(onValidityChange = vi.fn()) {
    const mounted = mountHost();
    const ui = attachPlaidBankUi({
      host: mounted.host,
      iframe: mounted.iframe,
      options: {
        renderToken: unsignedJwt({}),
        requireAchVerification: true,
        onValidityChange,
      },
    });
    signalIframeReady(mounted.iframe);
    await vi.waitFor(() => {
      expect(lastMount.current?.onSuccess).toBeTypeOf("function");
    });
    const errorText = () =>
      mounted.panel()?.querySelector(".amos-js-plaid-error")?.textContent;
    return { ...mounted, ui, onValidityChange, errorText };
  }

  test("an instant link is a valid bank and can be disconnected", async () => {
    const { ui, panel, onValidityChange } = await mountReady();

    lastMount.current?.onSuccess?.("public-sandbox", {
      institution: { name: "Synovus" },
      account_id: "acc_123",
      accounts: [{ id: "acc_123", mask: "1234" }],
    });

    expect(panel()?.dataset["mode"]).toBe("linked");
    expect(
      panel()?.querySelector(".amos-js-plaid-linked-name")?.textContent,
    ).toBe("Synovus");
    expect(onValidityChange).toHaveBeenLastCalledWith({ isValid: true });

    panel()
      ?.querySelector<HTMLButtonElement>(".amos-js-plaid-disconnect")
      ?.click();

    expect(panel()?.dataset["mode"]).toBe("embed");
    expect(onValidityChange).toHaveBeenLastCalledWith({ isValid: false });
    await vi.waitFor(() => {
      expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(2);
    });

    ui.destroy();
  });

  test.each([
    "pending_manual_verification",
    "pending_automatic_verification",
    "verification_failed",
    "verification_expired",
  ])("a %s handoff shows an error and stays invalid", async (status) => {
    const { ui, panel, onValidityChange, errorText } = await mountReady();

    lastMount.current?.onSuccess?.("public-sandbox", {
      account_id: "acc_123",
      accounts: [{ id: "acc_123", mask: "1234", verification_status: status }],
    });

    await vi.waitFor(() => {
      expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(2);
    });
    expect(panel()?.dataset["mode"]).toBe("embed");
    expect(errorText()).toMatch(/could not be verified/i);
    expect(onValidityChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ isValid: true }),
    );
    expect(onValidityChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ bankVerification: expect.anything() }),
    );
    expect(requestPlaidLinkToken).toHaveBeenLastCalledWith({
      iframe: expect.anything(),
    });

    ui.destroy();
  });

  test("an instant link clears an earlier failure", async () => {
    const { ui, panel, errorText } = await mountReady();

    lastMount.current?.onSuccess?.("public-sandbox", {
      account_id: "acc_123",
      accounts: [{ id: "acc_123", verification_status: "verification_failed" }],
    });
    await vi.waitFor(() => {
      expect(mountPlaidEmbeddedLink).toHaveBeenCalledTimes(2);
    });
    expect(errorText()).not.toBe("");

    lastMount.current?.onSuccess?.("public-sandbox", {
      account_id: "acc_123",
      accounts: [{ id: "acc_123", mask: "1234" }],
    });

    expect(panel()?.dataset["mode"]).toBe("linked");
    expect(errorText()).toBe("");

    ui.destroy();
  });
});
