import { AuthPage } from "@/components/auth-page";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return <AuthPage error={error} />;
}
