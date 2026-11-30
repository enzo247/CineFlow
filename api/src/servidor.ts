import "dotenv/config"; // primeira linha: carrega o .env antes de tudo
import bcrypt from "bcryptjs";
import express, { type NextFunction, type Request, type Response } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { exigirLogin, gerarToken, usuarioDe } from "./autenticacao";
import { banco } from "./banco";
import {
  ehInteresse,
  ehNota,
  ehStatus,
  type Contagem,
  type DadosFilme,
  type FilmeValidado,
} from "./tipos";

const app = express();
app.use(express.json());

// =====================================================================
// CONSULTA BASE
// Os "AS" trocam o nome do jeito do banco (duracao_min) para o jeito do
// TypeScript (duracaoMin). A subconsulta junta os gêneros numa linha só.
// =====================================================================
const SELECT_FILMES = `
  SELECT f.id, f.titulo, f.sinopse, f.diretor, f.ano,
         f.duracao_min AS duracaoMin,
         f.interesse, f.status, f.nota,
         DATE_FORMAT(f.assistir_ate, '%Y-%m-%d') AS assistirAte,
         f.criado_em AS criadoEm,
         f.assistido_em AS assistidoEm,
         (SELECT GROUP_CONCAT(g.nome ORDER BY g.nome SEPARATOR ',')
            FROM filme_genero fg
            JOIN generos g ON g.id = fg.genero_id
           WHERE fg.filme_id = f.id) AS generos
    FROM filmes f`;

// O banco devolve os gêneros como "Drama,Suspense" (ou NULL): viram um array
function paraFilme(linha: RowDataPacket): RowDataPacket {
  return { ...linha, generos: linha.generos ? String(linha.generos).split(",") : [] };
}

// Busca um filme pelo id, SEMPRE junto com o dono
async function buscarUm(id: number, usuarioId: number): Promise<RowDataPacket | undefined> {
  const [linhas] = await banco.execute<RowDataPacket[]>(
    `${SELECT_FILMES} WHERE f.id = ? AND f.usuario_id = ?`,
    [id, usuarioId]
  );
  return linhas.length > 0 ? paraFilme(linhas[0]) : undefined;
}

// =====================================================================
// VALIDAÇÃO
// Devolve um union discriminado: ou { ok: true, dados } ou { ok: false, erro }.
// O if (!resultado.ok) faz o TypeScript saber qual dos dois sobrou.
// =====================================================================
type Validacao = { ok: true; dados: FilmeValidado } | { ok: false; erro: string };

function textoOpcional(valor: unknown, maximo: number): string | null | false {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") return false;
  const limpo = valor.trim();
  if (limpo.length > maximo) return false;
  return limpo === "" ? null : limpo;
}

function inteiroOpcional(valor: unknown, minimo: number, maximo: number): number | null | false {
  if (valor === undefined || valor === null || valor === "") return null;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) return false;
  return numero;
}

// "Ficção  científica, drama ,drama" -> ["Ficção científica", "drama"]
function limparGeneros(valor: unknown): string[] | false {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) return false;
  const vistos = new Set<string>();
  const generos: string[] = [];
  for (const item of valor) {
    if (typeof item !== "string") return false;
    const nome = item.trim().replace(/\s+/g, " ");
    if (nome === "") continue;
    if (nome.length > 40 || nome.includes(",")) return false;
    const chave = nome.toLowerCase();
    if (!vistos.has(chave)) {
      vistos.add(chave);
      generos.push(nome);
    }
  }
  return generos.length > 6 ? false : generos;
}

function validar(corpo: DadosFilme): Validacao {
  if (typeof corpo.titulo !== "string" || corpo.titulo.trim().length < 1) {
    return { ok: false, erro: "Informe o título do filme." };
  }
  const titulo = corpo.titulo.trim();
  if (titulo.length > 150) {
    return { ok: false, erro: "O título pode ter no máximo 150 caracteres." };
  }

  const sinopse = textoOpcional(corpo.sinopse, 2000);
  if (sinopse === false) return { ok: false, erro: "Sinopse inválida (máximo de 2000 caracteres)." };

  const diretor = textoOpcional(corpo.diretor, 100);
  if (diretor === false) return { ok: false, erro: "Direção inválida (máximo de 100 caracteres)." };

  const ano = inteiroOpcional(corpo.ano, 1888, 2100);
  if (ano === false) return { ok: false, erro: "O ano precisa estar entre 1888 e 2100." };

  const duracaoMin = inteiroOpcional(corpo.duracaoMin, 1, 999);
  if (duracaoMin === false) return { ok: false, erro: "A duração precisa estar entre 1 e 999 minutos." };

  const interesse = corpo.interesse ?? "medio";
  if (!ehInteresse(interesse)) return { ok: false, erro: "Interesse inválido." };

  let assistirAte: string | null = null;
  if (corpo.assistirAte !== undefined && corpo.assistirAte !== null && corpo.assistirAte !== "") {
    if (typeof corpo.assistirAte !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(corpo.assistirAte)) {
      return { ok: false, erro: "Data inválida. Use o formato AAAA-MM-DD." };
    }
    assistirAte = corpo.assistirAte;
  }

  const generos = limparGeneros(corpo.generos);
  if (generos === false) {
    return { ok: false, erro: "Gêneros inválidos: até 6, com no máximo 40 letras cada." };
  }

  return {
    ok: true,
    dados: { titulo, sinopse, diretor, ano, duracaoMin, interesse, assistirAte, generos },
  };
}

