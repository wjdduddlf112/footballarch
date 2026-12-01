import("./verify-live-season.mjs").then(({verifyLiveSeason}) =>
  verifyLiveSeason("bundesliga", "2011-12", {regressions: [["bundesliga","2010-11"]]}))
  .catch(error => { console.error(error); process.exitCode = 1; });
