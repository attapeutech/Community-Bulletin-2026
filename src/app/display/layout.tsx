import type { Metadata, Viewport } from "next";

// Display screens: when added to an iPhone/iPad home screen, open full screen without browser bars.
// The manifest has no start_url, so each store's screen opens to its own page.
export const metadata: Metadata = {
  title: { absolute: "CommunityBulletin Display" },
  robots: { index: false, follow: false },  // store screens, not for search results
  manifest: "/display.webmanifest",
  appleWebApp: {
    capable: true,
    title: "CB Display",
    statusBarStyle: "black-translucent",
  },
  // Older iOS versions only recognise Apple's own tag
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#0A1A2E",
  viewportFit: "cover",
};

// If the screen's code never starts (e.g. the TV computer's internet dropped while the page was
// loading after a restart), the screen would sit on the black loading page for good. This plain
// script runs without the rest of the page's code and reloads after a minute unless the screen
// has started (src/app/display/[slug]/page.tsx sets window.__cbDisplayReady when it does).
const SELF_RELOAD = "setTimeout(function(){if(!window.__cbDisplayReady)location.reload()},60000)";

export default function DisplayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SELF_RELOAD }} />
      {children}
    </>
  );
}
