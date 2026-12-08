// Open pages save what's being typed a moment after typing stops. Quick capture asks
// them to save straight away first, so nothing typed is lost when it adds to a page.

const flushers = new Set<() => Promise<void>>();

/** An open page registers how to save itself now; returns how to stop. */
export function onFlush(save: () => Promise<void>): () => void {
  flushers.add(save);
  return () => flushers.delete(save);
}

/** Saves every open page's waiting changes. */
export async function flushPages(): Promise<void> {
  await Promise.all([...flushers].map((f) => f().catch(() => undefined)));
}
