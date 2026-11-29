import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return Response.json({ error: "Método não permitido." }, { status: 405, headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get("SERPAPI_KEY");
    if (!apiKey) {
      return Response.json({ error: "A chave SERPAPI_KEY não está configurada no servidor." }, { status: 503, headers: corsHeaders });
    }

    const body = await req.json().catch(() => ({}));
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (query.length < 2 || query.length > 160) {
      return Response.json({ error: "Informe um código, SKU ou nome válido (2 a 160 caracteres)." }, { status: 400, headers: corsHeaders });
    }

    const params = new URLSearchParams({
      engine: "google",
      q: query + " produto especificações",
      google_domain: "google.com.br",
      gl: "br",
      hl: "pt-br",
      num: "10",
      api_key: apiKey,
    });
    const imageParams = new URLSearchParams({
      engine: "google_images",
      q: query,
      google_domain: "google.com.br",
      gl: "br",
      hl: "pt-br",
      api_key: apiKey,
    });
    const [searchResponse, imageResponse] = await Promise.all([
      fetch("https://serpapi.com/search.json?" + params.toString()),
      fetch("https://serpapi.com/search.json?" + imageParams.toString()),
    ]);
    const [data, imageData] = await Promise.all([
      searchResponse.json().catch(() => ({})),
      imageResponse.json().catch(() => ({})),
    ]);
    if (!searchResponse.ok || data.error) {
      return Response.json({ error: data.error || "A pesquisa externa não foi concluída." }, { status: 502, headers: corsHeaders });
    }

    const organic = Array.isArray(data.organic_results) ? data.organic_results : [];
    const images = Array.isArray(imageData.images_results) ? imageData.images_results : [];
    const imageByTitle = new Map<string, string>();
    for (const image of images) {
      const key = String(image.title || "").toLowerCase().trim();
      const url = image.original || image.thumbnail;
      if (key && typeof url === "string" && /^https?:\\/\\//i.test(url)) imageByTitle.set(key, url);
    }

    const results = organic.slice(0, 10).map((item: Record<string, unknown>) => {
      const title = String(item.title || "").trim();
      const highlighted = Array.isArray(item.snippet_highlighted_words) ? item.snippet_highlighted_words[0] : "";
      const snippet = String(item.snippet || highlighted || "").trim();
      const directImage = typeof item.thumbnail === "string" ? item.thumbnail : "";
      const image = directImage || imageByTitle.get(title.toLowerCase()) || "";
      return {
        title,
        description: snippet,
        brand: "",
        model: "",
        ean: query,
        images: image && /^https?:\/\//i.test(image) ? [image] : [],
        source: String(item.source || item.displayed_link || "Google"),
        link: typeof item.link === "string" ? item.link : "",
      };
    }).filter((item: { title: string }) => item.title);

    return Response.json({ results, query }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro inesperado na busca de produtos." },
      { status: 500, headers: corsHeaders },
    );
  }
});
