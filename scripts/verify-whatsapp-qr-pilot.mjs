import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const migration = readFileSync("supabase/migrations/20261211200000_whatsapp_qr_pilot.sql", "utf8");
const fn = readFileSync("supabase/functions/whatsapp-qr-pilot/index.ts", "utf8");
const panel = readFileSync("src/components/CompanyWhatsAppQrTestPanel.tsx", "utf8");

const checks = [
  ["migration enables RLS on the pilot outbox", /alter table public\.whatsapp_qr_message_outbox enable row level security/i.test(migration)],
  ["company history policy is scoped to the member company", /using\s*\(public\.is_company_operational_member\(company_id\)\)/i.test(migration)],
  ["authenticated clients cannot write directly to the outbox", /revoke insert, update, delete on public\.whatsapp_qr_message_outbox from anon, authenticated/i.test(migration)],
  ["order/company pair is checked by a database trigger", /trg_validate_whatsapp_qr_pilot_order/i.test(migration) && /service_order_company_mismatch/i.test(migration)],
  ["Edge Function requires a valid user session", /auth\.getUser\(token\)/.test(fn)],
  ["session status is restricted by the pilot allowlist", /whatsapp_qr_pilot_admins/.test(fn) && /if \(!allowed\).*forbidden/s.test(fn)],
  ["enqueue checks active company membership", /from\("company_members"\)[\s\S]*?eq\("company_id", order\.company_id\)[\s\S]*?eq\("user_id", userId\)[\s\S]*?eq\("is_active", true\)/.test(fn)],
  ["enqueue checks the event against the real OS status", /event_does_not_match_order_status/.test(fn)],
  ["duplicate enqueue is rejected", /duplicate_request/.test(fn) && /23505/.test(fn)],
  ["pilot panel does not pretend a QR is already available", /QR Code ainda não disponível/i.test(panel)],
];

for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} — ${name}`);
  assert.ok(passed, name);
}

console.log(`\\n${checks.length} static preflight checks passed. These checks do not replace PostgreSQL RLS integration tests.`);
