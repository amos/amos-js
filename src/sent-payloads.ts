/**
 * Remembers the last payload sent for each kind of message, so a listener
 * can skip a send that would repeat it.
 *
 * Call `reset()` whenever the iframe posts `IFRAME_READY`: a freshly loaded
 * document has none of the earlier state, so everything must be sent again.
 */
export function createSentPayloads(): {
  /** True when `payload` differs from the last one recorded under `key`. */
  changed: (key: string, payload: unknown) => boolean;
  reset: () => void;
} {
  const last = new Map<string, string>();

  return {
    changed(key, payload) {
      const serialized = JSON.stringify(payload) ?? "";
      if (last.get(key) === serialized) {
        return false;
      }
      last.set(key, serialized);
      return true;
    },
    reset() {
      last.clear();
    },
  };
}
