import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "Tandem",
    short_name: "Tandem",
    description: "Couple budget tracker with private trackers for each partner.",
    start_url: "/home",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fff7e8",
    theme_color: "#ffc531",
    icons: [
      { src: "/pwa-icon?s=192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon?s=512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon?s=512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
