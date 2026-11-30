// As regras e consultas que rodam no NAVEGADOR, sobre a lista já carregada.
// (O painel com os números é calculado no BANCO — veja api/src/servidor.ts.)
import type { Contagem, Filme, Interesse, Status } from "./tipos";
import { ROTULO_INTERESSE, ROTULO_STATUS } from "./tipos";

// ---------- filter: selecionar ----------
export function filtrarPorStatus(lista: Filme[], status: Status): Filme[] {
  return lista.filter((f) => f.status === status);
}

export function filtrarPorGenero(lista: Filme[], genero: string): Filme[] {
  const procurado = genero.toLowerCase();
  return lista.filter((f) => f.generos.some((g) => g.toLowerCase() === procurado));
}

// Pesquisa no título, na direção e nos gêneros, sem diferenciar maiúsculas
// nem acentos ("acao" encontra "Ação")
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function pesquisar(lista: Filme[], termo: string): Filme[] {
  const procurado = normalizar(termo.trim());
  return lista.filter((f) => {
    const ondeProcurar = [f.titulo, f.diretor ?? "", ...f.generos];
    return ondeProcurar.some((texto) => normalizar(texto).includes(procurado));
  });
}

// ---------- some e every: perguntas de sim ou não ----------
// Existe algum filme imperdível que ainda nem comecei?
export function existeImperdivelNaFila(lista: Filme[]): boolean {
  return lista.some((f) => f.interesse === "alto" && f.status === "quero_ver");
}

export function todosAssistidos(lista: Filme[]): boolean {
  return lista.length > 0 && lista.every((f) => f.status === "assistido");
}

// ---------- datas ----------
export function hojeISO(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

// Passou da data limite e ainda não assisti?
// As datas no formato AAAA-MM-DD podem ser comparadas como texto.
export function estaVencido(filme: Filme, hoje: string = hojeISO()): boolean {
  return Boolean(filme.assistirAte) && filme.status !== "assistido" && filme.assistirAte! < hoje;
}

export function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

// 130 -> "2h10"
export function formatarDuracao(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas}h` : `${horas}h${String(resto).padStart(2, "0")}`;
}

// ---------- reduce: o painel calculado no navegador ----------
// O painel da tela vem do banco (GROUP BY). Esta versão fica aqui para
// comparar: com a lista já carregada ela é instantânea, mas só conta o que
// está na memória. O banco conta tudo, mesmo que a lista fosse paginada.
export function contarPorStatus(lista: Filme[]): Contagem {
  return lista.reduce<Contagem>(
    (acumulador, f) => {
      acumulador[f.status]++;
      return acumulador; // não esqueça este return!
    },
    { quero_ver: 0, assistindo: 0, assistido: 0 }
  );
}

// ---------- sort: ordenar sem estragar o original ----------
const pesoInteresse: Record<Interesse, number> = { alto: 3, medio: 2, baixo: 1 };
const pesoStatus: Record<Status, number> = { assistindo: 3, quero_ver: 2, assistido: 1 };

// Primeiro o que estou assistindo, depois a fila, por fim os já vistos.
// Dentro de cada grupo: mais interesse primeiro, e então ordem alfabética.
export function ordenar(lista: Filme[]): Filme[] {
  return [...lista].sort(
    (a, b) =>
      pesoStatus[b.status] - pesoStatus[a.status] ||
      pesoInteresse[b.interesse] - pesoInteresse[a.interesse] ||
      a.titulo.localeCompare(b.titulo, "pt-BR")
  );
}

// ---------- texto do campo de gêneros ----------
// "drama, Suspense,  drama" -> ["drama", "Suspense"]
export function lerGeneros(texto: string): string[] {
  const vistos = new Set<string>();
  return texto
    .split(",")
    .map((g) => g.trim().replace(/\s+/g, " "))
    .filter((g) => {
      const chave = g.toLowerCase();
      if (g === "" || vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
}

// ---------- exportar para CSV ----------
function celula(valor: string | number | null | undefined): string {
  const texto = valor === null || valor === undefined ? "" : String(valor);
  return `"${texto.replace(/"/g, '""')}"`;
}

export function gerarCsv(lista: Filme[]): string {
  const cabecalho = ["Título", "Ano", "Direção", "Duração (min)", "Gêneros", "Interesse", "Status", "Nota", "Assistir até"];
  const linhas = lista.map((f) =>
    [
      f.titulo,
      f.ano,
      f.diretor,
      f.duracaoMin,
      f.generos.join(", "),
      ROTULO_INTERESSE[f.interesse],
      ROTULO_STATUS[f.status],
      f.nota,
      f.assistirAte ? formatarData(f.assistirAte) : "",
    ]
      .map(celula)
      .join(";")
  );
  // ";" e o BOM (﻿) fazem o Excel em português abrir com acentos e colunas certas
  return "﻿" + [cabecalho.map(celula).join(";"), ...linhas].join("\r\n");
}

// A função de alta ordem da Aula 2, guardada para comparar com o map
export function transformar<T, R>(lista: T[], regra: (item: T) => R): R[] {
  const resultado: R[] = [];
  for (const item of lista) {
    resultado.push(regra(item));
  }
  return resultado;
}
