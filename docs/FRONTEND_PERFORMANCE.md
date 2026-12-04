# Frontend performance

The [JSON inventory](FRONTEND_JSON_INVENTORY.csv) records the bytes on disk and browser loading paths at c917756. Season records remain canonical. Photos still come from the original local and attributed external catalogs. There is no service worker or persistent application-side data cache.

## Lab reproduction

Run `node scripts/measure-frontend.mjs <checkout> <scratch-output.json>` against each revision sequentially in the same environment. It loads Chromium with the existing Playwright version. Set `PLAYWRIGHT_MODULE` to the installed Playwright entry if Playwright is outside the repository.

Each route runs three times in a fresh browser context. The desktop viewport is 1440 × 900 with 40 ms emulated latency, 1.8 MB/s throughput and default CPU speed. Mobile uses 390 × 844, 120 ms, 0.65 MB/s and 4× CPU throttling. Both use the benchmark's local gzip server and block third-party requests. Playwright request interception disables its HTTP cache in these cold-navigation measurements.

- Route readiness is the first observation of the relevant content in the document. JSON download time sums Resource Timing durations, including waits and overlaps. The script instruments the JSON parse step separately.
- Requests and wire bytes count same-origin resources at network idle. LCP and CLS are Chromium metrics for this observation window. Reported lab TBT sums the portion of long tasks beyond 50 ms from FCP through this sample's end. It uses no Lighthouse TTI model.
- Memory is V8 used heap after collection. Image decoding, browser processes and total device memory are outside this metric.
- The interaction samples time DOM updates for actual queries and repeated use of the season selector and browser back navigation. First and subsequent player queries should be compared separately because early input can finish the directory index while the browser is still preparing it during idle time.
