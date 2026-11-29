/* Map data from OpenStreetMap (© OpenStreetMap contributors, ODbL) */
export let GEO = null;

export async function loadGeo() {
  const res = await fetch(`${import.meta.env.BASE_URL}data/kaloor-geo.json`);
  if (!res.ok) throw new Error(`Map data failed to load (${res.status})`);
  GEO = await res.json();
}
