import { AdminWorkspace } from "@/components/admin/admin-workspace";
import { allStaffRoles, requireStaffSession } from "@/lib/auth/require-staff-role";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { role, user } = await requireStaffSession(allStaffRoles);

  return (
    <AdminWorkspace email={user.email ?? "EFCC staff"} role={role}>
      {children}
    </AdminWorkspace>
  );
}
