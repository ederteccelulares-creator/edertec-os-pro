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
    const apiKey = Deno.env.get("SERPAPI_KEY");
    if (!apiKey) return Response.json({ error: "SERPAPI_KEY não está configurada no servidor." }, { status: 503, headers: corsHeaders });

    const body = await req.json().catch(() => ({}));
    const dataUrl = typeof body.image === "string" ? body.image : "";
    const match = dataUrl.match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return Response.json({ error: "Envie uma foto JPG, PNG ou WEBP válida." }, { status: 400, headers: corsHeaders });

    const binary = atob(match[1]);
    if (binary.length > 500 * 1024) return Response.json({ error: "A foto precisa ter até 500 KB. Reduza a imagem e tente novamente." }, { status: 413, headers: corsHeaders });
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const form = new FormData();
    const ext = dataUrl.startsWith("data:image/png") ? "png" : dataUrl.startsWith("data:image/webp") ? "webp" : "jpg";
    form.append("image", new Blob([bytes], { type: ext === "jpg" ? "image/jpeg" : "image/" + ext }), "eparts-product." + ext);
    const uploadUrl = new URL("https://serpapi.com/image");
    uploadUrl.searchParams.set("api_key", apiKey);
    const uploadResponse = await fetch(uploadUrl, { method: "POST", body: form });
    const uploadData = await uploadResponse.json().catch(() => ({}));
    if (!uploadResponse.ok || uploadData.error || !uploadData.image_id) {
      return Response.json({ error: uploadData.error || "Não foi possível enviar a foto para a pesquisa visual." }, { status: 502, headers: corsHeaders });
    }

    const searchUrl = new URL("https://serpapi.com/search.json");
    searchUrl.searchParams.set("engine", "google_lens");
    searchUrl.searchParams.set("image_id", uploadData.image_id);
    searchUrl.searchParams.set("type", "visual_matches");
    searchUrl.searchParams.set("hl", "pt-br");
    searchUrl.searchParams.set("country", "br");
    searchUrl.searchParams.set("api_key", apiKey);
    const searchResponse = await fetch(searchUrl);
    const searchData = await searchResponse.json().catch(() => ({}));
    if (!searchResponse.ok || searchData.error) {
      return Response.json({ error: searchData.error || "A pesquisa visual não foi concluída." }, { status: 502, headers: corsHeaders });
    }

    const matches = Array.isArray(searchData.visual_matches) ? searchData.visual_matches : [];
    const results = matches.slice(0, 12).map((item: Record<string, unknown>) => ({
      title: String(item.title || "").trim(),
      description: String(item.snippet || "").trim(),
      source: String(item.source || ""),
      link: typeof item.link === "string" ? item.link : "",
      image: typeof item.thumbnail === "string" ? item.thumbnail : typeof item.image === "string" ? item.image : "",
    })).filter((item: { title: string }) => item.title);

    return Response.json({ results, count: results.length }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro inesperado ao reconhecer a foto." }, { status: 500, headers: corsHeaders });
  }
});
