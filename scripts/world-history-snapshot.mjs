import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const baseCommit = '9fb8860e03fc1860c9b34033232ec6683925ed95';
const baselineBlob = '91e97c05564d5276a2c98bf433deac6559975cf9';
const snapshot = new URL('../audit/world-collection-v3-integration/world-index-pre-v3.json.gz', import.meta.url);
let cached;

export function readHistoricalWorld(active = JSON.parse(readFileSync(new URL('../data/world-index.json',import.meta.url)))) {
  if (!active.meta.worldCollectionV3) return active;
  assert.equal(active.meta.worldCollectionV3.version,3,'unknown World Collection version');
  assert.equal(active.meta.worldCollectionV3.baseCommit,baseCommit,'unexpected historical base');
  if (!cached) {
    const bytes = gunzipSync(readFileSync(snapshot));
    const blob = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    assert.equal(blob,baselineBlob,'pre-v3 World snapshot must be byte-exact');
    cached = JSON.parse(bytes);
  }
  return cached;
}
