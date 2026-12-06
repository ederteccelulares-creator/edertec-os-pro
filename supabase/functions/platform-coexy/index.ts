import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; } catch { return ""; } })();
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")
  || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default; } catch { return ""; } })();
const admin = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
const COEXY_API = "https://api.coexy.com.br/functions/v1/api";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function authorize(req: Request) {
  if (!admin || !ANON_KEY) return { ok: false as const, status: 503, message: "Backend não configurado." };
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return { ok: false as const, status: 401, message: "Autenticação necessária." };
  const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await userClient.auth.getUser(jwt);
  if (error || !data.user) return { ok: false as const, status: 401, message: "Sessão inválida." };
  const { data: isAdmin, error: checkError } = await userClient.rpc("is_platform_admin");
  if (checkError || isAdmin !== true) return { ok: false as const, status: 403, message: "Acesso exclusivo do Super Admin." };
  return { ok: true as const, userId: data.user.id };
}
async function secrets() {
  if (!admin) return null;
  const { data, error } = await admin.rpc("get_platform_coexy_secrets");
  if (error) throw new Error("Não foi possível consultar as credenciais Coexy.");
  return data || {};
}
async function save(userId: string, values: Record<string, unknown>) {
  if (!admin) throw new Error("Backend não configurado.");
  const val = (k: string) => typeof values[k] === "string" ? String(values[k]).trim() : "";
  const { error } = await admin.rpc("save_platform_coexy_config", {
    p_user_id: userId, p_api_key: val("api_key"), p_channel_token: val("channel_token"),
    p_hmac_secret: val("hmac_secret"), p_channel_id: val("channel_id"),
    p_phone_number_id: val("phone_number_id"), p_waba_id: val("waba_id"),
    p_connect_url: val("connect_url"), p_webhook_id: val("webhook_id"), p_webhook_url: val("webhook_url"),
  });
  if (error) throw new Error(error.message || "Não foi possível salvar a configuração Coexy.");
}
async function coexyRequest(path: string, apiKey: string, method = "GET", body?: unknown) {
  const response = await fetch(`${COEXY_API}${path}`, {
    method, headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const retry = response.headers.get("Retry-After");
    throw new Error((data as {error?:string})?.error || `Coexy respondeu HTTP ${response.status}${retry ? ` — tente novamente em ${retry}s` : ""}.`);
  }
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = await authorize(req);
  if (!auth.ok) return json({ error: auth.message }, auth.status);
  if (!admin) return json({ error: "Backend não configurado." }, 503);
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "settings";

  try {
    if (action === "settings" && req.method === "GET") {
      const { data, error } = await admin.rpc("get_platform_coexy_config_status");
      if (error) throw error;
      return json(data || {});
    }
    if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
    const input = await req.json().catch(() => null);
    if (!input || typeof input !== "object") return json({ error: "JSON inválido." }, 400);

    if (action === "settings") {
      await save(auth.userId, input as Record<string, unknown>);
      const { data } = await admin.rpc("get_platform_coexy_config_status");
      return json({ saved: true, status: data || {} });
    }

    if (action === "channels") {
      const current = await secrets();
      if (!current?.api_key) return json({ error: "Cadastre primeiro a COEXY_API_KEY." }, 400);
      const data = await coexyRequest("/channels", current.api_key);
      return json(data);
    }

    if (action === "create-channel") {
      const current = await secrets();
      if (!current?.api_key) return json({ error: "Cadastre primeiro a COEXY_API_KEY." }, 400);
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name.length < 2) return json({ error: "Informe um nome para o canal." }, 400);
      const channel = await coexyRequest("/channels", current.api_key, "POST", { name });
      await save(auth.userId, {
        channel_token: channel?.channel_token || "",
        channel_id: channel?.id || "",
        phone_number_id: channel?.phone_number_id || "",
        waba_id: channel?.waba_id || "",
        connect_url: channel?.connect_url || "",
      });
      return json({ channel });
    }

    if (action === "send-message") {
      const current = await secrets();
      if (!current?.channel_token || !current?.phone_number_id) {
        return json({ error: "Conecte um canal e confirme o channel_token e phone_number_id antes de enviar." }, 400);
      }
      const payload = input.payload;
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ error: "Informe um payload válido da WhatsApp Cloud API." }, 400);
      const response = await fetch(`https://api.coexy.com.br/functions/v1/meta-proxy/${encodeURIComponent(current.phone_number_id)}/messages`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${current.channel_token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const retry = response.headers.get("Retry-After");
        return json({ error: (result as {error?:string})?.error || `Meta Proxy respondeu HTTP ${response.status}${retry ? ` — aguarde ${retry}s` : ""}.`, details: result }, response.status);
      }
      return json(result);
    }

    if (action === "create-webhook") {
      const current = await secrets();
      if (!current?.api_key) return json({ error: "Cadastre primeiro a COEXY_API_KEY." }, 400);
      const name = typeof input.name === "string" ? input.name.trim() : "Edertec OS Pro";
      const webhookUrl = `${SUPABASE_URL}/functions/v1/coexy-webhook`;
      const events = Array.isArray(input.events) ? input.events.filter((e: unknown) => typeof e === "string") : ["messages", "smb_message_echoes", "channel_status_update", "channel_health_update"];
      const webhook = await coexyRequest("/webhooks", current.api_key, "POST", { name, url: webhookUrl, events });
      await save(auth.userId, { hmac_secret: webhook?.hmac_secret || "", webhook_id: webhook?.id || "", webhook_url: webhookUrl });
      return json({ webhook: { ...webhook, hmac_secret: undefined }, webhook_url: webhookUrl, secret_saved: Boolean(webhook?.hmac_secret) });
    }

    return json({ error: "Ação desconhecida." }, 404);
  } catch (error) {
    console.error("platform_coexy_error", error instanceof Error ? error.message : "unknown");
    return json({ error: error instanceof Error ? error.message : "Falha na integração Coexy." }, 400);
  }
});
