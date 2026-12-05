"use client";

import { useEffect, useRef, useState } from "react";
import type { Station } from "../stations/directory";
import type { Point } from "./location-picker";

const cityCenter: [number, number] = [8.228, 124.245];

// The pin stays in the middle of the map and the map moves under it.
export default function PinMap({ stations, selectedId, point, route, onPlace, onStation }: {
  stations: readonly Station[];
  selectedId: string;
  point: Point | null;
  route: readonly [number, number][] | null;
  onPlace: (point: Point) => void;
  onStation: (id: string) => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ L: typeof import("leaflet"); map: import("leaflet").Map } | null>(null);
  const [dragging, setDragging] = useState(false);
  const handlers = useRef({ onPlace, onStation });
  handlers.current = { onPlace, onStation };

  useEffect(() => {
    let map: import("leaflet").Map | null = null, cancelled = false;
    void import("leaflet").then(module => {
      if (cancelled || !node.current) return;
      const L = module.default;
      // Zooming around the centre keeps the pin on the same spot.
      const instance = L.map(node.current, { center: cityCenter, zoom: 14, zoomControl: false, scrollWheelZoom: "center", touchZoom: "center", doubleClickZoom: "center" });
      map = instance;
      L.control.zoom({ position: "bottomright" }).addTo(instance);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' }).addTo(instance);
      const place = (at: import("leaflet").LatLng) => handlers.current.onPlace({ latitude: at.lat, longitude: at.lng });
      // moveend follows a drag, including any glide after a flick, so the centre read there is final.
      let dragged = false;
      instance.on("dragstart", () => { dragged = true; setDragging(true); });
      instance.on("moveend", () => { if (!dragged || (instance.dragging as unknown as { moving: () => boolean }).moving()) return; dragged = false; setDragging(false); place(instance.getCenter()); });
      instance.on("click", event => { instance.panTo(event.latlng); place(event.latlng); });
      instance.on("keyup", event => { if ((event as unknown as { originalEvent: KeyboardEvent }).originalEvent.key.startsWith("Arrow")) place(instance.getCenter()); });
      setReady({ L, map: instance });
    });
    return () => { cancelled = true; map?.remove(); };
  }, []);

  // Move to a point chosen elsewhere (search result or current location).
  useEffect(() => {
    if (!ready || !point || route) return;
    const target = ready.L.latLng(point.latitude, point.longitude);
    if (ready.map.distance(ready.map.getCenter(), target) > 1) ready.map.setView(target, Math.max(ready.map.getZoom(), 16));
  }, [ready, point, route]);

  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    const layer = L.layerGroup().addTo(map);
    for (const station of stations) {
      const at = station.coordinates.value;
      if (!at) continue;
      const marker = L.marker([at[0], at[1]], { title: station.name.value ?? "Police station", icon: L.divIcon({ className: "findit-station-icon", html: '<span class="findit-station-marker"></span>', iconSize: [30, 38], iconAnchor: [15, 35] }) }).addTo(layer);
      marker.on("click", () => handlers.current.onStation(station.id));
      if (station.id === selectedId) marker.getElement()?.classList.add("is-selected");
    }
    if (route && route.length > 1) {
      const line = L.polyline(route.map(([lat, lng]) => L.latLng(lat, lng)), { color: "#11786e", weight: 6, opacity: .9 }).addTo(layer);
      if (point) L.circleMarker([point.latitude, point.longitude], { radius: 9, color: "#fff", weight: 3, fillColor: "#dc6b36", fillOpacity: 1 }).addTo(layer);
      map.fitBounds(line.getBounds(), { padding: [32, 32] });
    }
    return () => { layer.remove(); };
  }, [ready, stations, selectedId, route, point]);

  return <>
    <div ref={node} className="station-map-canvas" role="region" aria-label="Move the map to put the pin on the spot"/>
    {!route && <div className={`center-pin${dragging ? " is-lifted" : ""}${point ? " is-set" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 32 42" width="36" height="47"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 26.5 16 41 16 41s15-14.500 15-25.200C31 7.600 24.300 1 16 1Z"/><circle cx="16" cy="16" r="5.500"/></svg>
      <span className="center-pin-dot"/>
    </div>}
  </>;
}
