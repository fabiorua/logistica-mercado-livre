import { getDatabase } from "@netlify/database";

const db = getDatabase();
const emptyState = { products: [], orders: [] };

function validState(value: unknown) {
  return !!value && typeof value === "object" &&
    Array.isArray((value as any).products) && Array.isArray((value as any).orders);
}

export default async (req: Request) => {
  if (req.method === "GET") {
    const rows = await db.sql`SELECT state, version FROM shared_app_state WHERE id = 1`;
    if (!rows.length) return Response.json({ state: null, version: 0 });
    return Response.json({ state: rows[0].state, version: Number(rows[0].version) });
  }

  if (req.method !== "POST" && req.method !== "PUT") {
    return new Response("Método não permitido.", { status: 405, headers: { Allow: "GET, POST, PUT" } });
  }

  let body: any;
  try { body = await req.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
  if (!validState(body?.state)) return Response.json({ error: "Dados inválidos." }, { status: 400 });
  const serialized = JSON.stringify(body.state);
  if (serialized.length > 1_500_000) return Response.json({ error: "Cadastro maior que o limite de 1,5 MB." }, { status: 413 });

  if (req.method === "POST") {
    const rows = await db.sql`INSERT INTO shared_app_state (id, state, version) VALUES (1, ${body.state}, 1) ON CONFLICT (id) DO NOTHING RETURNING version`;
    if (!rows.length) return Response.json({ error: "O banco já foi inicializado em outro dispositivo." }, { status: 409 });
    return Response.json({ version: 1 }, { status: 201 });
  }

  const expectedVersion = Number(body.expectedVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) return Response.json({ error: "Versão inválida." }, { status: 400 });
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT version FROM shared_app_state WHERE id = 1 FOR UPDATE");
    if (!current.rows.length || Number(current.rows[0].version) !== expectedVersion) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Os dados foram alterados em outro dispositivo. Atualize a tela." }, { status: 409 });
    }
    const updated = await client.query("UPDATE shared_app_state SET state = $1::jsonb, version = version + 1, updated_at = NOW() WHERE id = 1 RETURNING version", [serialized]);
    await client.query("COMMIT");
    return Response.json({ version: Number(updated.rows[0].version) });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Falha ao salvar estado compartilhado:", error);
    return Response.json({ error: "Falha ao salvar os dados." }, { status: 500 });
  } finally {
    client.release();
  }
};

export const config = { path: "/api/state" };
