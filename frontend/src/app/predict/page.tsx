import type { Metadata } from "next";

import { PredictionClient } from "@/components/prediction/PredictionClient";

export const metadata: Metadata = {
  title: "Predict Land Price | Land Price Prediction",
  description: "Create a land valuation prediction using the connected FastAPI model service.",
};

export default function PredictPage() {
  return <PredictionClient />;
}
