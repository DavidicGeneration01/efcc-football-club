import { saveAdminStoreProduct } from "@/lib/store/admin-products";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return saveAdminStoreProduct(request, id);
}