// =====================================================================
// GÊNEROS DE UM FILME (N:N) — roda dentro da mesma transação do filme
// =====================================================================
async function salvarGeneros(conexao: PoolConnection, filmeId: number, nomes: string[]): Promise<void> {
  // apaga as ligações antigas e grava as novas
  await conexao.execute("DELETE FROM filme_genero WHERE filme_id = ?", [filmeId]);
  if (nomes.length === 0) return;

  // gênero novo entra no catálogo; o que já existe é ignorado pelo UNIQUE
  for (const nome of nomes) {
    await conexao.execute("INSERT IGNORE INTO generos (nome) VALUES (?)", [nome]);
  }

  // Um "?" para cada nome. Só os pontos de interrogação são montados no texto;
  // os valores continuam indo separados, então não há SQL injection.
  const marcadores = nomes.map(() => "?").join(", ");
  const [linhas] = await conexao.execute<RowDataPacket[]>(
    `SELECT id FROM generos WHERE nome IN (${marcadores})`,
    nomes
  );
  for (const linha of linhas) {
    await conexao.execute(
      "INSERT INTO filme_genero (filme_id, genero_id) VALUES (?, ?)",
      [filmeId, linha.id]
    );
  }
}

// Abre uma transação: ou grava o filme E os gêneros, ou não grava nada
async function emTransacao<T>(trabalho: (conexao: PoolConnection) => Promise<T>): Promise<T> {
  const conexao = await banco.getConnection();
  try {
    await conexao.beginTransaction();
    const resultado = await trabalho(conexao);
    await conexao.commit();
    return resultado;
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
  }
}

function ehDuplicado(erro: unknown): boolean {
  return (erro as { code?: string }).code === "ER_DUP_ENTRY";
}

// =====================================================================
// FILMES — todas as rotas passam pelo porteiro (exigirLogin)
// =====================================================================

// LER — filtros opcionais na URL: /api/filmes?status=quero_ver&busca=noite&genero=Drama
app.get("/api/filmes", exigirLogin, async (req, res) => {
  let sql = `${SELECT_FILMES} WHERE f.usuario_id = ?`;
  const valores: (string | number)[] = [usuarioDe(res)];

  const { status, busca, genero } = req.query;
  if (ehStatus(status)) {
    sql += " AND f.status = ?"; // o filter, no banco
    valores.push(status);
  }
  if (typeof busca === "string" && busca.trim() !== "") {
    sql += " AND (f.titulo LIKE ? OR f.diretor LIKE ?)"; // o includes, no banco
    valores.push(`%${busca.trim()}%`, `%${busca.trim()}%`);
  }
  if (typeof genero === "string" && genero.trim() !== "") {
    sql += ` AND EXISTS (SELECT 1 FROM filme_genero fg JOIN generos g ON g.id = fg.genero_id
                          WHERE fg.filme_id = f.id AND g.nome = ?)`;
    valores.push(genero.trim());
  }
  sql += " ORDER BY FIELD(f.interesse, 'alto', 'medio', 'baixo'), f.titulo"; // o sort

  const [linhas] = await banco.execute<RowDataPacket[]>(sql, valores);
  res.json(linhas.map(paraFilme));
});

app.get("/api/filmes/:id", exigirLogin, async (req, res) => {
  const filme = await buscarUm(Number(req.params.id), usuarioDe(res));
  if (!filme) {
    res.status(404).json({ erro: `Filme #${req.params.id} não encontrado.` });
    return;
  }
  res.json(filme);
});

