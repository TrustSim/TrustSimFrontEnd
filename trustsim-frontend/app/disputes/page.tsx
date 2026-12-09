import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { DisputesHome } from "@/components/disputes/DisputePages";
import styles from "@/components/disputes/SoftCloudDetail.module.css";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tradeId?: string }>;
}) {
  const { tradeId } = await searchParams;
  return (
    <div className={styles.pageShell}>
      <Navbar />
      <main className={styles.pageMain}>
        <DisputesHome tradeId={tradeId} />
      </main>
      <Footer />
    </div>
  );
}
