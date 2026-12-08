"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(false);
  const postFullscreen = useCallback((on: boolean) => {
    frameRef.current?.contentWindow?.postMessage({ type: "jtr-map-fullscreen", on }, window.location.origin);
  }, []);
  const collapse = useCallback(() => {
    expandedRef.current = false;
    setExpanded(false);
    postFullscreen(false);
  }, [postFullscreen]);
  const toggleFullscreen = useCallback(() => {
    const next = !expandedRef.current;
    expandedRef.current = next;
    setExpanded(next);
    postFullscreen(next);
  }, [postFullscreen]);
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
      if (event.data?.type === "jtr-map-close") {
        if (expandedRef.current) collapse();
        else onClose();
        return;
      }
      if (event.data?.type === "jtr-map-fullscreen") {
        const next = event.data.on === true;
        expandedRef.current = next;
        setExpanded(next);
        return;
      }
      if (event.data?.type !== "jtr-map-destination") return;
      const parsed = validateMapSelection(event.data.selection);
      if (parsed) onSelect(parsed);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onSelect, onClose, collapse]);
  const params = new URLSearchParams();
  params.set("v", "selection-20261208");
  params.set("select", purpose);
  if (fixedOrigin) params.set("fixedOrigin", fixedOrigin);
  if (selection.origin && (!fixedOrigin || selection.origin.name === fixedOrigin)) {
    if (!fixedOrigin) params.set("origin", selection.origin.name);
    params.set("originIds", JSON.stringify(selection.origin.ids));
  }
  if (destination) params.set("destination", destination);
  if (selection.destination?.name === destination) params.set("destinationIds", JSON.stringify(selection.destination.ids));
  return <dialog ref={dialogRef} className={["station-map-dialog", expanded ? "is-expanded" : ""].filter(Boolean).join(" ")} aria-labelledby="station-map-title" onCancel={(event) => { event.preventDefault(); if (expandedRef.current) collapse(); else onClose(); }}>
    <div className="station-map-heading">
      <h2 id="station-map-title">{purpose === "origin" ? "揀上車站" : "在地圖揀站"}</h2>
      <div className="station-map-heading-actions">
        <button type="button" className="secondary station-map-fullscreen" data-station-map-fullscreen={expanded ? "off" : "on"} onClick={toggleFullscreen} aria-label={expanded ? "縮細地圖" : "全畫面顯示地圖"}>{expanded ? "縮細" : "全畫面"}</button>
        <button type="button" className="secondary" autoFocus onClick={onClose} aria-label="關閉地圖">關閉</button>
      </div>
    </div>
    <iframe ref={frameRef} src={`/route-map/index.html?${params}`} title="直接點車站的日本地圖" allow="geolocation 'self'" onLoad={() => postFullscreen(expandedRef.current)} />
  </dialog>;
}
