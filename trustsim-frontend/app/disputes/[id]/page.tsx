import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { DisputePage } from "@/components/disputes/DisputePages";
import styles from "@/components/disputes/SoftCloudDetail.module.css";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className={styles.pageShell}>
      <Navbar />
      <main className={styles.pageMain}>
        <DisputePage id={id} />
      </main>
      <Footer />
    </div>
  );
}
