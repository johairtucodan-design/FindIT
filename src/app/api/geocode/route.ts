import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

// Place search for the report map, using OpenStreetMap Nominatim.
// Its usage policy allows at most one request per second and no search-as-you-type.
let queue = Promise.resolve();
let last = 0;
const cache = new Map<string, unknown>();

export async function GET(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "Search must come from FindIT." }, { status: 403 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return NextResponse.json({ error: "Type at least 3 characters." }, { status: 400 });
  const key = q.toLowerCase();
  if (cache.has(key)) return NextResponse.json({ places: cache.get(key) });
  const task = queue.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - last));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    last = Date.now();
    const url = new URL("https://nominatim.openstreetmap.org/search");
    // The viewbox prefers results around Iligan City without excluding others.
    url.search = new URLSearchParams({ q, format: "jsonv2", limit: "5", countrycodes: "ph", viewbox: "124.15,8.35,124.40,8.12" }).toString();
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "FindIT/1.0 (report location search)" } });
    if (!response.ok) throw new Error("Search unavailable");
    const rows = await response.json() as { display_name: string; lat: string; lon: string }[];
    return rows.map(row => ({ label: row.display_name, latitude: Number(row.lat), longitude: Number(row.lon) }));
  });
  queue = task.then(() => undefined, () => undefined);
  try {
    const places = await task;
    if (cache.size >= 200) cache.clear();
    cache.set(key, places);
    return NextResponse.json({ places });
  } catch {
    return NextResponse.json({ error: "Search is unavailable. Move the map instead." }, { status: 502 });
  }
}
