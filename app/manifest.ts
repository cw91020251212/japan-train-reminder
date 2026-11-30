import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "終點前提醒",
    short_name: "終點提醒",
    description: "畫面開著時，在目的站前兩站提醒。地下沒有定位保證。",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f0e6",
    theme_color: "#141414",
    lang: "zh-Hant",
  };
}
