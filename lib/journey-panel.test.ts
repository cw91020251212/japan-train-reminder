import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TicketJourneyPanel from "../components/TicketJourneyPanel";
import { applyOcrText } from "./ocr-match";

// The standalone Vitest runner uses classic JSX; Next handles the production JSX transform.
vi.stubGlobal("React", React);
function panel(origin: string | null, destination: string, trainName: string | null = null) {
  const onStart = vi.fn();
  const html = renderToStaticMarkup(React.createElement(TicketJourneyPanel, {
    ticket: { ...applyOcrText(""), departureStation: origin, arrivalStation: destination, trainName },
    destination, source: "map", onStart, onDiscard: vi.fn(), onDestinationChange: vi.fn(),
    onChooseOrigin: vi.fn(), onChooseDestination: vi.fn(),
  }));
  expect(onStart).not.toHaveBeenCalled();
  return html;
}
function expectResponsiveStart(html: string) {
  expect(html).toMatch(/data-ticket-start="gps"[^>]*data-start-ready="false"/);
  expect(html).not.toMatch(/data-ticket-start="gps"[^>]*disabled/);
  expect(html).not.toContain('data-ticket-start="manual"');
  expect(html).toContain('data-journey-discard="on"');
}

describe("visible journey next steps", () => {
  it("offers a map origin action and a responsive start when origin is missing", () => {
    const html = panel(null, "静岡");
    expect(html).toContain("在地圖揀上車站");
    expect(html).toContain('data-journey-reason="need-origin"');
    expectResponsiveStart(html);
  });
  it("shows stop confirmation rather than silently hiding the start for a map journey", () => {
    const html = panel("品川", "静岡");
    expect(html).toContain("下一步：核對這班車的停站");
    expect(html).toContain("我現在坐的是各站停車");
    expectResponsiveStart(html);
  });
  it("offers endpoint correction and explicit fallback for unsupported continuous geometry", () => {
    const html = panel("品川", "青梅");
    expect(html).toContain('data-journey-reason="coverage-unavailable"');
    expect(html).toContain("在地圖更改落車站");
    expect(html).toContain("更改上車站");
    expectResponsiveStart(html);
  });
  it("does not enable a journey with fewer than two calling-station gaps", () => {
    const html = panel("品川", "新横浜", "KODAMA 663");
    expect(html).toContain("不足兩個停站");
    expectResponsiveStart(html);
  });
  it("retains manual fallback for an official journey while GPS warning is unaccepted", () => {
    const html = panel("品川", "静岡", "KODAMA 663");
    expect(html).toMatch(/data-ticket-start="gps"[^>]*data-start-ready="false"/);
    expect(html).not.toMatch(/data-ticket-start="gps"[^>]*disabled/);
    expect(html).toContain('data-ticket-start="manual"');
    expect(html).toContain('data-journey-warning-station="三島"');
  });
});
