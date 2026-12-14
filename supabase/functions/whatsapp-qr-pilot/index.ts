import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "https://edertecospro.com.br",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const events: Record<string, string> = {
  received: "Sua ordem de serviço foi recebida.",
  diagnosis: "Seu aparelho está em diagnóstico.",
  awaiting_approval: "Sua ordem de serviço aguarda sua aprovação.",
  approved: "O orçamento da sua ordem de serviço foi aprovado.",
  declined: "O orçamento da sua ordem de serviço foi recusado.",
  waiting_part: "Sua ordem de serviço está aguardando a chegada de uma peça.",
  in_repair: "O aparelho da sua ordem de serviço está em conserto.",
  ready_for_pickup: "Seu aparelho está pronto para retirada.",
  delivered: "Sua ordem de serviço foi entregue. Obrigado pela preferência!",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  if (!URL || !ANON || !SERVICE) return reply({ error: "backend_not_configured" }, 503);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "authentication_required" }, 401);
  const userClient = createClient(URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return reply({ error: "invalid_session" }, 401);
  const userId = authData.user.id;

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
  const action = typeof input.action === "string" ? input.action : "";

  if (action === "session_status") {
    const { data: allowed, error: allowError } = await admin
      .from("whatsapp_qr_pilot_admins").select("user_id")
      .eq("user_id", userId).eq("is_active", true).maybeSingle();
    if (allowError) return reply({ error: "authorization_check_failed" }, 500);
    if (!allowed) return reply({ error: "forbidden" }, 403);
    const { data, error } = await admin.from("whatsapp_qr_pilot_session")
      .select("status,phone_number_masked,last_connected_at,last_error_code,updated_at")
      .eq("singleton", true).maybeSingle();
    if (error) return reply({ error: "session_status_unavailable" }, 500);
    return reply({ session: data ?? { status: "disconnected" } });
  }

  if (action !== "enqueue") return reply({ error: "unsupported_action" }, 400);
  const orderId = typeof input.service_order_id === "string" ? input.service_order_id : "";
  const eventKey = typeof input.event_key === "string" ? input.event_key : "";
  const idempotencyKey = typeof input.idempotency_key === "string" ? input.idempotency_key : "";
  if (!orderId || !events[eventKey] || !/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
    return reply({ error: "invalid_request" }, 400);
  }

  const { data: order, error: orderError } = await admin.from("service_orders")
    .select("id,company_id,order_number,customer_id,status,customer_approval_decision")
    .eq("id", orderId).maybeSingle();
  if (orderError) return reply({ error: "order_lookup_failed" }, 500);
  if (!order) return reply({ error: "order_not_found" }, 404);

  const allowedByStatus: Record<string, string[]> = {
    received: ["received"],
    diagnosis: ["diagnosis"],
    awaiting_approval: ["waiting_approval"],
    approved: ["approved"],
    waiting_part: ["waiting_parts"],
    in_repair: ["in_repair"],
    ready_for_pickup: ["ready"],
    delivered: ["delivered"],
  };
  if (eventKey === "declined") {
    if (order.status !== "rejected" && order.customer_approval_decision !== "declined") {
      return reply({ error: "event_does_not_match_order_status" }, 409);
    }
  } else if (!allowedByStatus[eventKey]?.includes(order.status)) {
    return reply({ error: "event_does_not_match_order_status" }, 409);
  }

  const { data: membership, error: memberError } = await admin.from("company_members")
    .select("id").eq("company_id", order.company_id)
    .eq("user_id", userId).eq("is_active", true).maybeSingle();
  if (memberError) return reply({ error: "membership_check_failed" }, 500);
  if (!membership) return reply({ error: "forbidden" }, 403);

  const [{ data: company, error: companyError }, { data: customer, error: customerError }] =
    await Promise.all([
      admin.from("companies").select("name").eq("id", order.company_id).maybeSingle(),
      admin.from("customers").select("name,phone")
        .eq("id", order.customer_id).eq("company_id", order.company_id).maybeSingle(),
    ]);
  if (companyError || customerError) return reply({ error: "recipient_lookup_failed" }, 500);
  if (!company || !customer?.phone) return reply({ error: "customer_phone_missing" }, 422);

  let phone = customer.phone.replace(/\D/g, "");
  // Brazilian local numbers with DDD are normalized to E.164 country code 55.
  if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
  if (phone.length < 12 || phone.length > 15) return reply({ error: "invalid_customer_phone" }, 422);
  const message = `Olá, ${customer.name || "cliente"}! ${events[eventKey]}\nAssistência: ${company.name}\nOrdem de serviço: #${order.order_number}`;

  const { data: queued, error: queueError } = await admin.from("whatsapp_qr_message_outbox")
    .insert({
      company_id: order.company_id,
      service_order_id: order.id,
      event_key: eventKey,
      destination_phone: phone,
      message_body: message,
      idempotency_key: idempotencyKey,
      requested_by: userId,
    })
    .select("id,status,created_at").single();
  if (queueError?.code === "23505") return reply({ error: "duplicate_request" }, 409);
  if (queueError) return reply({ error: "enqueue_failed" }, 500);
  return reply({ queued });
});
