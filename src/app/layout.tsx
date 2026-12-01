import type { Metadata } from "next";
import "./globals.css";
import "./dashboard.css";
export const metadata: Metadata = {
  title: "Summit Pines | Holiday Operations Intelligence",
  description:
    "Browser-local call center analytics and illustrative planning.",
  icons: { icon: { url: "/summit-pines-mark.svg", type: "image/svg+xml" } },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
