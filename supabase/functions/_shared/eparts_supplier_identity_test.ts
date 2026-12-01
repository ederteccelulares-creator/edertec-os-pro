import { isSupplierAuthIdentity } from "./eparts_supplier_identity.ts";

Deno.test("accepts only the exact supplier and company identity", () => {
  const valid = {
    eparts_supplier: true,
    supplier_id: "supplier-a",
    company_id: "company-a",
  };
  if (!isSupplierAuthIdentity(valid, "supplier-a", "company-a")) {
    throw new Error("Expected matching supplier identity to be accepted");
  }
  if (isSupplierAuthIdentity(valid, "supplier-b", "company-a")) {
    throw new Error("A different supplier must be rejected");
  }
  if (isSupplierAuthIdentity(valid, "supplier-a", "company-b")) {
    throw new Error("A different company must be rejected");
  }
  if (isSupplierAuthIdentity({ ...valid, eparts_supplier: false }, "supplier-a", "company-a")) {
    throw new Error("An account without supplier marker must be rejected");
  }
  if (isSupplierAuthIdentity(undefined, "supplier-a", "company-a")) {
    throw new Error("Missing metadata must be rejected");
  }
});
