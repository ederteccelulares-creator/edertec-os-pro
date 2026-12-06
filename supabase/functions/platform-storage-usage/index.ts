import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

type BucketInfo = { id: string; name: string; public: boolean; file_size_limit: number | null };
type CompanyInfo = { id: string; name: string };
type Usage = { files: number; bytes: number; photos: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; } catch { return undefined; } })();
  if (!url || !serviceKey) return json({ error: "Storage monitor is not configured." }, 503);

  const authorization = req.headers.get("Authorization") || "";
  const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const jwt = bearerMatch?.[1]?.trim() || "";
  if (!jwt) return json({ error: "Authentication required." }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData.user) return json({ error: "Invalid session." }, 401);

  const { data: adminRecord, error: adminError } = await admin.from("platform_admins")
    .select("user_id").eq("user_id", userData.user.id).maybeSingle();
  if (adminError) return json({ error: "Could not verify administrator access." }, 500);
  if (!adminRecord) return json({ error: "Super Admin access required." }, 403);

  let diagnosticStage = "initialization";
  try {
    diagnosticStage = "list-buckets";
    // Use the supported Storage API. The internal storage schema is not exposed
    // through PostgREST on many Supabase projects.
    const [{ data: buckets, error: bucketsError }, { data: companies, error: companiesError }] = await Promise.all([
      admin.storage.listBuckets(),
      admin.from("companies").select("id,name").limit(2000),
    ]);
    if (bucketsError) throw bucketsError;
    if (companiesError) throw companiesError;

    const bucketList = (buckets || []) as BucketInfo[];
    diagnosticStage = "prepare-company-index";
    const names = new Map((companies || []).map((company: CompanyInfo) => [company.id, company.name]));
    const companyIds = new Set(names.keys());
    const totals = new Map<string, Usage>();
    let totalFiles = 0;
    let totalBytes = 0;
    let totalPhotos = 0;
    let filesWithoutSize = 0;
    let scannedObjects = 0;
    let truncated = false;
    const pageSize = 1000;
    const scanLimit = 100000;

    const addFile = (bucketId: string, path: string, metadataValue: unknown) => {
      const metadata = metadataValue && typeof metadataValue === "object"
        ? metadataValue as Record<string, unknown> : {};
      const rawSize = metadata.size ?? metadata.contentLength;
      const parsedSize = Number(rawSize ?? 0);
      const size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 0;
      if (rawSize === undefined || rawSize === null || !Number.isFinite(parsedSize)) filesWithoutSize += 1;
      const mime = String(metadata.mimetype || metadata.contentType || "").toLowerCase();
      const isPhoto = mime.startsWith("image/");
      totalFiles += 1;
      totalBytes += size;
      if (isPhoto) totalPhotos += 1;

      const parts = path.split("/").filter(Boolean);
      const firstFolder = parts[0] === "companies" ? parts[1] : parts[0];
      const companyId = firstFolder && companyIds.has(firstFolder) ? firstFolder : "sem-identificacao";
      const current = totals.get(companyId) || { files: 0, bytes: 0, photos: 0 };
      current.files += 1;
      current.bytes += size;
      if (isPhoto) current.photos += 1;
      totals.set(companyId, current);
      scannedObjects += 1;
    };

    for (const bucket of bucketList) {
      diagnosticStage = `scan-bucket:${bucket.id}`;
      const pendingFolders = [""];
      while (pendingFolders.length > 0) {
        const folder = pendingFolders.pop()!;
        diagnosticStage = `list-folder:${bucket.id}:${folder || "/"}`;
        let offset = 0;
        while (true) {
          const { data: entries, error } = await admin.storage.from(bucket.id).list(folder, {
            limit: pageSize,
            offset,
            sortBy: { column: "name", order: "asc" },
          });
          if (error) throw error;
          const rows = entries || [];
          for (const entry of rows) {
            const path = folder ? folder + "/" + entry.name : entry.name;
            // Storage list returns folders without an object id; files have an id.
            if (entry.id === null && !entry.metadata) {
              pendingFolders.push(path);
            } else {
              addFile(bucket.id, path, entry.metadata);
            }
            if (scannedObjects >= scanLimit) {
              truncated = true;
              break;
            }
          }
          if (truncated || rows.length < pageSize) break;
          offset += pageSize;
        }
        if (truncated) break;
      }
      if (truncated) break;
    }

    const byCompany = Array.from(totals.entries()).map(([companyId, usage]) => ({
      company_id: companyId,
      company_name: names.get(companyId) || "Arquivos sem empresa identificada",
      ...usage,
    })).sort((a, b) => b.bytes - a.bytes);

    return json({
      total_files: totalFiles,
      total_bytes: totalBytes,
      total_photos: totalPhotos,
      files_without_size: filesWithoutSize,
      buckets: bucketList.map((bucket) => ({
        id: bucket.id,
        name: bucket.name,
        is_public: bucket.public,
        file_size_limit: bucket.file_size_limit,
      })),
      companies: byCompany,
      scanned_at: new Date().toISOString(),
      truncated,
      scan_limit: scanLimit,
    });
  } catch (error) {
    const diagnosticMessage = error instanceof Error ? error.message : String(error);
    console.error("platform_storage_usage_failed", {
      stage: diagnosticStage,
      message: diagnosticMessage,
    });
    // This endpoint is Super Admin-only; expose a bounded diagnostic to help
    // support resolve the failing Storage operation without leaking credentials.
    return json({
      error: "Não foi possível consultar o armazenamento.",
      diagnostic_stage: diagnosticStage,
      diagnostic_reason: diagnosticMessage.slice(0, 240),
    }, 500);
  }
});
