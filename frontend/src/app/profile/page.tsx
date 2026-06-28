import type { Metadata } from "next";

import { ProfileClient } from "@/components/profile/ProfileClient";

export const metadata: Metadata = {
  title: "Profile | Land Price Prediction",
  description: "Manage your account details and password for Land Price Prediction.",
};

export default function ProfilePage() {
  return <ProfileClient />;
}
