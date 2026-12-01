import("./verify-live-season.mjs").then(({verifyLiveSeason}) =>
  verifyLiveSeason("bundesliga", "2010-11", {regressions: [["bundesliga","2009-10"]]}))
  .catch(error => { console.error(error); process.exitCode = 1; });
