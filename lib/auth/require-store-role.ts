import { requireStaffSession, type StaffRole } from "@/lib/auth/require-staff-role";

export const storeStaffRoles: readonly StaffRole[] = [
  "super_admin",
  "admin",
  "shop_manager"
];

export async function requireStoreSession(
  unauthorizedDestination = "/admin/login?error=unauthorized"
) {
  return requireStaffSession(storeStaffRoles, unauthorizedDestination);
}

export async function requireStoreRole(
  unauthorizedDestination = "/admin/login?error=unauthorized"
) {
  const { role } = await requireStoreSession(unauthorizedDestination);
  return role;
}
