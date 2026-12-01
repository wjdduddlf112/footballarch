import("./verify-live-season.mjs").then(({verifyLiveSeason}) =>
  verifyLiveSeason("bundesliga", "2009-10", {regressions: [["bundesliga","2008-09"]]}))
  .catch(error => { console.error(error); process.exitCode = 1; });
