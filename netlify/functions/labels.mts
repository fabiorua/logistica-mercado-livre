import { getStore } from "@netlify/blobs";

const store = getStore("mercado-livre-labels");

export default async (req: Request) => {
  if (req.method === "POST") {
    const type = req.headers.get("content-type") || "";
    if (!type.toLowerCase().includes("application/pdf")) {
      return Response.json({ error: "Envie um arquivo PDF." }, { status: 415 });
    }
    const file = await req.arrayBuffer();
    if (file.byteLength === 0 || file.byteLength > 2_500_000) {
      return Response.json({ error: "PDF vazio ou maior que 2,5 MB." }, { status: 413 });
    }
    const bytes = new Uint8Array(file);
    const signature = new TextDecoder().decode(bytes.slice(0, 5));
    if (signature !== "%PDF-") {
      return Response.json({ error: "Arquivo PDF inválido." }, { status: 400 });
    }
    const key = crypto.randomUUID();
    await store.set(key, new Blob([file], { type: "application/pdf" }), {
      metadata: { fileName: req.headers.get("x-file-name") || "etiqueta.pdf", uploadedAt: Date.now() },
    });
    return Response.json({ key, url: "/.netlify/functions/labels?key=" + encodeURIComponent(key) });
  }

  if (req.method === "GET") {
    const key = new URL(req.url).searchParams.get("key") || "";
    if (!/^[0-9a-f-]{36}$/i.test(key)) {
      return new Response("Etiqueta não encontrada.", { status: 404 });
    }
    const entry = await store.getWithMetadata(key, { type: "stream" });
    if (!entry) return new Response("Etiqueta não encontrada.", { status: 404 });
    return new Response(entry.data, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="etiqueta.pdf"',
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return new Response("Método não permitido.", { status: 405, headers: { Allow: "GET, POST" } });
};
