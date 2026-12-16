"use client";

import React from "react";
import { PortalShell } from "@/components/admin/PortalShell";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="admin">{children}</PortalShell>;
}
