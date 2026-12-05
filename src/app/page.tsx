import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";
export default async function Page() {
  const profile = await getProfile();
  redirect(profile ? homeFor(profile) : "/login");
}
