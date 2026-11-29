import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Método não permitido." }, { status: 405, headers: corsHeaders });

  try {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return Response.json({ error: "Configure OPENAI_API_KEY nos Secrets das Edge Functions do Supabase." }, { status: 503, headers: corsHeaders });

    const body = await req.json().catch(() => ({}));
    const image = typeof body.image === "string" ? body.image : "";
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > 8_000_000) {
      return Response.json({ error: "Envie uma foto JPG, PNG ou WEBP de até aproximadamente 6 MB." }, { status: 400, headers: corsHeaders });
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Você analisa fotos de produtos para cadastro em uma loja brasileira de acessórios para celulares. Responda somente JSON válido com as chaves name, brand, model, color, category, description, specifications, confidence, needs_confirmation. Não invente marca, modelo, potência, compatibilidade, código ou especificação que não esteja legível/visível. Use string vazia quando não souber. description deve ser uma descrição comercial curta em português, baseada apenas no que for observável. specifications deve ser uma lista de strings. confidence deve ser um número de 0 a 1. needs_confirmation deve listar os campos incertos." },
          { role: "user", content: [
            { type: "text", text: "Identifique o produto desta foto. Descreva apenas o que a imagem permite afirmar. Se houver embalagem ou texto legível, use-o como evidência." },
            { type: "image_url", image_url: { url: image, detail: "high" } }
          ]}
        ]
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) return Response.json({ error: result.error?.message || "A análise da imagem não foi concluída." }, { status: 502, headers: corsHeaders });
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== "string") return Response.json({ error: "A IA não retornou dados reconhecíveis." }, { status: 502, headers: corsHeaders });
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(content); } catch { return Response.json({ error: "Não foi possível interpretar os dados retornados pela IA." }, { status: 502, headers: corsHeaders }); }

    return Response.json({ product: {
      name: typeof parsed.name === "string" ? parsed.name : "",
      brand: typeof parsed.brand === "string" ? parsed.brand : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
      color: typeof parsed.color === "string" ? parsed.color : "",
      category: typeof parsed.category === "string" ? parsed.category : "",
      description: typeof parsed.description === "string" ? parsed.description : "",
      specifications: Array.isArray(parsed.specifications) ? parsed.specifications.filter((v) => typeof v === "string").slice(0, 12) : [],
      confidence: typeof parsed.confidence === "number" ? Math.max(0, Math.min(1, parsed.confidence)) : 0,
      needs_confirmation: Array.isArray(parsed.needs_confirmation) ? parsed.needs_confirmation.filter((v) => typeof v === "string").slice(0, 8) : [],
    } }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro inesperado ao analisar a foto." }, { status: 500, headers: corsHeaders });
  }
});
