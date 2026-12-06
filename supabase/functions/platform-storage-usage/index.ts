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

  let stage = "read-environment";
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
      || (() => {
        try {
          const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
          return parsed.default || parsed.service_role || parsed.secret_key;
        } catch { return undefined; }
      })();
    if (!url || !serviceKey) {
      return json({ error: "Storage monitor is not configured.", diagnostic_stage: stage }, 503);
    }

    stage = "read-authorization";
    const authorization = req.headers.get("Authorization") || "";
    const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
    const jwt = bearerMatch?.[1]?.trim() || "";
    if (!jwt) return json({ error: "Authentication required.", diagnostic_stage: stage }, 401);

    stage = "initialize-admin-client";
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")
      || (() => {
        try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default || ""; }
        catch { return ""; }
      })();
    if (!anonKey) {
      return json({ error: "Public API key is not configured.", diagnostic_stage: "initialize-user-client" }, 503);
    }

    stage = "validate-user-session";
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !userData.user) {
      return json({ error: "Invalid session.", diagnostic_stage: stage, diagnostic_reason: userError?.message || "No user returned." }, 401);
    }

    stage = "verify-platform-admin";
    const { data: isPlatformAdmin, error: adminError } = await userClient.rpc("is_platform_admin");
    if (adminError) {
      console.error("platform_storage_admin_check_failed", { code: adminError.code, message: adminError.message });
      return json({ error: "Could not verify administrator access.", diagnostic_stage: stage, diagnostic_reason: adminError.message.slice(0, 220) }, 500);
    }
    if (isPlatformAdmin !== true) return json({ error: "Super Admin access required.", diagnostic_stage: stage }, 403);

    stage = "list-buckets-and-companies";
    const [{ data: buckets, error: bucketsError }, { data: companies, error: companiesError }] = await Promise.all([
      admin.storage.listBuckets(),
      admin.from("companies").select("id,name").limit(2000),
    ]);
    if (bucketsError) throw new Error("Storage listBuckets: " + bucketsError.message);
    if (companiesError) throw new Error("Companies query: " + companiesError.message);

    const bucketList = (buckets || []) as BucketInfo[];
    const names = new Map((companies || []).map((company: CompanyInfo) => [company.id, company.name]));
    const companyIds = new Set(names.keys());
    const totals = new Map<string, Usage>();
    let totalFiles = 0, totalBytes = 0, totalPhotos = 0, filesWithoutSize = 0, scannedObjects = 0, truncated = false;
    const pageSize = 1000, scanLimit = 100000;

    const addFile = (path: string, metadataValue: unknown) => {
      const metadata = metadataValue && typeof metadataValue === "object" ? metadataValue as Record<string, unknown> : {};
      const rawSize = metadata.size ?? metadata.contentLength;
      const parsedSize = Number(rawSize ?? 0);
      const size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 0;
      if (rawSize === undefined || rawSize === null || !Number.isFinite(parsedSize)) filesWithoutSize++;
      const mime = String(metadata.mimetype || metadata.contentType || "").toLowerCase();
      const isPhoto = mime.startsWith("image/");
      totalFiles++; totalBytes += size; if (isPhoto) totalPhotos++;
      const parts = path.split("/").filter(Boolean);
      const firstFolder = parts[0] === "companies" ? parts[1] : parts[0];
      const companyId = firstFolder && companyIds.has(firstFolder) ? firstFolder : "sem-identificacao";
      const current = totals.get(companyId) || { files: 0, bytes: 0, photos: 0 };
      current.files++; current.bytes += size; if (isPhoto) current.photos++;
      totals.set(companyId, current); scannedObjects++;
    };

    for (const bucket of bucketList) {
      const pendingFolders = [""];
      while (pendingFolders.length) {
        const folder = pendingFolders.pop()!;
        stage = "list-storage-folder:" + bucket.id + ":" + (folder || "/");
        let offset = 0;
        while (true) {
          const { data: entries, error } = await admin.storage.from(bucket.id).list(folder, {
            limit: pageSize, offset, sortBy: { column: "name", order: "asc" },
          });
          if (error) throw new Error("Storage list folder " + folder + ": " + error.message);
          const rows = entries || [];
          for (const entry of rows) {
            const path = folder ? folder + "/" + entry.name : entry.name;
            if (entry.id === null && !entry.metadata) pendingFolders.push(path);
            else addFile(path, entry.metadata);
            if (scannedObjects >= scanLimit) { truncated = true; break; }
          }
          if (truncated || rows.length < pageSize) break;
          offset += pageSize;
        }
        if (truncated) break;
      }
      if (truncated) break;
    }

    stage = "format-response";
    const byCompany = Array.from(totals.entries()).map(([companyId, usage]) => ({
      company_id: companyId, company_name: names.get(companyId) || "Arquivos sem empresa identificada", ...usage,
    })).sort((a, b) => b.bytes - a.bytes);

    return json({
      total_files: totalFiles, total_bytes: totalBytes, total_photos: totalPhotos, files_without_size: filesWithoutSize,
      buckets: bucketList.map(bucket => ({ id: bucket.id, name: bucket.name, is_public: bucket.public, file_size_limit: bucket.file_size_limit })),
      companies: byCompany, scanned_at: new Date().toISOString(), truncated, scan_limit: scanLimit,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error("platform_storage_usage_failed", { stage, message: reason });
    return json({ error: "Não foi possível consultar o armazenamento.", diagnostic_stage: stage, diagnostic_reason: reason.slice(0, 220) }, 500);
  }
});
