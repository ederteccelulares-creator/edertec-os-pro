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
const admin = SUPABASE_URL && SERVICE_KEY ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function authorize(req: Request) {
  if (!admin || !ANON_KEY) return { ok: false as const, status: 503, message: "Backend não configurado." };
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return { ok: false as const, status: 401, message: "Autenticação necessária." };
  const client = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser(jwt);
  if (error || !data.user) return { ok: false as const, status: 401, message: "Sessão inválida." };
  const { data: allowed, error: checkError } = await client.rpc("is_platform_admin");
  if (checkError || allowed !== true) return { ok: false as const, status: 403, message: "Acesso exclusivo do Super Admin." };
  return { ok: true as const };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = await authorize(req);
  if (!auth.ok) return json({ error: auth.message }, auth.status);
  if (!admin) return json({ error: "Backend não configurado." }, 503);
  const action = new URL(req.url).searchParams.get("action");
  try {
    if (action === "list" && req.method === "GET") {
      const users: Array<{id:string;email:string|null;created_at:string;email_confirmed_at:string|null;last_sign_in_at:string|null;user_metadata:Record<string,unknown>;app_metadata:Record<string,unknown>}> = [];
      for (let page = 1; page <= 5; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const batch = data.users || [];
        const ids = batch.map((u) => u.id);
        const { data: memberships, error: membershipError } = ids.length
          ? await admin.from("company_members").select("user_id,company_id,role,is_active").in("user_id", ids)
          : { data: [], error: null };
        if (membershipError) throw membershipError;
        users.push(...batch.map((u) => ({
          id:u.id, email:u.email || null, created_at:u.created_at,
          email_confirmed_at:u.email_confirmed_at || null, last_sign_in_at:u.last_sign_in_at || null,
          user_metadata:u.user_metadata || {}, app_metadata:u.app_metadata || {},
          company_memberships:(memberships || []).filter((m) => m.user_id === u.id)
            .map((m) => ({ company_id:m.company_id, role:m.role, is_active:m.is_active }))
        })));
        if (batch.length < 1000) break;
      }
      return json({ users });
    }
    if (action === "reset-password" && req.method === "POST") {
      const body = await req.json().catch(() => null);
      const userId = typeof body?.user_id === "string" ? body.user_id : "";
      const companyId = typeof body?.company_id === "string" ? body.company_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companyId)) {
        return json({ error: "Identificadores inválidos." }, 400);
      }
      const { data: found, error: findError } = await admin.auth.admin.getUserById(userId);
      if (findError || !found.user?.email) return json({ error: "Usuário com e-mail não encontrado." }, 404);
      const user = found.user;
      const { data: membership, error: membershipError } = await admin
        .from("company_members")
        .select("role,is_active")
        .eq("company_id", companyId)
        .eq("user_id", userId)
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership?.is_active || !["owner", "admin"].includes(String(membership.role || "").toLowerCase())) {
        return json({ error: "O usuário não possui vínculo ativo de proprietário ou administrador nesta empresa." }, 403);
      }
      const publicClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: resetError } = await publicClient.auth.resetPasswordForEmail(user.email);
      if (resetError) throw resetError;
      console.info("platform_company_password_reset_requested", { target_user_id: userId, company_id: companyId });
      return json({ sent: true });
    }
    if (action === "activate" && req.method === "POST") {
      const body = await req.json().catch(() => null);
      const userId = typeof body?.user_id === "string" ? body.user_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return json({ error: "Identificador de usuário inválido." }, 400);
      const { data: found, error: findError } = await admin.auth.admin.getUserById(userId);
      if (findError || !found.user) return json({ error: "Usuário não encontrado." }, 404);
      if (found.user.email_confirmed_at) return json({ activated: true, already_confirmed: true });
      const { error } = await admin.auth.admin.updateUserById(userId, { email_confirm: true });
      if (error) throw error;
      console.info("platform_user_email_confirmed", { target_user_id: userId });
      return json({ activated: true });
    }
    return json({ error: "Ação ou método não permitido." }, 405);
  } catch (error) {
    console.error("platform_user_activation_error", error instanceof Error ? error.message : "unknown");
    return json({ error: error instanceof Error ? error.message : "Falha ao processar cadastro." }, 400);
  }
});
