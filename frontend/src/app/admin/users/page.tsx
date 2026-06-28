import type { Metadata } from "next";

import { AdminUsersClient } from "@/components/admin/AdminUsersClient";

export const metadata: Metadata = {
  title: "Manage Users | Land Price Prediction",
  description: "Admin user management for creating accounts, changing roles, and controlling access.",
};

export default function AdminUsersPage() {
  return <AdminUsersClient />;
}
