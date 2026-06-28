import type { Metadata } from "next";

import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";

export const metadata: Metadata = {
  title: "Admin | Land Price Prediction",
  description: "Administrative dashboard for users, predictions, and model monitoring.",
};

export default function AdminPage() {
  return <AdminDashboardClient />;
}