// CRIAR
app.post("/api/filmes", exigirLogin, async (req, res) => {
  const validacao = validar(req.body as DadosFilme);
  if (!validacao.ok) {
    res.status(400).json({ erro: validacao.erro }); // 400: o pedido veio errado
    return;
  }
  const d = validacao.dados;
  const usuarioId = usuarioDe(res);
  try {
    const novoId = await emTransacao(async (conexao) => {
      const [resultado] = await conexao.execute<ResultSetHeader>(
        `INSERT INTO filmes (usuario_id, titulo, sinopse, diretor, ano, duracao_min, interesse, assistir_ate)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [usuarioId, d.titulo, d.sinopse, d.diretor, d.ano, d.duracaoMin, d.interesse, d.assistirAte]
      );
      await salvarGeneros(conexao, resultado.insertId, d.generos);
      return resultado.insertId;
    });
    // 201: criado. Devolve o filme como o banco o guardou (com id e data)
    res.status(201).json(await buscarUm(novoId, usuarioId));
  } catch (erro) {
    if (ehDuplicado(erro)) {
      res.status(409).json({ erro: "Este filme (com este ano) já está na sua lista." });
      return;
    }
    throw erro;
  }
});

// EDITAR — troca todos os campos do formulário
app.put("/api/filmes/:id", exigirLogin, async (req, res) => {
  const id = Number(req.params.id);
  const usuarioId = usuarioDe(res);
  const validacao = validar(req.body as DadosFilme);
  if (!validacao.ok) {
    res.status(400).json({ erro: validacao.erro });
    return;
  }
  if (!(await buscarUm(id, usuarioId))) {
    res.status(404).json({ erro: `Filme #${id} não encontrado.` });
    return;
  }
  const d = validacao.dados;
  try {
    await emTransacao(async (conexao) => {
      await conexao.execute(
        `UPDATE filmes
            SET titulo = ?, sinopse = ?, diretor = ?, ano = ?, duracao_min = ?,
                interesse = ?, assistir_ate = ?
          WHERE id = ? AND usuario_id = ?`,
        [d.titulo, d.sinopse, d.diretor, d.ano, d.duracaoMin, d.interesse, d.assistirAte, id, usuarioId]
      );
      await salvarGeneros(conexao, id, d.generos);
    });
    res.json(await buscarUm(id, usuarioId));
  } catch (erro) {
    if (ehDuplicado(erro)) {
      res.status(409).json({ erro: "Já existe outro filme com este título e ano na sua lista." });
      return;
    }
    throw erro;
  }
});

// MUDAR O STATUS — quero ver / assistindo / assistido
app.patch("/api/filmes/:id/status", exigirLogin, async (req, res) => {
  const { status } = req.body as { status?: unknown };
  if (!ehStatus(status)) {
    res.status(400).json({ erro: "Status inválido." });
    return;
  }
  // Ao marcar como assistido, guarda a data (sem apagar uma data que já exista).
  // Ao voltar para a fila, apaga a data e a nota: o CHECK do banco exige isso.
  const [resultado] = await banco.execute<ResultSetHeader>(
    `UPDATE filmes
        SET status = ?,
            assistido_em = IF(? = 'assistido', COALESCE(assistido_em, NOW()), NULL),
            nota = IF(? = 'assistido', nota, NULL)
      WHERE id = ? AND usuario_id = ?`,
    [status, status, status, Number(req.params.id), usuarioDe(res)]
  );
  if (resultado.affectedRows === 0) {
    res.status(404).json({ erro: `Filme #${req.params.id} não encontrado.` });
    return;
  }
  res.status(204).end(); // 204: deu certo, e não há nada para devolver
});

// DAR NOTA — de 1 a 5 estrelas, só para filme assistido
app.patch("/api/filmes/:id/nota", exigirLogin, async (req, res) => {
  const id = Number(req.params.id);
  const usuarioId = usuarioDe(res);
  const { nota } = req.body as { nota?: unknown };
  if (!ehNota(nota)) {
    res.status(400).json({ erro: "A nota precisa ser um número inteiro de 1 a 5." });
    return;
  }
  const [resultado] = await banco.execute<ResultSetHeader>(
    "UPDATE filmes SET nota = ? WHERE id = ? AND usuario_id = ? AND status = 'assistido'",
    [nota, id, usuarioId]
  );
  if (resultado.affectedRows === 0) {
    const existe = await buscarUm(id, usuarioId);
    res.status(existe ? 400 : 404).json({
      erro: existe ? "Só dá para dar nota depois de assistir." : `Filme #${id} não encontrado.`,
    });
    return;
  }
  res.status(204).end();
});

// APAGAR — o WHERE com usuario_id impede apagar o filme de outra pessoa
app.delete("/api/filmes/:id", exigirLogin, async (req, res) => {
  const [resultado] = await banco.execute<ResultSetHeader>(
    "DELETE FROM filmes WHERE id = ? AND usuario_id = ?",
    [Number(req.params.id), usuarioDe(res)]
  );
  if (resultado.affectedRows === 0) {
    res.status(404).json({ erro: `Filme #${req.params.id} não encontrado.` });
    return;
  }
  res.status(204).end(); // as ligações em filme_genero saem junto (ON DELETE CASCADE)
});

// =====================================================================
// PAINEL — o GROUP BY faz o que o reduce fazia no navegador
// =====================================================================
app.get("/api/estatisticas", exigirLogin, async (_req, res) => {
  const usuarioId = usuarioDe(res);
  const [porStatus] = await banco.execute<RowDataPacket[]>(
    `SELECT status, COUNT(*) AS quantidade
       FROM filmes
      WHERE usuario_id = ?
      GROUP BY status`,
    [usuarioId]
  );
  // começa com zeros: o GROUP BY não devolve linha para status sem filme
  const contagem: Contagem = { quero_ver: 0, assistindo: 0, assistido: 0 };
  for (const linha of porStatus) {
    if (ehStatus(linha.status)) {
      contagem[linha.status] = Number(linha.quantidade);
    }
  }

  const [resumo] = await banco.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(duracao_min), 0) AS minutos, AVG(nota) AS media
       FROM filmes
      WHERE usuario_id = ? AND status = 'assistido'`,
    [usuarioId]
  );
  const media = resumo[0]?.media;
  res.json({
    contagem,
    minutosAssistidos: Number(resumo[0]?.minutos ?? 0),
    notaMedia: media === null || media === undefined ? null : Number(media),
  });
});

// Os gêneros mais presentes na lista — lê da VIEW vw_generos_por_usuario
app.get("/api/estatisticas/generos", exigirLogin, async (_req, res) => {
  const [linhas] = await banco.execute<RowDataPacket[]>(
    `SELECT nome, quantidade
       FROM vw_generos_por_usuario
      WHERE usuario_id = ?
      ORDER BY quantidade DESC, nome
      LIMIT 6`,
    [usuarioDe(res)]
  );
  res.json(linhas.map((l) => ({ nome: String(l.nome), quantidade: Number(l.quantidade) })));
});

// O catálogo de gêneros, para sugerir no formulário
app.get("/api/generos", exigirLogin, async (_req, res) => {
  const [linhas] = await banco.execute<RowDataPacket[]>("SELECT nome FROM generos ORDER BY nome");
  res.json(linhas.map((l) => String(l.nome)));
});

// =====================================================================
// USUÁRIOS
// =====================================================================
app.post("/api/usuarios", async (req, res) => {
  const { nome, email, senha } = req.body as { nome?: unknown; email?: unknown; senha?: unknown };
  if (
    typeof nome !== "string" || !nome.trim() ||
    typeof email !== "string" || !email.includes("@") ||
    typeof senha !== "string" || senha.length < 6
  ) {
    res.status(400).json({ erro: "Preencha nome, e-mail válido e senha de 6 caracteres ou mais." });
    return;
  }
  const hash = await bcrypt.hash(senha, 10); // a senha nunca vai para o banco
  try {
    const [resultado] = await banco.execute<ResultSetHeader>(
      "INSERT INTO usuarios (nome, email, senha_hash) VALUES (?, ?, ?)",
      [nome.trim(), email.trim().toLowerCase(), hash]
    );
    res.status(201).json({ id: resultado.insertId });
  } catch (erro) {
    // quem descobre o e-mail repetido é o UNIQUE do banco
    if (ehDuplicado(erro)) {
      res.status(409).json({ erro: "Este e-mail já está cadastrado." });
      return;
    }
    throw erro;
  }
});

app.post("/api/login", async (req, res) => {
  const { email, senha } = req.body as { email?: unknown; senha?: unknown };
  const [linhas] = await banco.execute<RowDataPacket[]>(
    "SELECT id, nome, senha_hash FROM usuarios WHERE email = ?",
    [typeof email === "string" ? email.trim().toLowerCase() : ""]
  );
  const usuario = linhas[0];
  if (!usuario || typeof senha !== "string" || !(await bcrypt.compare(senha, usuario.senha_hash))) {
    // a mesma mensagem nos dois casos: não contamos qual dos dois errou
    res.status(401).json({ erro: "E-mail ou senha inválidos." });
    return;
  }
  res.json({ token: gerarToken(usuario.id), nome: usuario.nome });
});

// Quem está logado — nunca devolve o senha_hash
app.get("/api/eu", exigirLogin, async (_req, res) => {
  const [linhas] = await banco.execute<RowDataPacket[]>(
    "SELECT id, nome, email FROM usuarios WHERE id = ?",
    [usuarioDe(res)]
  );
  if (linhas.length === 0) {
    res.status(401).json({ erro: "Usuário não encontrado. Entre de novo." });
    return;
  }
  res.json(linhas[0]);
});

// ---------- ERROS NÃO PREVISTOS: sempre depois de todas as rotas ----------
app.use((erro: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(erro); // o detalhe técnico fica só no terminal
  res.status(500).json({ erro: "Algo deu errado no servidor. Tente de novo." });
});

app.listen(3000, () => console.log("API do CineFlow em http://localhost:3000"));
