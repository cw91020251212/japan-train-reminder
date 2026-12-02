"use client";

import { useEffect, useRef } from "react";
import { validateMapSelection, type MapSelection, type MapStationPoint } from "../lib/map-selection";

export default function StationMapPicker({ fixedOrigin, selection, destination, purpose = "destination", onSelect, onClose }: {
  fixedOrigin: string | null;
  selection: { origin: MapStationPoint | null; destination: MapStationPoint | null };
  destination: string;
  purpose?: "origin" | "destination";
  onSelect: (selection: MapSelection) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const previousOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      dialog?.close();
    };
  }, []);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === "jtr-map-close") { onClose(); return; }
      if (event.data?.type !== "jtr-map-destination") return;
      const parsed = validateMapSelection(event.data.selection);
      if (parsed) onSelect(parsed);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onSelect, onClose]);
  const params = new URLSearchParams();
  params.set("select", purpose);
  if (fixedOrigin) params.set("fixedOrigin", fixedOrigin);
  if (selection.origin && (!fixedOrigin || selection.origin.name === fixedOrigin)) {
    if (!fixedOrigin) params.set("origin", selection.origin.name);
    params.set("originIds", JSON.stringify(selection.origin.ids));
  }
  if (destination) params.set("destination", destination);
  if (selection.destination?.name === destination) params.set("destinationIds", JSON.stringify(selection.destination.ids));
  return <dialog ref={dialogRef} className="station-map-dialog" aria-labelledby="station-map-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="station-map-heading"><h2 id="station-map-title">{purpose === "origin" ? "揀上車站" : "在地圖揀站"}</h2><button type="button" className="secondary" autoFocus onClick={onClose} aria-label="關閉地圖">關閉</button></div>
    <iframe ref={frameRef} src={`/route-map/index.html?${params}`} title="直接點車站的日本地圖" allow="geolocation 'self'" />
  </dialog>;
}
