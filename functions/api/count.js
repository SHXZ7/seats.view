/* POST /api/count   { "events": [["page", "home"], ...] }
   Adds one to today's total for each. Always quiet: counting must never get in
   the way of the site. */
import { allowed } from '../../src/usage-names.js';
import { today, withTable } from '../../server/db.js';

const MOST = 5;       // events in one message
const LONGEST = 600;  // characters in one message

const answer = (status = 204) => new Response(null, { status });

export async function onRequestPost({ request, env }) {
  if (!env.DB) return answer();   // no database connected: counting is simply off
  // only this site's own pages
  if (request.headers.get('Origin') !== new URL(request.url).origin) return answer(403);

  let events;
  try {
    const text = await request.text();
    if (text.length > LONGEST) return answer(413);
    ({ events } = JSON.parse(text));
  } catch {
    return answer(400);
  }
  if (!Array.isArray(events)) return answer(400);
  const good = events.slice(0, MOST).filter((e) => Array.isArray(e) && allowed(e[0], e[1]));
  if (!good.length) return answer();

  try {
    const day = today();
    await withTable(env.DB, () => {
      const add = env.DB.prepare(`INSERT INTO counts (day, name, detail, total) VALUES (?, ?, ?, 1)
        ON CONFLICT (day, name, detail) DO UPDATE SET total = total + 1`);
      return env.DB.batch(good.map(([name, detail]) => add.bind(day, name, detail)));
    });
  } catch (error) {
    console.error('count', error);
  }
  return answer();
}
