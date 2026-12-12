"use client";

import dynamic from "next/dynamic";

// The app reads localStorage and the local clock on first render, so it runs in the browser only.
const VyraApp = dynamic(() => import("./vyra-app"), {
  ssr: false,
  loading: () => <div className="vy-boot">Vyra</div>,
});

export default function ClientApp() {
  return <VyraApp />;
}
