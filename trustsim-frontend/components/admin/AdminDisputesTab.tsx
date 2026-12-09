"use client";
import { DisputeQueue } from "@/components/disputes/DisputeWorkspace";
export default function AdminDisputesTab({ ticketId }: { ticketId?: string }) {
  return <DisputeQueue key={ticketId} initialTicketId={ticketId} />;
}
