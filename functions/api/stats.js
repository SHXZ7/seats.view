/* GET /api/stats?days=30   with "Authorization: Bearer <password>"
   The daily totals, for the stats page. The password is the secret
   STATS_PASSWORD, set in the Cloudflare dashboard and never in this code. */
import { today, withTable } from '../../server/db.js';

const RANGES = [7, 30, 90, 365];

const answer = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/* compares fingerprints, so the time taken says nothing about the password */
async function rightPassword(request, password) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  let given;
  try { given = decodeURIComponent(header.slice(7)); } catch { return false; }
  const [a, b] = await Promise.all([given, password].map(async (text) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))));
  return a.reduce((differences, byte, i) => differences | (byte ^ b[i]), 0) === 0;
}

export async function onRequestGet({ request, env }) {
  if (!env.STATS_PASSWORD) return answer({ error: 'No password is set yet (the secret STATS_PASSWORD).' }, 503);
  if (!(await rightPassword(request, env.STATS_PASSWORD))) {
    await new Promise((resolve) => setTimeout(resolve, 800));   // slows down guessing
    return answer({ error: 'Wrong password.' }, 401);
  }
  if (!env.DB) return answer({ error: 'No database is connected yet (a D1 binding named DB).' }, 503);

  const asked = Number(new URL(request.url).searchParams.get('days'));
  const days = RANGES.includes(asked) ? asked : 30;
  const from = today(days - 1);
  try {
    const { results } = await withTable(env.DB, () =>
      env.DB.prepare('SELECT day, name, detail, total FROM counts WHERE day >= ? ORDER BY day').bind(from).all());
    return answer({ from, to: today(), rows: results });
  } catch (error) {
    console.error('stats', error);
    return answer({ error: 'The database could not be read. Please try again later.' }, 500);
  }
}
