import { IpoDetailView } from "@/components/ipo/IpoDetailView";

export default async function IpoDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <IpoDetailView slug={decodeURIComponent(slug)} />;
}
