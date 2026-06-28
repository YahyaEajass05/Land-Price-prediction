import type { Metadata } from "next";

import { AdminPredictionsClient } from "@/components/admin/AdminPredictionsClient";

export const metadata: Metadata = {
  title: "Manage Predictions | Land Price Prediction",
  description: "Admin prediction management for filtering, inspecting, and deleting saved prediction records.",
};

export default function AdminPredictionsPage() {
  return <AdminPredictionsClient />;
}
