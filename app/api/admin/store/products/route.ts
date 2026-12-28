import { saveAdminStoreProduct } from "@/lib/store/admin-products";

export async function POST(request: Request) {
  return saveAdminStoreProduct(request, null);
}
