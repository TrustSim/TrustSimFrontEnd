"use client";

import React from "react";
import { PortalShell } from "@/components/admin/PortalShell";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="staff">{children}</PortalShell>;
}
