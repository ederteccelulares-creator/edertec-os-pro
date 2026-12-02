import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Método não permitido." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return respond({ error: "Sessão não informada." }, 401);

  let body: { company_id?: string; idempotency_key?: string; backup?: unknown };
  try { body = await req.json(); } catch { return respond({ error: "JSON inválido." }, 400); }

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!body.company_id || !uuidPattern.test(body.company_id)
      || !body.idempotency_key || !uuidPattern.test(body.idempotency_key)
      || !body.backup || typeof body.backup !== "object") {
    return respond({ error: "Empresa, chave de operação e arquivo de backup são obrigatórios." }, 400);
  }
  if (JSON.stringify(body.backup).length > 10 * 1024 * 1024) {
    return respond({ error: "O backup ultrapassa o limite de 10 MB." }, 413);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond({ error: "Serviço de restauração não configurado." }, 503);

  const publicClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await publicClient.auth.getUser(match[1]);
  if (authError || !authData.user) return respond({ error: "Sessão inválida ou expirada." }, 401);

  const backup = body.backup as {
    tables?: { company_phone_transaction_documents?: Array<{file_path?:string;mime_type?:string}> };
    attachments?: Array<{file_path?:string;mime_type?:string;content_base64?:string}>;
  };
  const documentRows = backup.tables?.company_phone_transaction_documents || [];
  const attachmentRows = backup.attachments || [];
  const allowedPaths = new Map(documentRows.map((row) => [row.file_path || "", row.mime_type || ""]));
  const uploadedPaths: string[] = [];
  let attachmentBytes = 0;

  try {
    for (const attachment of attachmentRows) {
      const path = attachment.file_path || "";
      const mimeType = attachment.mime_type || "";
      const encoded = attachment.content_base64 || "";
      const segments = path.split("/");
      if (!path.startsWith(body.company_id + "/") || segments.length !== 3
          || !uuidPattern.test(segments[1]) || allowedPaths.get(path) !== mimeType
          || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mimeType)
          || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
        throw new Error("O backup contém um anexo inválido ou não vinculado aos documentos da empresa.");
      }
      const binary = atob(encoded);
      attachmentBytes += binary.length;
      if (attachmentBytes > 7 * 1024 * 1024) throw new Error("Os anexos do backup ultrapassam 7 MB.");
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const folder = segments[0] + "/" + segments[1];
      const fileName = segments[2];
      const { data: existing, error: listError } = await adminClient.storage
        .from("phone-transaction-documents").list(folder, { search: fileName, limit: 10 });
      if (listError) throw new Error("Não foi possível verificar os anexos existentes: " + listError.message);
      if (existing?.some((item) => item.name === fileName)) continue;
      const { error: uploadError } = await adminClient.storage
        .from("phone-transaction-documents")
        .upload(path, bytes, { contentType: mimeType, upsert: false });
      if (uploadError) throw new Error("Não foi possível restaurar um anexo: " + uploadError.message);
      uploadedPaths.push(path);
    }

    const { data, error } = await adminClient.rpc("restore_company_backup", {
      p_company_id: body.company_id,
      p_actor_user_id: authData.user.id,
      p_idempotency_key: body.idempotency_key,
      p_backup: body.backup,
    });
    if (error) {
      const status = /não autorizado|only a company owner|Only a company owner/i.test(error.message) ? 403 : 400;
      if (uploadedPaths.length) await adminClient.storage.from("phone-transaction-documents").remove(uploadedPaths);
      return respond({ error: error.message }, status);
    }
    return respond({ success: true, result: data });
  } catch (error) {
    if (uploadedPaths.length) await adminClient.storage.from("phone-transaction-documents").remove(uploadedPaths);
    return respond({ error: error instanceof Error ? error.message : "Não foi possível restaurar os anexos." }, 400);
  }
});
