import type { Metadata } from "next";

import { PredictionHistoryClient } from "@/components/history/PredictionHistoryClient";

export const metadata: Metadata = {
  title: "Prediction History | Land Price Prediction",
  description: "Review saved land valuation predictions, filters, and outcomes.",
};

export default function HistoryPage() {
  return <PredictionHistoryClient />;
}
