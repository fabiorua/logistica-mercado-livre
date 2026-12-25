import { getStore } from "@netlify/blobs";

const store = getStore("mercado-livre-labels");
const TEN_DAYS = 10 * 24 * 60 * 60 * 1000;

// Executa diariamente às 03:00 UTC e remove etiquetas com mais de 10 dias.
export const config = { schedule: "0 3 * * *" };

export default async () => {
  const { blobs } = await store.list();
  const cutoff = Date.now() - TEN_DAYS;
  let deleted = 0;

  for (const blob of blobs) {
    const entry = await store.getMetadata(blob.key);
    const uploadedAt = Number(entry?.metadata?.uploadedAt || 0);

    // Mantém arquivos sem data registrada para evitar exclusão indevida.
    if (uploadedAt > 0 && uploadedAt < cutoff) {
      await store.delete(blob.key);
      deleted++;
    }
  }

  console.log(`Limpeza de etiquetas concluída: ${deleted} arquivo(s) removido(s).`);
  return new Response(JSON.stringify({ deleted }), {
    headers: { "Content-Type": "application/json" },
  });
};
