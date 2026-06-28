import type { Metadata } from "next";

import { AdminModelMonitoringClient } from "@/components/admin/AdminModelMonitoringClient";

export const metadata: Metadata = {
  title: "Model Monitoring | Land Price Prediction",
  description: "Admin model monitoring for AI service health, latency, usage, and model metadata.",
};

export default function AdminModelMonitoringPage() {
  return <AdminModelMonitoringClient />;
}
