import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const outputRoot = process.env.BACKUP_STORAGE_DIR || "backup-output/storage";
if (!baseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
const safeSegment = (value) => {
  if (!value || value === "." || value === ".." || value.includes("\\0") || value.includes("/") || value.includes("\\")) {
    throw new Error("Unsafe storage path segment");
  }
  return value;
};
const encodePath = (value) => value.split("/").map(encodeURIComponent).join("/");
let totalFiles = 0;
let totalBytes = 0;

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Supabase Storage request failed (${response.status}): ${detail.slice(0, 500)}`);
  }
  return response;
}

async function downloadObject(bucket, objectPath) {
  const destination = path.resolve(outputRoot, bucket, ...objectPath.split("/").map(safeSegment));
  if (!destination.startsWith(path.resolve(outputRoot) + path.sep)) throw new Error("Storage path escaped output directory");
  await mkdir(path.dirname(destination), { recursive: true });
  const response = await request(`${baseUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodePath(objectPath)}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(destination, bytes, { flag: "wx" });
  totalFiles++;
  totalBytes += bytes.length;
}

async function walk(bucket, prefix = "") {
  let offset = 0;
  const limit = 1000;
  while (true) {
    const response = await request(`${baseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error(`Unexpected listing response for bucket ${bucket}`);
    for (const entry of entries) {
      const name = safeSegment(entry.name);
      const objectPath = prefix ? `${prefix}/${name}` : name;
      if (!entry.id && !entry.metadata) await walk(bucket, objectPath);
      else await downloadObject(bucket, objectPath);
    }
    if (entries.length < limit) break;
    offset += entries.length;
  }
}

const bucketsResponse = await request(`${baseUrl}/storage/v1/bucket`);
const buckets = await bucketsResponse.json();
if (!Array.isArray(buckets)) throw new Error("Unable to enumerate Supabase Storage buckets");
await mkdir(outputRoot, { recursive: true });
for (const bucket of buckets) {
  if (!bucket.name) throw new Error("Storage bucket without a name");
  console.log(`Backing up Storage bucket: ${bucket.name}`);
  await walk(bucket.name);
}
console.log(JSON.stringify({ buckets: buckets.length, files: totalFiles, bytes: totalBytes }));
