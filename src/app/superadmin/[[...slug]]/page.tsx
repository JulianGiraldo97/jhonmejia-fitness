import { WorkspacePage } from "@/components/workspace-page";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<{ cliente?: string; q?: string; entrenador?: string; calendar?: string }>;
}) {
  const [p, search] = await Promise.all([params, searchParams]);
  return (
    <WorkspacePage area="superadmin" slug={p.slug || []} search={search} />
  );
}
