import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OpenNotetaker",
    short_name: "Notetaker",
    description: "Notas de reuniones con IA en tu propio servidor",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    lang: "es",
    icons: [],
  };
}
