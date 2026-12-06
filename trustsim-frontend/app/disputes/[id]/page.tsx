import Navbar from "@/components/layout/Navbar";
import { DisputePage } from "@/components/disputes/DisputePages";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <><Navbar /><main className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-28"><DisputePage id={id} /></main></>;
}
