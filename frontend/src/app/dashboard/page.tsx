import type { Metadata } from "next";

import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const metadata: Metadata = {
  title: "Dashboard | Land Price Prediction",
  description: "User dashboard for land price prediction metrics and charts.",
};

export default function DashboardPage() {
  return <DashboardClient />;
}
