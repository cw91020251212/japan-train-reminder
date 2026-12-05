import type { CSSProperties } from "react";
import type { FailureLine, RouteFailure } from "../lib/route-failure";
import { formatRouteDistance } from "../lib/route-failure";

function FailureLineView({ line, role }: { line: FailureLine; role: "上車" | "落車" }) {
  return (
    <div className="route-failure-line" style={{ "--failure-color": line.color } as CSSProperties}>
      <p className="route-failure-line-label">
        <span className="route-failure-role">{role}</span>
        <span>{line.line}</span>
      </p>
      <ol className="route-failure-stations">
        {line.stations.map((station, index) => (
          <li key={`${station.name}-${index}`} className={station.endpoint ? "is-endpoint" : ""}>
            <span className="route-failure-dot" style={{ borderColor: line.color, background: station.endpoint ? line.color : "#fff" }} aria-hidden="true" />
            <span className="route-failure-name">{station.name}</span>
            {station.endpoint && <strong className="route-failure-badge">{role}</strong>}
          </li>
        ))}
      </ol>
      {line.hiddenStops > 0 && <p className="route-failure-remaining">… 其餘 {line.hiddenStops} 站</p>}
    </div>
  );
}

export default function RouteFailureDiagram({ failure }: { failure: RouteFailure }) {
  if (!failure.origin && !failure.destination) return null;
  return (
    <div className="route-failure" data-route-failure={failure.kind}>
      <div className="route-failure-head">
        <span className="route-failure-mark" aria-hidden="true">×</span>
        <p className="route-failure-title">{failure.title}</p>
      </div>
      <div className="route-failure-diagram" data-route-failure-diagram="on">
        {failure.origin && <FailureLineView line={failure.origin} role="上車" />}
        <div className="route-failure-gap" role="img" aria-label="兩條線未能連接">
          <span className="route-failure-gap-line" aria-hidden="true" />
          <span className="route-failure-gap-mark" aria-hidden="true">✕</span>
          <span className="route-failure-gap-label">未找到連接</span>
          <span className="route-failure-gap-line" aria-hidden="true" />
        </div>
        {failure.destination && <FailureLineView line={failure.destination} role="落車" />}
      </div>
      {failure.approach && failure.kind !== "same-line-gap" && (
        <p className="route-failure-approach">
          最近：{failure.approach.from} ↔ {failure.approach.to} · {formatRouteDistance(failure.approach.distanceM)}
        </p>
      )}
      {failure.linePath && failure.linePath.length > 1 && (
        <p className="route-failure-path">最短：{failure.linePath.join(" → ")}</p>
      )}
      <details className="route-failure-details">
        <summary>詳細</summary>
        <p>{failure.detail}</p>
        <p>{failure.hint}</p>
      </details>
    </div>
  );
}
