export function isSupplierAuthIdentity(
  metadata: Record<string, unknown> | null | undefined,
  supplierId: string,
  companyId: string,
): boolean {
  return metadata?.eparts_supplier === true &&
    metadata.supplier_id === supplierId &&
    metadata.company_id === companyId;
}
