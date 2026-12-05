import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { AuthPage } from "@/components/auth-page";
export default async function Page() {
  if (!(await getProfile()))
    redirect(
      "/login?error=El%20enlace%20ha%20caducado.%20Pide%20uno%20nuevo%20a%20Jhon.",
    );
  return <AuthPage mode="activate" />;
}
