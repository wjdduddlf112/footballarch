import assert from "node:assert/strict";

export async function checkPlayerProfile(page, edition) {
  const link = page.locator("#content a.player-link").first();
  const target = new URL(await link.getAttribute("href"), page.url());
  assert.equal(target.searchParams.get("from"), edition);
  const id = target.searchParams.get("id");
  const record = await page.evaluate(async ({edition, id}) => {
    const response = await fetch("./data/" + edition + ".json");
    const data = await response.json();
    return data.players.find(player => player.id === id);
  }, {edition, id});
  assert(record?.born, "Profile fixture is missing the player's birth date");
  await link.click();
  await page.waitForURL(target.href);
  const header = page.locator(".profile-header");
  await header.waitFor();
  const title = await header.locator("h1").innerText();
  assert.match(title, /\p{L}+/u);
  const identity = await header.innerText();
  assert(identity.includes(record.born), "Profile is missing the player's birth date");
  const season = edition.slice(-7).replace("-", "–");
  await page.locator("#profile-career tbody tr").filter({hasText: season}).first().waitFor();
  return identity;
}
