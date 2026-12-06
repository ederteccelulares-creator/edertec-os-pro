import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; } catch { return ""; } })();
const admin = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

async function verifySignature(rawBody: string, signature: string, secret: string): Promise<boolean> {
  if (!secret || !signature.startsWith("sha256=")) return false;
  const hex = signature.slice(7);
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = new Uint8Array(hex.match(/.{2}/g)!.map(part => parseInt(part, 16)));
  return crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(rawBody));
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!admin) return new Response("Backend not configured", { status: 503 });
  const rawBody = await req.text();
  const signature = req.headers.get("x-coexy-signature") || "";
  const deliveryId = req.headers.get("webhook-id") || "";
  if (!deliveryId) return new Response("Missing webhook-id", { status: 400 });

  const { data: secrets, error: secretError } = await admin.rpc("get_platform_coexy_secrets");
  if (secretError || !secrets?.hmac_secret) return new Response("Webhook secret not configured", { status: 503 });
  if (!(await verifySignature(rawBody, signature, secrets.hmac_secret))) return new Response("Unauthorized", { status: 401 });

  let payload: Record<string, unknown>;
  try { payload = JSON.parse(rawBody); } catch { return new Response("Invalid JSON", { status: 400 }); }

  const persist = async () => {
    const eventType = typeof payload.event === "string" ? payload.event : "whatsapp_cloud_api";
    const { error } = await admin!.from("platform_coexy_webhook_events").upsert(
      { webhook_id: deliveryId, event_type: eventType, payload },
      { onConflict: "webhook_id", ignoreDuplicates: true },
    );
    if (error) console.error("coexy_webhook_persist_failed", error.code);
  };
  // Supabase Edge Runtime continues this work after the HTTP acknowledgement.
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(persist());
  else await persist();
  return new Response("OK", { status: 200 });
});
