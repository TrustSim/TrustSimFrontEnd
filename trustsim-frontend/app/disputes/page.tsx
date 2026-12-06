import Navbar from "@/components/layout/Navbar";
import { DisputesHome } from "@/components/disputes/DisputePages";
export default async function Page({ searchParams }: { searchParams: Promise<{ tradeId?: string }> }) {
  const { tradeId } = await searchParams;
  return <><Navbar /><main className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-28"><DisputesHome tradeId={tradeId} /></main></>;
}
