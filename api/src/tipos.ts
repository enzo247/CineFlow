// Os mesmos tipos do front (src/tipos.ts) e as listas de valores válidos.
// Os union types aqui são os ENUM da tabela filmes.
export type Interesse = "baixo" | "medio" | "alto";
export type Status = "quero_ver" | "assistindo" | "assistido";
export type Nota = 1 | 2 | 3 | 4 | 5;

export const INTERESSES: readonly Interesse[] = ["baixo", "medio", "alto"];
export const STATUS: readonly Status[] = ["quero_ver", "assistindo", "assistido"];

// O que chega no corpo do POST e do PUT. Tudo é opcional porque quem
// manda é o navegador: a API confere antes de usar.
export interface DadosFilme {
  titulo?: unknown;
  sinopse?: unknown;
  diretor?: unknown;
  ano?: unknown;
  duracaoMin?: unknown;
  interesse?: unknown;
  assistirAte?: unknown;
  generos?: unknown;
}

// Depois de conferido, o mesmo dado com os tipos certos
export interface FilmeValidado {
  titulo: string;
  sinopse: string | null;
  diretor: string | null;
  ano: number | null;
  duracaoMin: number | null;
  interesse: Interesse;
  assistirAte: string | null;
  generos: string[];
}

export type Contagem = Record<Status, number>;

// ---------- Type guards: o "valor is Tipo" ensina o TypeScript ----------
// Depois de um if (ehStatus(x)), o compilador sabe que x é Status.
export function ehStatus(valor: unknown): valor is Status {
  return typeof valor === "string" && STATUS.includes(valor as Status);
}

export function ehInteresse(valor: unknown): valor is Interesse {
  return typeof valor === "string" && INTERESSES.includes(valor as Interesse);
}

export function ehNota(valor: unknown): valor is Nota {
  return Number.isInteger(valor) && (valor as number) >= 1 && (valor as number) <= 5;
}
