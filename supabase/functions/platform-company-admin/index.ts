import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const pinDigest = async (pin: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" },
    key,
    256,
  );
  const hex = (value: Uint8Array) =>
    Array.from(value).map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex(salt) + ":" + hex(new Uint8Array(bits));
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Método não permitido." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "Sessão não encontrada." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply({ error: "Função não configurada no Supabase." }, 500);

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = authorization.slice(7);
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  const actor = authData.user;
  if (authError || !actor) return reply({ error: "Sessão inválida ou expirada." }, 401);

  const { data: isPlatformAdmin, error: permissionError } = await authClient.rpc("is_platform_admin");
  if (permissionError || isPlatformAdmin !== true) {
    return reply({ error: "Acesso restrito ao Super Admin da plataforma." }, 403);
  }

  let body: { company_id?: string; name?: string; email?: string; password?: string; username?: string; pin?: string };
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Dados inválidos." }, 400);
  }

  const companyId = String(body.company_id || "").trim();
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const username = String(body.username || "").trim().toLowerCase();
  const pin = String(body.pin || "");

  if (!/^[0-9a-f-]{36}$/i.test(companyId)) return reply({ error: "Empresa inválida." }, 400);
  if (name.length < 2) return reply({ error: "Informe o nome completo do responsável." }, 400);
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply({ error: "Informe um e-mail válido." }, 400);
  }
  if (password.length < 8 || password.length > 128) return reply({ error: "A senha inicial deve ter entre 8 e 128 caracteres." }, 400);
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return reply({ error: "O usuário deve ter de 3 a 30 caracteres: letras, números, ponto, hífen ou underline." }, 400);
  }
  if (!/^\d{6}$/.test(pin)) return reply({ error: "O PIN deve conter exatamente 6 números." }, 400);

  const { data: company, error: companyError } = await adminClient
    .from("companies")
    .select("id,name")
    .eq("id", companyId)
    .maybeSingle();
  if (companyError || !company) return reply({ error: "Empresa não encontrada." }, 404);

  const { data: existingEmployee, error: employeeLookupError } = await adminClient
    .from("employees")
    .select("id")
    .eq("company_id", companyId)
    .ilike("username", username)
    .maybeSingle();
  if (employeeLookupError) return reply({ error: "Não foi possível validar o usuário informado." }, 500);
  if (existingEmployee) return reply({ error: "Este nome de usuário já está cadastrado nesta empresa." }, 409);

  const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, company_id: companyId, username },
  });
  if (createAuthError || !createdAuth.user) {
    const message = createAuthError?.message || "Não foi possível criar o usuário.";
    return reply({
      error: message.toLowerCase().includes("already been registered")
        ? "Este e-mail já possui uma conta no sistema. Use outro e-mail ou faça a vinculação pelo fluxo de usuários existente."
        : "Não foi possível criar o acesso: " + message,
    }, 400);
  }

  const userId = createdAuth.user.id;
  const rollback = async () => {
    await adminClient.from("employees").delete().eq("company_id", companyId).eq("user_id", userId);
    await adminClient.from("company_members").delete().eq("company_id", companyId).eq("user_id", userId);
    await adminClient.auth.admin.deleteUser(userId);
  };

  const { error: membershipError } = await adminClient.from("company_members").insert({
    company_id: companyId,
    user_id: userId,
    role: "admin",
    is_active: true,
  });
  if (membershipError) {
    await adminClient.auth.admin.deleteUser(userId);
    return reply({ error: "O convite foi criado, mas não foi possível vincular o administrador à empresa: " + membershipError.message }, 500);
  }

  const { error: insertEmployeeError } = await adminClient.from("employees").insert({
    company_id: companyId,
    user_id: userId,
    name,
    email,
    username,
    is_active: true,
  });
  if (insertEmployeeError) {
    await rollback();
    return reply({ error: "Não foi possível criar o perfil do administrador: " + insertEmployeeError.message }, 500);
  }

  const hashedPin = await pinDigest(pin);
  const { error: pinError } = await adminClient.rpc("set_employee_pin_secure", {
    p_company_id: companyId,
    p_user_id: userId,
    p_pin: pin,
    p_pin_hash: hashedPin,
  });
  if (pinError) {
    await rollback();
    const duplicatePin = pinError.message?.includes("USERNAME_PIN_ALREADY_USED_BY_ANOTHER_COMPANY");
    return reply({
      error: duplicatePin
        ? "Este PIN já está sendo utilizado em outra empresa. Escolha outro PIN."
        : "Não foi possível configurar o PIN com segurança.",
    }, duplicatePin ? 409 : 500);
  }

  return reply({
    success: true,
    message: "Usuário criado com e-mail confirmado automaticamente. O acesso já está liberado com a senha inicial definida pelo Super Admin.",
    email,
  });
});
