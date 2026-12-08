import { Suspense } from "react";
import { getViewer } from "@/lib/supabase/server";
import { statusLabel, type Report } from "@/lib/reports";
import { signReportPhoto } from "@/lib/report-photos";
import Link from "@/app/app-link";
import { Icon } from "@/app/glyph";
import ReportKind from "@/app/report-kind";
import PrivateReportPhoto from "@/app/private-report-photo";
import ListingFilters, { type Filters } from "./listing-filters";
import DemoPhoto from "./demo-photo";

const statuses = ["open","pending_surrender","received_by_police","in_custody","approved_for_pickup","released","closed"];
const tabs = [["", "All items"], ["lost", "Lost items"], ["found", "Found items"]] as const;

function listingsUrl(filters: Partial<Filters>) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return query.size ? `/items?${query}` : "/items";
}

type Client = Awaited<ReturnType<typeof getViewer>>["client"];

function matching(client: Client, filters: Filters, kind: string, head = false) {
  let query = client.from("public_items").select("*", { count: "exact", head });
  if (filters.status) query = query.eq("status", filters.status);
  if (kind) query = query.eq("kind", kind);
  // Dates are stored as midnight UTC of the day the item was lost or found, so both ends are inclusive.
  if (filters.from) query = query.gte("occurred_at", `${filters.from}T00:00:00Z`);
  if (filters.to) query = query.lte("occurred_at", `${filters.to}T23:59:59Z`);
  for (const [term, column] of [[filters.q,"title"],[filters.area,"location_text"],[filters.category,"category"]]) {
    const search = term.replace(/[%_\\]/g, "");
    if (search) query = query.ilike(column, `%${search}%`);
  }
  return query;
}

// Counts follow the current filters, not just the first 100 cards shown.
async function Counts({ filters }: { filters: Filters }) {
  const { client } = await getViewer();
  const kinds = filters.kind ? [filters.kind] : ["lost", "found"];
  const results = await Promise.all(kinds.map(kind => matching(client, filters, kind, true)));
  if (results.some(result => result.error)) return null;
  return <dl className="listing-counts" role="status">{kinds.map((kind, index) => <div key={kind}><dt>{kind === "lost" ? "Lost items" : "Found items"}</dt><dd>{results[index].count ?? 0}</dd></div>)}</dl>;
}

async function Results({ filters }: { filters: Filters }) {
  const { client, user } = await getViewer();
  const { data, error } = await matching(client, filters, filters.kind).order("occurred_at", { ascending: false }).limit(100);
  if (error) return <p className="error" role="alert">Listings couldn’t be loaded. <Link className="text-link" href="/items">Try again</Link>.</p>;
  if (!data?.length) return <section className="panel"><h2 className="font-bold text-xl">No matching listings</h2><p className="muted mt-2">Try a broader area or clear your filters.</p></section>;
  const reports = data as Report[];
  const { data: ownReports } = user ? await client.rpc("my_reports") : { data: null };
  const ownPaths = new Map(((ownReports ?? []) as Report[]).filter(r => r.photo_path).map(r => [r.id, r.photo_path!]));
  const photoEntries = await Promise.all(reports.map(async r => {
    const path = ownPaths.get(r.id);
    return [r.id, path ? await signReportPhoto(client.storage.from("item-photos"), path) : null] as const;
  }));
  const photoUrls = new Map(photoEntries);
  return <ul className="listing-grid">{reports.map(r => <li key={r.id}><Link className="panel report-card quick-card h-full" href={`/items/${r.id}`}>
    <div className="report-card-media">
      {r.is_demo ? <DemoPhoto id={r.id} isDemo/> : ownPaths.has(r.id) ? <PrivateReportPhoto itemId={r.id} title={r.title} initialUrl={photoUrls.get(r.id) ?? null} compact/> : <div className="report-card-placeholder"><Icon name="box" size={24}/><span>No public image</span></div>}
    </div>
    <div className="report-card-content"><div className="report-card-badges">{r.is_demo && <span className="demo-badge">Demo example</span>}<ReportKind kind={r.kind}/><span className={`status ${r.status === "pending_surrender" ? "pending" : ""}`}>{statusLabel(r.status)}</span></div>
      <h2>{r.title}</h2><p className="report-card-meta">{r.category} <span aria-hidden="true">·</span> {r.occurred_at.slice(0,10)}</p><p className="report-card-location">{r.location_text}</p><span className="quick-action">View details <Icon name="arrow" size={17}/></span>
    </div>
  </Link></li>)}</ul>;
}

export default async function Listings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === "string" ? params[key].trim().slice(0, 120) : "";
  const filters = { q: value("q"), category: value("category"), area: value("area"), status: value("status"), kind: value("kind"), from: value("from"), to: value("to") };
  for (const key of ["from", "to"] as const) {
    const day = new Date(`${filters[key]}T00:00:00Z`);
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== filters[key]) filters[key] = "";
  }
  if (!statuses.includes(filters.status)) filters.status = "";
  if (!tabs.some(([kind]) => kind === filters.kind)) filters.kind = "";
  return <>
    <p className="eyebrow">Community discovery</p><h1 className="page-title">Browse lost and found items</h1><p className="muted mt-3">Search public reports and explore possible matches.</p>
    <div className="browse-layout mt-6">
      <aside className="browse-rail" aria-label="Report type and filters">
        <nav className="listing-tabs" aria-label="Report type">{tabs.map(([kind, label]) => <Link key={kind} className="button secondary" href={listingsUrl({ ...filters, kind })} aria-current={kind === filters.kind ? "page" : undefined}>{label}</Link>)}</nav>
        <ListingFilters key={`filters:${listingsUrl(filters)}`} filters={filters} statuses={statuses} clearUrl={listingsUrl({ kind: filters.kind })}/>
      </aside>
      <div className="browse-results">
        <Suspense key={`counts:${listingsUrl(filters)}`}><Counts filters={filters}/></Suspense>
        <Suspense key={`results:${listingsUrl(filters)}`} fallback={<p className="panel muted" role="status">Loading listings…</p>}>
          <Results filters={filters}/>
        </Suspense>
      </div>
    </div>
  </>;
}
