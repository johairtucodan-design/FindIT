"use client";

import { useEffect, useState } from "react";
import PinMap from "./pin-map";
import type { Station } from "../stations/directory";
import { formatRouteDistance, formatTravelTime, travelModeLabel, type TravelMode, type TravelRoute } from "@/lib/station-routing";

export type Point = { latitude: number; longitude: number };

function kmBetween(a: Point, [lat, lng]: readonly [number, number]) {
  const rad = Math.PI / 180;
  const h = Math.sin((lat - a.latitude) * rad / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(lat * rad) * Math.sin((lng - a.longitude) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function nearestStation(point: Point | null, stations: readonly Station[]) {
  if (!point) return null;
  let best: { station: Station; km: number } | null = null;
  for (const station of stations) {
    const at = station.coordinates.value;
    if (!at) continue;
    const km = kmBetween(point, at);
    if (!best || km < best.km) best = { station, km };
  }
  return best;
}

// Found reports: the pin is the location, and the closest station is offered as the place to turn the item over.
// Lost reports pass no stations, so this shows only the map pin.
export default function LocationPicker({ kind, stations, point, onPoint, preferredId, onPreferred }: {
  kind: "lost" | "found";
  stations: readonly Station[];
  point: Point | null;
  onPoint: (point: Point) => void;
  preferredId: string;
  onPreferred: (id: string) => void;
}) {
  const nearest = nearestStation(point, stations);
  const selected = stations.find(station => station.id === preferredId) ?? null;
  const [mode, setMode] = useState<TravelMode>("foot");
  const [route, setRoute] = useState<TravelRoute | null>(null);
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState("");

  // A route only belongs to the pin and station it was requested for.
  useEffect(() => { setRoute(null); setRouteError(""); }, [point?.latitude, point?.longitude, preferredId, mode]);

  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<(Point & { label: string })[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  function place(next: Point) {
    onPoint(next);
    if (!preferredId) {
      const closest = nearestStation(next, stations);
      if (closest) onPreferred(closest.station.id);
    }
  }

  async function search() {
    if (query.trim().length < 3) { setSearchError("Type at least 3 characters."); return; }
    setSearching(true); setSearchError(""); setPlaces(null);
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
      const result = await response.json() as { error?: string; places?: (Point & { label: string })[] };
      if (!response.ok || !result.places) throw new Error(result.error ?? "Search is unavailable.");
      setPlaces(result.places);
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : "Search is unavailable.");
    } finally { setSearching(false); }
  }

  function locate() {
    setSearchError(""); setPlaces(null);
    if (!navigator.geolocation) { setSearchError("Location is unavailable on this device."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => place({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setSearchError("Location was denied or unavailable. Search or move the map instead."), { timeout: 10000, enableHighAccuracy: true });
  }

  async function showRoute() {
    if (!point || !selected?.coordinates.value) return;
    setRouting(true); setRouteError("");
    try {
      const response = await fetch("/api/station-routes", {
        method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ mode: "route", origin: [point.latitude, point.longitude], station_id: selected.id, travel_mode: mode }),
      });
      const result = await response.json() as { error?: string; route?: TravelRoute };
      if (!response.ok || !result.route) throw new Error(result.error ?? "The route could not be calculated right now.");
      setRoute(result.route);
    } catch (error) {
      setRoute(null);
      setRouteError(error instanceof Error ? error.message : "The route could not be calculated right now.");
    } finally { setRouting(false); }
  }

  return <div className="pin-picker">
    <div className="pin-search">
      <input type="search" aria-label="Search for a place" placeholder="Search a place or street" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(); } }}/>
      <button className="button" type="button" onClick={() => void search()} disabled={searching}>{searching ? "Searching…" : "Search"}</button>
    </div>
    {places && (places.length ? <ul className="pin-results">{places.map(found => <li key={`${found.latitude},${found.longitude}`}><button type="button" onClick={() => { place({ latitude: found.latitude, longitude: found.longitude }); setPlaces(null); }}>{found.label}</button></li>)}</ul> : <p className="pin-picker-note">No places found. Try another name, or move the map.</p>)}
    {searchError && <p className="field-error" role="alert">{searchError}</p>}
    <div className="pin-picker-map">
      <PinMap stations={stations} selectedId={preferredId} point={point} route={route?.coordinates ?? null} onPlace={place} onStation={onPreferred}/>
      <button className="pin-locate" type="button" onClick={locate}>Use my location</button>
    </div>
    <p className="pin-picker-hint" aria-live="polite">{point ? "✓ Location set. Move the map to adjust it." : `Move the map until the pin is where the item was ${kind === "found" ? "found" : "lost"}, or tap the spot.`}</p>

    {kind === "found" && !nearest && selected && <div className="nearest-station" aria-live="polite">
      <p className="eyebrow">Selected station</p>
      <strong>{selected.name.value}</strong>
      <p className="muted">{selected.address.value ?? "Address not published"}</p>
      {selected.phone.value?.[0] && <p className="muted">{selected.phone.value[0]}</p>}
      <div className="nearest-station-actions">
        <button className="text-link" type="button" onClick={() => onPreferred("")}>Don’t use a station</button>
      </div>
    </div>}

    {kind === "found" && nearest && <div className="nearest-station" aria-live="polite">
      <p className="eyebrow">Closest station · {nearest.km.toFixed(1)} km</p>
      <strong>{nearest.station.name.value}</strong>
      <p className="muted">{nearest.station.address.value ?? "Address not published"}</p>
      {nearest.station.phone.value?.[0] && <p className="muted">{nearest.station.phone.value[0]}</p>}
      <div className="nearest-station-actions">
        <button className="button" type="button" aria-pressed={preferredId === nearest.station.id} onClick={() => onPreferred(nearest.station.id)}>
          {preferredId === nearest.station.id ? "Selected" : "Turn over to this station"}
        </button>
        {preferredId && <button className="text-link" type="button" onClick={() => onPreferred("")}>Don’t use a station</button>}
      </div>
      {selected && selected.id !== nearest.station.id && <p className="muted pin-picker-note">Selected instead: {selected.name.value}</p>}
    </div>}

    {kind === "found" && selected && selected.coordinates.value && point && <div className="route-panel" aria-live="polite">
      <div className="route-modes" role="group" aria-label="Route mode">
        {(["foot", "car"] as const).map(option => <button key={option} type="button" aria-pressed={mode === option} onClick={() => { setMode(option); setRoute(null); setRouteError(""); }}>{travelModeLabel(option)}</button>)}
      </div>
      {route ? <p><strong>{formatTravelTime(route.duration_seconds)}</strong> · {formatRouteDistance(route.distance_meters)} to {selected.name.value}</p>
        : <p className="muted pin-picker-note">Show the route from this pin to {selected.name.value}. The pin is sent to the route service only when you tap this.</p>}
      {route && <ol className="route-steps">{route.steps.slice(0, 8).map((step, index) => <li key={`${index}-${step.instruction}`}>{step.instruction}</li>)}</ol>}
      {routeError && <p className="error" role="alert">{routeError}</p>}
      <button className="button secondary" type="button" onClick={showRoute} disabled={routing}>{routing ? "Finding route…" : route ? "Refresh route" : `Show ${travelModeLabel(mode)} route`}</button>
    </div>}
  </div>;
}
