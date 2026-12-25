import type { Metadata, Viewport } from "next";
import { FeedbackProvider } from "./ui";

export const metadata: Metadata = {
  title: "Admin · Nigel Rimando",
  robots: { index: false, follow: false },
};

// viewport-fit=cover so the bottom bar and sheets can pad for the home indicator.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F3EE",
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-app min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <FeedbackProvider>{children}</FeedbackProvider>
    </div>
  );
}
