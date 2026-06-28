import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Land Price Prediction",
  description: "Secure frontend for land price prediction and property valuation workflows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
