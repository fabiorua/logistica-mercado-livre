import { getStore } from "@netlify/blobs";

const store = getStore("mercado-livre-shared-state");
const STATE_KEY = "app-state-v1";
const emptyState = { products: [], orders: [] };

function validState(value: unknown) {
  return !!value && typeof value === "object" &&
    Array.isArray((value as any).products) &&
    Array.isArray((value as any).orders);
}

async function readRecord() {
  return await store.get(STATE_KEY, { type: "json" }) as
    | { state: { products: unknown[]; orders: unknown[] }; version: number }
    | null;
}

export default async (req: Request) => {
  try {
    if (req.method === "GET") {
      const record = await readRecord();
      return Response.json(record || { state: null, version: 0 });
    }

    if (req.method !== "POST" && req.method !== "PUT") {
      return new Response("Método não permitido.", {
        status: 405,
        headers: { Allow: "GET, POST, PUT" },
      });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "JSON inválido." }, { status: 400 });
    }

    if (!validState(body?.state)) {
      return Response.json({ error: "Dados inválidos." }, { status: 400 });
    }

    const serialized = JSON.stringify(body.state);
    if (serialized.length > 1_500_000) {
      return Response.json({ error: "Cadastro maior que o limite de 1,5 MB." }, { status: 413 });
    }

    const current = await readRecord();

    if (req.method === "POST") {
      if (current) {
        return Response.json({ error: "O banco já foi inicializado em outro dispositivo." }, { status: 409 });
      }
      const record = { state: body.state, version: 1 };
      await store.setJSON(STATE_KEY, record);
      return Response.json({ version: 1 }, { status: 201 });
    }

    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      return Response.json({ error: "Versão inválida." }, { status: 400 });
    }
    if (!current || Number(current.version) !== expectedVersion) {
      return Response.json({
        error: "Os dados foram alterados em outro dispositivo. Atualize a tela.",
      }, { status: 409 });
    }

    const nextVersion = Number(current.version) + 1;
    await store.setJSON(STATE_KEY, { state: body.state, version: nextVersion });
    return Response.json({ version: nextVersion });
  } catch (error) {
    console.error("Falha no estado compartilhado:", error);
    return Response.json({ error: "Falha ao acessar o armazenamento compartilhado do Netlify." }, { status: 500 });
  }
};

export const config = { path: "/api/state" };
