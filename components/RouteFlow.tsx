"use client";

import { useEffect, useRef } from "react";
import type { LineGeom } from "../lib/geo";
import { flowRoles } from "../lib/flow";

export default function RouteFlow({
  line,
  here,
  nextIndex,
  destinationIndex,
  chainage,
  frontier,
}: {
  line: LineGeom;
  here: number | null;
  nextIndex: number | null;
  destinationIndex: number | null;
  chainage: number | null;
  frontier: number | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const roles = flowRoles({
    count: line.stations.length,
    here,
    next: nextIndex,
    destination: destinationIndex,
  });
  const between =
    here === null && frontier !== null && frontier + 1 < line.stations.length ? frontier : null;
  const span = between === null ? 0 : line.chainageM[between + 1] - line.chainageM[between];
  const fraction =
    between === null || chainage === null || span <= 0
      ? 0
      : Math.min(1, Math.max(0, (chainage - line.chainageM[between]) / span));

  useEffect(() => {
    const root = rootRef.current;
    const current = root?.querySelector("[data-flow-here], [data-flow-next]") as HTMLElement | null;
    const dest = root?.querySelector("[data-flow-dest]") as HTMLElement | null;
    if (!root || !current) return;
    const destRight = dest ? dest.offsetLeft + dest.offsetWidth + 8 : current.offsetLeft + current.offsetWidth;
    const span = destRight - current.offsetLeft;
    const left = span <= root.clientWidth ? current.offsetLeft - 12 : current.offsetLeft - (root.clientWidth - current.offsetWidth) / 2;
    root.scrollTo({ left: Math.max(0, left) });
  }, [here, nextIndex, destinationIndex]);

  return (
    <div className="mtr-progress" ref={rootRef} data-flow="on">
      {line.stations.map((station, index) => {
        const role = roles[index];
        const label = role.here ? "目前位置" : role.next ? "下一站" : role.destination ? "終點" : role.passed ? "已過" : "";
        const future = !role.passed && !role.here && !role.next && !role.destination;
        return (
          <div className="mtr-stop-wrap" key={`${station.name}-${index}`}>
            {index > 0 && (
              <div
                className={["mtr-link", roles[index].passed || roles[index].here ? "complete" : "", between === index - 1 ? "between" : ""].filter(Boolean).join(" ")}
                data-flow-you={between === index - 1 ? "between" : undefined}
                style={between === index - 1 ? { ["--you" as string]: String(fraction) } : undefined}
              />
            )}
            <div
              className={["mtr-stop", role.passed ? "passed" : "", role.here ? "here" : "", role.next ? "next" : "", role.destination ? "dest" : "", future ? "future" : ""].filter(Boolean).join(" ")}
              data-flow-here={role.here ? station.name : undefined}
              data-flow-next={role.next ? station.name : undefined}
              data-flow-dest={role.destination ? station.name : undefined}
            >
              <div className="mtr-node" />
              <b>{station.name}</b>
              {label && <small>{label}</small>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
