// Fetches a Discogs collection and writes a trimmed copy to data/discogs.json.
// Run by .github/workflows/discogs.yml. Needs DISCOGS_TOKEN (a personal access
// token from https://www.discogs.com/settings/developers) in the environment.

import { writeFile } from 'node:fs/promises';

// ::error:: lines show up as annotations on the run's summary page.
const fail = msg => { console.log(`::error::${msg}`); process.exit(1); };

const user = process.env.DISCOGS_USER || 'SupremePai';
const token = process.env.DISCOGS_TOKEN;
if (!token) {
  fail('DISCOGS_TOKEN is not set. Add it under Settings → Secrets and variables → Actions.');
}

const headers = {
  'User-Agent': 'SupremePaiSite/1.0 +https://github.com/SupremePai/SupremePai.github.io',
  Authorization: `Discogs token=${token}`,
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Discogs appends " (2)" etc. to disambiguate artists with the same name.
const clean = name => name.replace(/\s\(\d+\)$/, '').trim();
// Discogs gives each artist a "join" to the next one: "&", "Feat.", "," or "".
const joinArtists = artists => artists
  .map((a, i) => {
    const name = clean(a.anv || a.name);
    if (i === artists.length - 1) return name;
    const j = (a.join || '').trim();
    return !j || j === ',' ? `${name}, ` : `${name} ${j} `;
  })
  .join('');

const records = [];
let url = `https://api.discogs.com/users/${encodeURIComponent(user)}/collection/folders/0/releases?per_page=100&sort=added&sort_order=desc`;

while (url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    fail(`Discogs returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const page = await res.json();
  for (const r of page.releases) {
    const b = r.basic_information;
    const fmt = b.formats?.[0];
    records.push({
      id: b.id,
      title: b.title,
      artist: joinArtists(b.artists || []),
      year: b.year || null,
      label: b.labels?.[0]?.name ? clean(b.labels[0].name) : null,
      format: fmt ? fmt.name : null,
      formatDetail: fmt?.descriptions?.join(', ') || null,
      genres: b.genres || [],
      styles: b.styles || [],
      cover: b.cover_image || null,
      thumb: b.thumb || null,
      added: r.date_added,
      rating: r.rating || 0,
    });
  }
  url = page.pagination?.urls?.next || null;
  if (url) await sleep(1100); // stay under the 60 requests/minute limit
}

// Several copies of one release can be in a collection; keep one per release.
const seen = new Set();
const unique = records.filter(r => (seen.has(r.id) ? false : seen.add(r.id)));

await writeFile('data/discogs.json', JSON.stringify({ user, records: unique }, null, 1) + '\n');
console.log(`Wrote ${unique.length} records for ${user}.`);
