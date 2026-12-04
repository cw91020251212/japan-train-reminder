"use client";

import { useEffect, useState } from "react";
import HkTripApp from "../components/HkTripApp";
import TripApp from "../components/TripApp";

type Place = "jp" | "hk";
const PLACES: { id: Place; label: string; note: string }[] = [
  { id: "jp", label: "日本", note: "全國鐵路。畫面開著才定位。" },
  { id: "hk", label: "香港", note: "港鐵。自動靜默追蹤，手動點站後備。" },
];

export default function Page() {
  const [place, setPlace] = useState<Place | null>(null);
  const selected = PLACES.find((item) => item.id === place);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("railmap_apply") === "1") setPlace("jp");
  }, []);

  if (selected) {
    const switchPlace = () => {
      if (window.confirm("換地方會停止目前行程。要換嗎？")) setPlace(null);
    };
    return <>
      <div className="place-bar">
        <span>{selected.label}</span>
        <button type="button" className="place-switch" onClick={switchPlace}>換地方</button>
      </div>
      {place === "hk" ? <HkTripApp /> : <TripApp />}
    </>;
  }

  return <main className="app">
    <header className="top">
      <p className="kicker">先選地方</p>
      <h1>終點前提醒</h1>
      <p>選擇使用日本或香港的鐵路提醒。</p>
    </header>
    <div className="results place-list">
      {PLACES.map((item) => <button key={item.id} type="button" className="place-pick" data-place={item.id} onClick={() => { if (item.id === "hk") window.location.assign("/hk/"); else setPlace(item.id); }}>
        <strong>{item.label}</strong>
        <small>{item.note}</small>
      </button>)}
    </div>
  </main>;
}
