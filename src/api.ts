// Todas as conversas com a API ficam aqui.
import type {
  Estatisticas,
  Filme,
  GeneroResumo,
  Nota,
  NovoFilme,
  Sessao,
  Status,
} from "./tipos";

const CHAVE_SESSAO = "cineflow:sessao";

// ---------- A sessão: o "crachá" guardado no navegador ----------
export function sessaoAtual(): Sessao | undefined {
  const texto = localStorage.getItem(CHAVE_SESSAO);
  if (!texto) return undefined;
  try {
    return JSON.parse(texto) as Sessao;
  } catch {
    localStorage.removeItem(CHAVE_SESSAO); // texto estragado: descarta
    return undefined;
  }
}

export function guardarSessao(sessao: Sessao): void {
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
}

export function encerrarSessao(): void {
  localStorage.removeItem(CHAVE_SESSAO);
}

// A ajudante que todas as chamadas usam: mostra o crachá e trata o erro
async function enviar(metodo: string, url: string, corpo?: unknown): Promise<Response> {
  const sessao = sessaoAtual();
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: metodo,
      headers: {
        "Content-Type": "application/json",
        ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    // o fetch só "quebra" assim quando nem o Vite respondeu
    throw new Error("Sem conexão com o servidor. Confira se o npm run dev está rodando.");
  }

  // crachá vencido ou inválido: volta para a tela de entrada
  if (resposta.status === 401 && sessao) {
    encerrarSessao();
    location.reload();
  }
  if (!resposta.ok) {
    // a API manda { erro: "..." }; se não mandar, usamos o código
    const dados = (await resposta.json().catch(() => ({}))) as { erro?: string };
    // 502/504: o Vite não achou a API na porta 3000 — ela não está rodando
    const semApi = resposta.status === 502 || resposta.status === 504;
    throw new Error(
      dados.erro ??
        (semApi ? "A API não respondeu. Rode npm run dev na pasta api." : `Erro ${resposta.status}`)
    );
  }
  return resposta;
}

// JSON não tem data: criadoEm e assistidoEm chegam como texto e viram Date
function converter(filme: Filme): Filme {
  return {
    ...filme,
    criadoEm: new Date(filme.criadoEm),
    assistidoEm: filme.assistidoEm ? new Date(filme.assistidoEm) : null,
  };
}

// ---------- Filmes ----------
export async function listarFilmes(): Promise<Filme[]> {
  const resposta = await enviar("GET", "/api/filmes");
  const bruto = (await resposta.json()) as Filme[];
  return bruto.map(converter);
}

// Um filme: devolve undefined se ele não existir (o mesmo padrão do find)
export async function buscarFilme(id: number): Promise<Filme | undefined> {
  try {
    const resposta = await enviar("GET", `/api/filmes/${id}`);
    return converter((await resposta.json()) as Filme);
  } catch {
    return undefined;
  }
}

export async function cadastrarFilme(dados: NovoFilme): Promise<Filme> {
  const resposta = await enviar("POST", "/api/filmes", dados);
  return converter((await resposta.json()) as Filme);
}

export async function editarFilme(id: number, dados: NovoFilme): Promise<Filme> {
  const resposta = await enviar("PUT", `/api/filmes/${id}`, dados);
  return converter((await resposta.json()) as Filme);
}

export async function alterarStatus(id: number, status: Status): Promise<void> {
  await enviar("PATCH", `/api/filmes/${id}/status`, { status });
}

export async function darNota(id: number, nota: Nota): Promise<void> {
  await enviar("PATCH", `/api/filmes/${id}/nota`, { nota });
}

export async function removerFilme(id: number): Promise<void> {
  await enviar("DELETE", `/api/filmes/${id}`);
}

// ---------- Painel ----------
// Os números do painel, calculados pelo banco com GROUP BY
export async function buscarEstatisticas(): Promise<Estatisticas> {
  const resposta = await enviar("GET", "/api/estatisticas");
  return (await resposta.json()) as Estatisticas;
}

export async function buscarResumoGeneros(): Promise<GeneroResumo[]> {
  const resposta = await enviar("GET", "/api/estatisticas/generos");
  return (await resposta.json()) as GeneroResumo[];
}

export async function listarGeneros(): Promise<string[]> {
  const resposta = await enviar("GET", "/api/generos");
  return (await resposta.json()) as string[];
}

// ---------- Usuários ----------
export async function entrar(email: string, senha: string): Promise<Sessao> {
  const resposta = await enviar("POST", "/api/login", { email, senha });
  return (await resposta.json()) as Sessao;
}

export async function criarConta(nome: string, email: string, senha: string): Promise<void> {
  await enviar("POST", "/api/usuarios", { nome, email, senha });
}

// O nome vem do banco (GET /api/eu), e não do que ficou guardado na sessão
export async function buscarUsuarioLogado(): Promise<{ id: number; nome: string; email: string }> {
  const resposta = await enviar("GET", "/api/eu");
  return (await resposta.json()) as { id: number; nome: string; email: string };
}
