// The Worker on crestisland.app/api/ping, /api/stats and /api/downloads. The only file that touches Cloudflare; the rules are in handle.js.
import { handle, readDownloads, utcDay } from './handle.js';
import { d1Store } from './store.js';

// The download total is read from GitHub at most once an hour in each data centre (Cloudflare's cache); while GitHub cannot be
// read, the last total read stands, for up to a week.
const FRESH = new Request('https://crestisland.app/api/downloads?fresh');
const LAST = new Request('https://crestisland.app/api/downloads?last');

const github = (page) =>
  fetch(`https://api.github.com/repos/andrealo20/crest/releases?per_page=100&page=${page}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'crest-stats-worker' },
  }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub answered ${r.status}`))));

async function downloads(ctx) {
  const cache = caches.default;
  const hit = await cache.match(FRESH);
  if (hit) return (await hit.json()).total;
  try {
    const total = await readDownloads(github);
    const keep = (seconds) => new Response(JSON.stringify({ total }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${seconds}` } });
    ctx.waitUntil(Promise.all([cache.put(FRESH, keep(3600)), cache.put(LAST, keep(7 * 86400))]));
    return total;
  } catch (e) {
    console.warn('Downloads not read from GitHub:', e.message);
    const last = await cache.match(LAST);
    return last ? (await last.json()).total : null;
  }
}

export default {
  fetch: (request, env, ctx) => handle(request, d1Store(env.DB), { country: request.cf?.country, downloads: () => downloads(ctx) }),
  scheduled: (_event, env, ctx) => ctx.waitUntil(d1Store(env.DB).prune(utcDay(new Date()))),
};
