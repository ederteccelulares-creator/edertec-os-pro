import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-signature, x-request-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function getApiKey(name: string): string | undefined {
  const direct = Deno.env.get(name);
  if (direct) return direct;
  const keys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (name === "SUPABASE_ANON_KEY" && keys) {
    try { return JSON.parse(keys).default; } catch { return undefined; }
  }
  return undefined;
}

function mapStatus(status: string): string {
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  if (status === "cancelled") return "cancelled";
  if (status === "refunded") return "refunded";
  if (status === "charged_back") return "charged_back";
  return "pending";
}

async function validSignature(req: Request, dataId: string, secret: string) {
  const signature = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  const parts = Object.fromEntries(signature.split(",").map((part) => {
    const [key, ...rest] = part.trim().split("=");
    return [key, rest.join("=")];
  }));
  if (!parts.ts || !parts.v1 || !requestId || !dataId) return false;
  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)));
  const hex = Array.from(digest).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== parts.v1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ parts.v1.toLowerCase().charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST" && !(req.method === "GET" && new URL(req.url).searchParams.get("action") === "settings")) return response({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default; } catch { return undefined; } })();
  if (!supabaseUrl || !serviceKey) return response({ error: "Billing backend is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  // Settings are available only to authenticated Super Admin accounts.
  if (action === "settings") {
    const authorization = req.headers.get("Authorization") || "";
    const jwt = authorization.replace(/^Bearer\s+/i, "");
    const anonKey = getApiKey("SUPABASE_ANON_KEY");
    if (!jwt || !anonKey) return response({ error: "Authentication required." }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !userData.user) return response({ error: "Invalid session." }, 401);
    const { data: isAdmin, error: adminCheckError } = await userClient.rpc("is_platform_admin");
    if (adminCheckError) {
      console.error("platform_admin_check_failed", { code: adminCheckError.code, message: adminCheckError.message });
      return response({ error: "Could not verify Super Admin access.", code: adminCheckError.code || "ADMIN_CHECK_FAILED" }, 500);
    }
    if (isAdmin !== true) {
      console.error("platform_admin_missing", { userId: userData.user.id });
      return response({ error: "Super Admin access required." }, 403);
    }

    if (req.method === "GET") {
      const { data, error } = await admin.rpc("get_platform_billing_config_status");
      if (error) return response({ error: "Could not load billing settings." }, 500);
      return response(data || { access_token_configured: false, webhook_secret_configured: false });
    }
    if (req.method === "POST") {
      let input: { access_token?: string; webhook_secret?: string };
      try { input = await req.json(); } catch { return response({ error: "Invalid JSON." }, 400); }
      const { data, error } = await admin.rpc("save_platform_billing_secrets", {
        p_user_id: userData.user.id,
        p_access_token: input.access_token || "",
        p_webhook_secret: input.webhook_secret || "",
      });
      if (error) return response({ error: error.message || "Could not save billing credentials." }, 400);
      return response(data || { configured: true });
    }
    return response({ error: "Method not allowed." }, 405);
  }

  const { data: storedSecrets } = await admin.rpc("get_platform_billing_secrets");
  const accessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN") || storedSecrets?.access_token;
  const webhookSecret = Deno.env.get("MERCADOPAGO_WEBHOOK_SECRET") || storedSecrets?.webhook_secret;
  if (!accessToken) return response({ error: "Mercado Pago access token is not configured." }, 503);

  if (action === "webhook") {
    if (!webhookSecret) return response({ error: "Webhook secret is not configured." }, 503);
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* query parameters may still identify the event */ }
    const data = (body.data && typeof body.data === "object") ? body.data as Record<string, unknown> : {};
    const dataId = String(url.searchParams.get("data.id") || data.id || "");
    if (!dataId) return response({ received: true });
    if (!await validSignature(req, dataId, webhookSecret)) return response({ error: "Invalid webhook signature." }, 401);

    const eventType = String(url.searchParams.get("type") || url.searchParams.get("topic") || body.type || "");
    if (eventType.includes("subscription_authorized_payment")) {
      const invoiceResponse = await fetch(`https://api.mercadopago.com/authorized_payments/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!invoiceResponse.ok) return response({ error: "Could not verify recurring invoice with Mercado Pago." }, 502);
      const invoice = await invoiceResponse.json();
      const preapprovalId = String(invoice.preapproval_id || "");
      if (!preapprovalId) return response({ received: true });
      const { data: recurring, error: recurringLookupError } = await admin.from("company_subscriptions")
        .select("id,plan_id").eq("provider", "mercadopago").eq("provider_subscription_id", preapprovalId).eq("billing_mode", "recurring").maybeSingle();
      if (recurringLookupError) return response({ error: "Recurring invoice lookup failed." }, 500);
      if (!recurring) return response({ received: true });
      const invoiceStatus = String(invoice.status || "");
      if (invoiceStatus === "approved") {
        const { data: planRow } = await admin.from("subscription_plans").select("billing_interval").eq("id", recurring.plan_id).maybeSingle();
        const nextEnd = new Date();
        if (planRow?.billing_interval === "monthly") nextEnd.setMonth(nextEnd.getMonth() + 1);
        else if (planRow?.billing_interval === "yearly") nextEnd.setFullYear(nextEnd.getFullYear() + 1);
        else return response({ error: "Recurring plan interval is invalid." }, 422);
        const { error: renewalError } = await admin.from("company_subscriptions").update({
          status: "active",
          starts_at: new Date().toISOString(),
          ends_at: nextEnd.toISOString(),
        }).eq("id", recurring.id);
        if (renewalError) return response({ error: "Could not extend recurring subscription." }, 500);
      }
      return response({ received: true });
    }

    if (eventType.includes("subscription_preapproval")) {
      const subscriptionResponse = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!subscriptionResponse.ok) return response({ error: "Could not verify subscription with Mercado Pago." }, 502);
      const mpSubscription = await subscriptionResponse.json();
      const externalReference = String(mpSubscription.external_reference || "");
      if (!externalReference) return response({ received: true });
      const mpStatus = String(mpSubscription.status || "pending");
      const localStatus = mpStatus === "authorized" ? "active" : mpStatus === "cancelled" ? "cancelled" : mpStatus === "paused" ? "paused" : "pending";
      const { data: localSubscription, error: subscriptionLookupError } = await admin.from("company_subscriptions")
        .select("id,plan_id,status").eq("external_reference", externalReference).eq("billing_mode", "recurring").maybeSingle();
      if (subscriptionLookupError) return response({ error: "Subscription lookup failed." }, 500);
      if (!localSubscription) return response({ received: true });
      const update: Record<string, unknown> = { status: localStatus, provider_subscription_id: String(mpSubscription.id), payer_email: String(mpSubscription.payer_email || "") };
      if (localStatus === "active" && localSubscription.status !== "active") {
        const { data: planRow } = await admin.from("subscription_plans").select("billing_interval").eq("id", localSubscription.plan_id).maybeSingle();
        const interval = planRow?.billing_interval;
        const end = new Date();
        if (interval === "monthly") end.setMonth(end.getMonth() + 1);
        else if (interval === "yearly") end.setFullYear(end.getFullYear() + 1);
        update.starts_at = new Date().toISOString();
        update.ends_at = interval === "monthly" || interval === "yearly" ? end.toISOString() : null;
      }
      const { error: subscriptionUpdateError } = await admin.from("company_subscriptions").update(update).eq("id", localSubscription.id);
      if (subscriptionUpdateError) return response({ error: "Could not update subscription status." }, 500);
      return response({ received: true });
    }

    const paymentResponse = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!paymentResponse.ok) return response({ error: "Could not verify payment with Mercado Pago." }, 502);
    const mp = await paymentResponse.json();
    const externalReference = String(mp.external_reference || "");
    if (!externalReference) return response({ received: true });
    const { data: localPayment, error: lookupError } = await admin
      .from("platform_payments")
      .select("id,amount,currency,company_id,plan_id,status")
      .eq("external_reference", externalReference)
      .maybeSingle();
    if (lookupError) return response({ error: "Payment lookup failed." }, 500);
    if (!localPayment) return response({ received: true });

    const amount = Number(mp.transaction_amount);
    const currency = String(mp.currency_id || "");
    if (Math.abs(amount - Number(localPayment.amount)) > 0.009 || currency !== localPayment.currency) {
      return response({ error: "Payment amount or currency mismatch." }, 422);
    }
    const mapped = mapStatus(String(mp.status || "pending"));
    const { data: finalized, error: finalizeError } = await admin.rpc("finalize_platform_payment", {
      p_payment_id: localPayment.id,
      p_provider_payment_id: String(mp.id),
      p_status: mapped,
      p_raw_status: String(mp.status || "unknown"),
    });
    if (finalizeError || finalized !== true) return response({ error: "Could not finalize payment." }, 500);
    return response({ received: true });
  }

  if (action === "refund-request" || action === "refund-review") {
    const authorization = req.headers.get("Authorization") || "";
    const jwt = authorization.replace(/^Bearer\\s+/i, "");
    const anonKey = getApiKey("SUPABASE_ANON_KEY");
    if (!jwt || !anonKey) return response({ error: "Authentication required." }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !userData.user) return response({ error: "Invalid session." }, 401);

    if (action === "refund-request") {
      if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);
      let input: { company_id?: string; payment_id?: string; reason?: string };
      try { input = await req.json(); } catch { return response({ error: "Invalid JSON." }, 400); }
      if (!input.company_id || !input.payment_id || !String(input.reason || "").trim()) return response({ error: "Informe o pagamento e o motivo da solicitação." }, 400);
      const { data: membership, error: membershipError } = await userClient.from("company_members")
        .select("role").eq("company_id", input.company_id).eq("user_id", userData.user.id).eq("is_active", true).maybeSingle();
      if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) return response({ error: "Somente o proprietário ou administrador da empresa pode solicitar reembolso." }, 403);
      const { data: payment, error: paymentError } = await admin.from("platform_payments")
        .select("id,company_id,status,provider_payment_id,amount,paid_at").eq("id", input.payment_id).eq("company_id", input.company_id).maybeSingle();
      if (paymentError || !payment) return response({ error: "Pagamento não encontrado para esta empresa." }, 404);
      if (payment.status !== "approved" || !payment.provider_payment_id) return response({ error: "Somente pagamentos confirmados podem receber solicitação de reembolso." }, 400);
      const { data: existing } = await admin.from("platform_refund_requests").select("id").eq("payment_id", payment.id).in("status", ["pending","approved"]).maybeSingle();
      if (existing) return response({ error: "Já existe uma solicitação em análise para este pagamento." }, 409);
      const { data: request, error: insertError } = await admin.from("platform_refund_requests").insert({
        company_id: input.company_id, payment_id: payment.id, requested_by: userData.user.id,
        reason: String(input.reason).trim().slice(0,2000), status: "pending",
      }).select("id,status,requested_at").single();
      if (insertError || !request) return response({ error: "Não foi possível registrar a solicitação." }, 500);
      return response({ request });
    }

    const { data: isAdmin, error: adminError } = await userClient.rpc("is_platform_admin");
    if (adminError || isAdmin !== true) return response({ error: "Aprovação exclusiva do Super Admin." }, 403);
    if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);
    let input: { request_id?: string; decision?: "approve" | "reject"; note?: string };
    try { input = await req.json(); } catch { return response({ error: "Invalid JSON." }, 400); }
    if (!input.request_id || !["approve","reject"].includes(String(input.decision))) return response({ error: "Informe a solicitação e a decisão." }, 400);
    const { data: refundRequest, error: requestError } = await admin.from("platform_refund_requests")
      .select("id,payment_id,status").eq("id", input.request_id).maybeSingle();
    if (requestError || !refundRequest) return response({ error: "Solicitação não encontrada." }, 404);
    if (refundRequest.status !== "pending") return response({ error: "Esta solicitação já foi analisada." }, 409);
    if (input.decision === "reject") {
      const { error } = await admin.from("platform_refund_requests").update({
        status: "rejected", reviewed_by: userData.user.id, reviewed_at: new Date().toISOString(),
        admin_note: String(input.note || "").slice(0,2000),
      }).eq("id", refundRequest.id).eq("status","pending");
      if (error) return response({ error: "Não foi possível registrar a recusa." }, 500);
      return response({ status: "rejected" });
    }
    const { data: payment, error: paymentError } = await admin.from("platform_payments")
      .select("id,provider_payment_id,amount,status").eq("id", refundRequest.payment_id).maybeSingle();
    if (paymentError || !payment || payment.status !== "approved" || !payment.provider_payment_id) return response({ error: "O pagamento não está elegível para reembolso." }, 409);
    const refundResponse = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(payment.provider_payment_id)}/refunds`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const refund = await refundResponse.json();
    if (!refundResponse.ok || !refund.id) {
      await admin.from("platform_refund_requests").update({ status: "failed", reviewed_by: userData.user.id, reviewed_at: new Date().toISOString(), admin_note: String(refund.message || input.note || "Falha no Mercado Pago").slice(0,2000) }).eq("id", refundRequest.id);
      return response({ error: "Mercado Pago não confirmou o reembolso.", details: refund.message || refund.status }, 502);
    }
    await admin.from("platform_refund_requests").update({
      status: "refunded", reviewed_by: userData.user.id, reviewed_at: new Date().toISOString(),
      admin_note: String(input.note || "").slice(0,2000), provider_refund_id: String(refund.id),
      refunded_amount: Number(refund.amount || payment.amount),
    }).eq("id", refundRequest.id);
    await admin.from("platform_payments").update({ status: "refunded", raw_status: "refunded_by_super_admin" }).eq("id", payment.id);
    return response({ status: "refunded", refund_id: String(refund.id), amount: Number(refund.amount || payment.amount) });
  }

  // Checkout creation requires a real signed-in user. Never trust company_id or price from the browser.
  const authorization = req.headers.get("Authorization") || "";
  const jwt = authorization.replace(/^Bearer\s+/i, "");
  const anonKey = getApiKey("SUPABASE_ANON_KEY");
  if (!jwt || !anonKey) return response({ error: "Authentication required." }, 401);
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
  if (userError || !userData.user) return response({ error: "Invalid session." }, 401);

  let input: { company_id?: string; plan_id?: string; billing_mode?: "one_time" | "recurring" };
  try { input = await req.json(); } catch { return response({ error: "Invalid JSON." }, 400); }
  if (!input.company_id || !input.plan_id) return response({ error: "Choose a company and plan." }, 400);
  const billingMode = input.billing_mode === "recurring" ? "recurring" : "one_time";

  // Read the signed-in user's own active membership through their authenticated session.
  // The company_members RLS policy intentionally allows this read only for auth.uid().
  const { data: membership, error: membershipError } = await userClient.from("company_members")
    .select("role").eq("company_id", input.company_id).eq("user_id", userData.user.id).eq("is_active", true).maybeSingle();
  if (membershipError) {
    console.error("company_membership_lookup_failed", { code: membershipError.code, message: membershipError.message });
    return response({ error: "Could not verify company membership.", code: membershipError.code || "MEMBERSHIP_LOOKUP_FAILED" }, 500);
  }
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return response({ error: "Only an active company owner or administrator can purchase a plan." }, 403);
  }
  // The authenticated membership above is the authorization boundary for this company.
  // Do not query companies directly here: tenant RLS intentionally blocks that table.
  const company = { id: input.company_id, name: "Edertec OS Pro" };
  const { data: plan } = await admin.from("subscription_plans")
    .select("id,name,price,billing_interval,is_active").eq("id", input.plan_id).eq("is_active", true).maybeSingle();
  if (!plan || Number(plan.price) <= 0) return response({ error: "Selected plan is unavailable." }, 400);

  const siteUrl = Deno.env.get("BILLING_SITE_URL") || "https://edertecospro.com.br";

  if (billingMode === "recurring") {
    const payerEmail = String(userData.user.email || "").trim();
    if (!payerEmail) return response({ error: "A conta precisa ter um e-mail válido para ativar a cobrança recorrente." }, 400);
    const frequency = plan.billing_interval === "monthly" ? 1 : plan.billing_interval === "yearly" ? 12 : 0;
    if (!frequency) return response({ error: "Este plano não permite renovação automática. Escolha pagamento único." }, 400);
    const externalReference = crypto.randomUUID();
    const { data: pendingSubscription, error: pendingError } = await admin.from("company_subscriptions").insert({
      company_id: company.id,
      plan_id: plan.id,
      status: "pending",
      billing_mode: "recurring",
      provider: "mercadopago",
      payer_email: payerEmail,
      external_reference: externalReference,
      starts_at: new Date().toISOString(),
    }).select("id").single();
    if (pendingError || !pendingSubscription) {
      console.error("recurring_subscription_reservation_failed", pendingError?.message);
      return response({ error: "Não foi possível reservar a assinatura recorrente." }, 500);
    }
    const subscriptionResponse = await fetch("https://api.mercadopago.com/preapproval", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        reason: `Edertec OS Pro - ${plan.name}`,
        external_reference: externalReference,
        payer_email: payerEmail,
        auto_recurring: {
          frequency,
          frequency_type: "months",
          transaction_amount: Number(plan.price),
          currency_id: "BRL",
        },
        back_url: `${siteUrl}/?billing=recurring`,
        notification_url: `${supabaseUrl}/functions/v1/mercadopago-billing?action=webhook`,
      }),
    });
    const subscription = await subscriptionResponse.json();
    if (!subscriptionResponse.ok || !subscription.init_point || !subscription.id) {
      await admin.from("company_subscriptions").update({ status: "cancelled" }).eq("id", pendingSubscription.id);
      console.error("mercadopago_preapproval_creation_failed", subscription);
      return response({ error: "O Mercado Pago não conseguiu criar a assinatura automática." }, 502);
    }
    await admin.from("company_subscriptions").update({
      provider_subscription_id: String(subscription.id),
    }).eq("id", pendingSubscription.id);
    return response({ checkout_url: subscription.init_point, subscription_id: pendingSubscription.id, billing_mode: "recurring" });
  }

  const { data: paymentRows, error: insertError } = await admin.rpc("create_platform_checkout_payment", {
    p_company_id: company.id,
    p_plan_id: plan.id,
    p_created_by: userData.user.id,
  });
  const localPayment = Array.isArray(paymentRows) ? paymentRows[0] : paymentRows;
  if (insertError || !localPayment) {
    const message = insertError?.message || "Could not create payment record.";
    const status = message.includes("30 vagas") ? 409 : 500;
    return response({ error: message }, status);
  }

  const webhookUrl = `${supabaseUrl}/functions/v1/mercadopago-billing?action=webhook`;
  const preferenceResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{
        id: plan.id,
        title: `Edertec OS Pro - ${plan.name}`,
        quantity: 1,
        currency_id: "BRL",
        unit_price: Number(plan.price),
      }],
      external_reference: localPayment.external_reference,
      notification_url: webhookUrl,
      expires: true,
      expiration_date_from: new Date().toISOString(),
      expiration_date_to: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      back_urls: {
        success: `${siteUrl}/?billing=success`,
        pending: `${siteUrl}/?billing=pending`,
        failure: `${siteUrl}/?billing=failure`,
      },
      auto_return: "approved",
      statement_descriptor: "EDERTEC OS PRO",
      metadata: { payment_id: localPayment.id, company_id: company.id, plan_id: plan.id },
    }),
  });
  const preference = await preferenceResponse.json();
  if (!preferenceResponse.ok || !preference.init_point) {
    await admin.from("platform_payments").update({ status: "rejected", raw_status: "preference_creation_failed" }).eq("id", localPayment.id);
    return response({ error: "Mercado Pago could not create checkout." }, 502);
  }
  await admin.from("platform_payments").update({
    provider_preference_id: String(preference.id),
    checkout_url: String(preference.init_point),
  }).eq("id", localPayment.id);

  return response({ checkout_url: preference.init_point, payment_id: localPayment.id });
});
