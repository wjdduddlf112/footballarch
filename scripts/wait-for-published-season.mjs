import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

export async function waitForPublishedSeason(site, edition) {
  const path = "data/" + edition + ".json";
  const expected = readFileSync(new URL("../" + path, import.meta.url));
  const deadline = Date.now() + 180_000;
  do {
    const url = new URL(path, site);
    url.searchParams.set("archive-check", String(Date.now()));
    try {
      const response = await fetch(url, {cache:"no-store", signal:AbortSignal.timeout(12_000)});
      if (response.ok && expected.equals(Buffer.from(await response.arrayBuffer()))) return;
    } catch {
      // A transient network failure or a build in flight is retried within the same deadline.
    }
    await delay(5000);
  } while (Date.now() < deadline);
  throw new Error("GitHub Pages did not serve the current season file " + path);
}
