import { AdminComingSoon } from "@/components/admin/coming-soon";
import { requireStoreRole } from "@/lib/auth/require-store-role";

export default async function AdminStorePage() {
  await requireStoreRole();
  return (
    <AdminComingSoon
      title="Store"
      description="Product and order tools will be added once approved catalogue and commerce workflows are ready."
    />
  );
}
