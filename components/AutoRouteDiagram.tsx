"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import type { AutoTransferRoute } from "../lib/auto-transfer";
import { buildAutoRouteDiagram } from "../lib/auto-route-diagram";

type Props = {
  route: AutoTransferRoute;
  activeLegIndex?: number | null;
  onChangeOrigin?: () => void;
  onChangeDestination?: () => void;
};

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.2;

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}

export default function AutoRouteDiagram({ route, activeLegIndex = null, onChangeOrigin, onChangeDestination }: Props) {
  const data = useMemo(() => buildAutoRouteDiagram(route), [route]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<{ distance: number; scale: number } | null>(null);
  const baseHeight = Math.min(520, Math.max(190, data.contentHeight + 10));
  const [scale, setScale] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const scaleBeforeExpand = useRef(1);

  useLayoutEffect(() => {
    const nextFit = clampZoom(Math.min(1, (baseHeight - 10) / Math.max(1, data.contentHeight)));
    setFitScale(nextFit);
    setScale(nextFit);
  }, [baseHeight, data.contentHeight, route.key]);

  const changeZoom = useCallback((next: number) => {
    setScale(clampZoom(next));
  }, []);

  const expand = useCallback(() => {
    scaleBeforeExpand.current = scale;
    setScale(1);
    setExpanded(true);
  }, [scale]);

  const collapse = useCallback(() => {
    setExpanded(false);
    setScale(scaleBeforeExpand.current);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") collapse();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded, collapse]);

  const onTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 2) return;
    const a = event.touches[0];
    const b = event.touches[1];
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    pinchRef.current = { distance, scale };
  }, [scale]);

  const onTouchMove = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 2 || !pinchRef.current) return;
    const a = event.touches[0];
    const b = event.touches[1];
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinchRef.current.distance > 0) {
      event.preventDefault();
      setScale(clampZoom(pinchRef.current.scale * (distance / pinchRef.current.distance)));
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
  }, []);

  const style = { zoom: scale } as CSSProperties;

  return (
    <div className={["auto-route-diagram", expanded ? "is-expanded" : ""].filter(Boolean).join(" ")} data-auto-route="diagram">
      <div className="auto-route-toolbar">
        <span className="auto-route-toolbar-label">路線圖</span>
        <div className="auto-route-zoom" role="group" aria-label="路線圖縮放">
          <button
            type="button"
            className="auto-route-zoom-button"
            aria-label="縮細路線圖"
            data-auto-route-zoom="out"
            onClick={() => changeZoom(scale - ZOOM_STEP)}
          >
            −
          </button>
          <span className="auto-route-zoom-level" aria-live="polite">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className="auto-route-zoom-button"
            aria-label="放大路線圖"
            data-auto-route-zoom="in"
            onClick={() => changeZoom(scale + ZOOM_STEP)}
          >
            ＋
          </button>
          <button
            type="button"
            className="auto-route-fit"
            data-auto-route-zoom="fit"
            onClick={() => changeZoom(fitScale)}
          >
            全覽
          </button>
          <button
            type="button"
            className="auto-route-fullscreen"
            data-auto-route-fullscreen={expanded ? "off" : "on"}
            aria-label={expanded ? "縮細路線圖" : "全畫面顯示路線圖"}
            onClick={expanded ? collapse : expand}
          >
            {expanded ? "縮細" : "全畫面"}
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="auto-route-viewport"
        style={{ height: `${baseHeight}px` }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div className="auto-route-canvas" style={{ ...style, height: `${data.contentHeight}px` }}>
          {data.legs.map((leg) => {
            const top = leg.startTop;
            const bottom = leg.endTop;
            if (bottom <= top) return null;
            return (
              <div
                key={`track-${leg.legIndex}`}
                className="auto-route-track"
                style={{ top, height: bottom - top, background: leg.color }}
                aria-hidden="true"
              />
            );
          })}

          {data.points.map((point, index) => (
            point.kind === "transfer" && (
              <div
                key={`cross-${point.key}`}
                className="auto-route-cross"
                style={{ top: point.top }}
                aria-hidden="true"
              />
            )
          ))}

          {data.points.map((point, index) => {
            const previous = data.points[index - 1];
            if (!point.transfer || !previous || previous.name === point.name) return null;
            return (
              <div
                key={`walk-${point.key}`}
                className="auto-route-walk-line"
                style={{ top: previous.top, height: point.top - previous.top }}
                aria-hidden="true"
              />
            );
          })}

          {data.points.map((point, index) => {
            const isTransfer = point.kind === "transfer";
            return (
              <div
                key={`dot-${point.key}`}
                className={[
                  "auto-route-dot",
                  isTransfer ? "is-transfer" : "",
                  point.kind === "origin" ? "is-origin" : "",
                  point.kind === "destination" ? "is-destination" : "",
                ].filter(Boolean).join(" ")}
                style={{ top: point.top, color: point.color }}
                aria-hidden="true"
              />
            );
          })}

          {data.points.map((point, index) => {
            const isTransfer = point.kind === "transfer";
            const isActive = activeLegIndex !== null && point.legIndex === activeLegIndex;
            const isPassed = activeLegIndex !== null && point.legIndex < activeLegIndex;
            return (
              <div
                key={`row-${point.key}`}
                className={[
                  "auto-route-row",
                  `is-${point.kind}`,
                  isActive ? "is-active" : "",
                  isPassed ? "is-passed" : "",
                ].filter(Boolean).join(" ")}
                style={{ top: point.top }}
                data-auto-route-station={point.name}
              >
                {isTransfer && (
                  <span className="auto-route-transfer-badge">
                    {point.transfer?.sameName ? "轉車站" : "步行轉車"}
                  </span>
                )}
                {point.kind === "origin" && <span className="auto-route-role">上車站</span>}
                {point.kind === "destination" && <span className="auto-route-role">落車站</span>}
                <span className="auto-route-name">{point.name}</span>
                {point.transfer && (
                  <span className="auto-route-walk-note">
                    {point.transfer.sameName
                      ? `站內步行約 ${Math.round(point.transfer.distanceM)} 米`
                      : `由 ${point.transfer.from.name} 步行約 ${Math.round(point.transfer.distanceM)} 米`}
                  </span>
                )}
              </div>
            );
          })}

          {data.legs.map((leg) => {
            const top = leg.startTop;
            const isActive = activeLegIndex === leg.legIndex;
            return (
              <span
                key={`label-${leg.legIndex}`}
                className={["auto-route-line-label", isActive ? "is-active" : ""].filter(Boolean).join(" ")}
                style={{ top, color: leg.color }}
                title={`${leg.company} · ${leg.line}`}
              >
                {leg.label}
                {isActive ? " · 現在" : ""}
              </span>
            );
          })}
        </div>
      </div>

      <p className="auto-route-hint">{expanded ? "全畫面模式 · 雙指縮放 · 拖動睇全程；按「縮細」返回" : "雙指縮放 · 拖動睇全程；按「全覽」一次睇晒，或按「全畫面」放大"}</p>

      {expanded && onChangeOrigin && onChangeDestination && (
        <div className="auto-route-fullscreen-actions" aria-label="行程起點及落車點">
          <button
            type="button"
            data-auto-route-fullscreen-action="origin"
            onClick={() => {
              collapse();
              onChangeOrigin();
            }}
          >
            起點 · {route.origin.name}
          </button>
          <button
            type="button"
            data-auto-route-fullscreen-action="destination"
            onClick={() => {
              collapse();
              onChangeDestination();
            }}
          >
            落車點 · {route.destination.name}
          </button>
        </div>
      )}
    </div>
  );
}
