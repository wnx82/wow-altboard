import { DashboardShell } from "@/components/dashboard-shell";
import { requireSession } from "@/lib/auth/session";
import { loadPreferences } from "@/lib/preferences/store";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  // Ce contrôle ne protège que l'en-tête : chaque page refait le sien (voir requireSession).
  const session = await requireSession();
  const { pins } = await loadPreferences(session.userId);
  return (
    <DashboardShell email={session.email} pins={pins}>
      {children}
    </DashboardShell>
  );
}
