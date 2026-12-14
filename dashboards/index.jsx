// Landing page: go straight to the Seasons page (the home page).
import React from "react";
import { About } from "../components/ui.jsx";

export default function Landing({ dashboards }) {
  const seasons = (dashboards || []).find((d) => d.name === "seasons");
  React.useEffect(() => {
    if (window.parent !== window) {
      // inside the dev server's frame: ask the host to switch pages
      window.parent.postMessage({ type: "navigate", dashboard: "seasons", givens: {} }, "*");
    } else if (seasons && seasons.href) {
      window.location.replace(seasons.href);
    }
  }, [seasons]);
  return (
    <div style={{ fontFamily: "system-ui", padding: 24 }}>
      Opening <a href={seasons ? seasons.href : "#"}>Seasons</a>…
      <About rows={null} />
    </div>
  );
}
