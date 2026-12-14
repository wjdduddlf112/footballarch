import assert from "node:assert/strict";
import {execFile, execFileSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
import {promisify} from "node:util";

const {BEFORE_SHA, GITHUB_SHA: expected, GITHUB_REPOSITORY: repository, SITE_URL: site} = process.env;
const git = (...args) => execFileSync("git", args, {encoding: "utf8"});
const api = endpoint => JSON.parse(execFileSync("gh", ["api", `repos/${repository}/${endpoint}`],
  {encoding: "utf8", timeout: 25_000}));
const mainSha = () => api("git/ref/heads/main").object.sha;
const publicFile = /^(?:assets\/|data\/|[^/]+\.html$)/;
const monitorFile = /^(?:\.nojekyll|\.github\/workflows\/(?:auto-retry-pages|verify-pages)\.yml|scripts\/ci-verify-pages\.mjs)$/;
const download = promisify(execFile);

assert.equal(git("rev-parse", "HEAD").trim(), expected);
let paths = [];
const hasBase = BEFORE_SHA && !/^0+$/.test(BEFORE_SHA);
if (hasBase) {
  try {
    git("cat-file", "-e", BEFORE_SHA + "^{commit}");
  } catch {
    git("fetch", "--no-tags", "--depth=1", "origin", BEFORE_SHA);
  }
  paths = git("diff", "--name-only", "--no-renames", "-z", BEFORE_SHA, expected).split("\0").filter(Boolean);
}
const finalAuditPath = "audit/competition-tier-v3/final-integration-audit-20261214.json";
const auditChanged = paths.includes(finalAuditPath) || paths.includes("scripts/ci-verify-pages.mjs");
let competitionFiles = [];
if (existsSync(finalAuditPath) && auditChanged) {
  const audit = JSON.parse(readFileSync(finalAuditPath, "utf8"));
  assert.equal(audit.rows.length, 194);
  assert.equal(new Set(audit.rows.map(r => r.mainDataPath)).size, 194);
  for (const key of ["exactSources","rankChecks","xiChecks","worldCandidateSync"]) assert.equal(audit.summary[key],194,key);
  competitionFiles = audit.rows.map(r => r.mainDataPath);
  console.log("All 194 final competition season files will be byte-verified.");
}
const files = [...new Set(["index.html", "assets/app.js", ...competitionFiles, ...paths.filter(path => publicFile.test(path))])];
if (hasBase && !auditChanged && !paths.some(path => publicFile.test(path) || monitorFile.test(path))) {
  console.log("No public archive files changed.");
  process.exit(0);
}

const pages = api("pages");
assert.equal(pages.build_type, "legacy");
assert.deepEqual(pages.source, {branch: "main", path: "/"});
const deadline = Date.now() + 9 * 60_000;
let remaining = files;
let matchedBuild = false;

async function matches(path) {
  const url = new URL(path.split("/").map(encodeURIComponent).join("/"), site);
  url.searchParams.set("ci-deploy", `${expected}-${Date.now()}`);
  try {
    const {stdout} = await download("curl", ["--silent", "--show-error", "--max-time", "15",
      "--header", "Cache-Control: no-cache", "--write-out", "%{http_code}", url.href],
    {encoding: "buffer", maxBuffer: 128 * 1024 * 1024});
    const status = stdout.subarray(-3).toString();
    if (!existsSync(path)) return status === "404";
    return status === "200" && readFileSync(path).equals(stdout.subarray(0, -3));
  } catch (error) {
    console.log(`${path}: ${error.message}`);
    return false;
  }
}

do {
  if (mainSha() !== expected) {
    console.log("A newer main revision is responsible for Pages verification.");
    process.exit(0);
  }
  const build = api("pages/builds/latest");
  if (build.commit === expected && build.status === "errored") {
    throw new Error(`GitHub Pages reported an error for ${expected}`);
  }
  if (build.commit === expected && build.status === "built") {
    matchedBuild = true;
    const unmatched = [];
    for (let start = 0; start < remaining.length; start += 8) {
      const batch = remaining.slice(start, start + 8);
      const results = await Promise.all(batch.map(matches));
      unmatched.push(...batch.filter((_, index) => !results[index]));
    }
    remaining = unmatched;
    if (remaining.length === 0) {
      if (mainSha() !== expected) {
        console.log("main advanced during verification. The newer run will check its deployment.");
        process.exit(0);
      }
      console.log(`GitHub Pages built ${expected} and serves ${files.length} matching paths.`);
      process.exit(0);
    }
    console.log(`Waiting for Pages to serve ${remaining.length} of ${files.length} paths.`);
  } else {
    console.log(`Waiting for ${expected}; latest Pages build is ${build.commit} (${build.status}).`);
  }
  await sleep(10_000);
} while (Date.now() < deadline);

throw new Error(matchedBuild ? `Published content differs for: ${remaining.join(", ")}` :
  `GitHub Pages did not report a successful build for ${expected}.`);
