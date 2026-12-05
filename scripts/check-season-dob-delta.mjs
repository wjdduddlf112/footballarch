import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isDeepStrictEqual} from "node:util";

const {seasons} = JSON.parse(readFileSync(new URL("../audit/player-archive-dob-delta-2-0-2.json",import.meta.url)));
const fixtureCorrections = JSON.parse(readFileSync(new URL("../audit/uefa-held-match-corrections.json",import.meta.url)));
const fields = ["born","birthEvidenceStatus","birthEvidenceUrl"];
const birthFields = player => Object.fromEntries(fields.filter(key => Object.hasOwn(player,key)).map(key => [key,player[key]]));

export function checkSeasonDobDelta(file,before,after) {
  if (isDeepStrictEqual(before,after)) return;
  const expected = structuredClone(before);
  for (const player of expected.players || []) {
    const correction = seasons[file]?.[player.id];
    if (!correction || isDeepStrictEqual(birthFields(player),correction.after)) continue;
    assert.deepEqual(birthFields(player),correction.before,file + " original player fields " + player.id);
    assert.match(correction.after.birthEvidenceUrl,/^https:\/\//);
    for (const field of fields) delete player[field];
    Object.assign(player,correction.after);
  }
  for (const match of expected.matches || []) {
    const key = [match.date, match.home, match.away].join("|");
    const correction = fixtureCorrections[file]?.[key];
    if (correction) Object.assign(match, correction);
  }
  assert.deepEqual(after,expected,file + " includes changes outside the documented birth-date or match corrections");
}
