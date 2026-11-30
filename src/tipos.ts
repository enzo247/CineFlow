// =====================================================================
// Os contratos do CineFlow. Cada campo aqui vira uma coluna da tabela
// filmes (veja banco/cineflow.sql):
//   union type  -> ENUM          campo?  -> NULL
//   generos[]   -> tabelas generos + filme_genero (N:N)
//   camelCase   -> snake_case    (duracaoMin -> duracao_min)
// =====================================================================

// Os dois campos de opções fechadas do tema
export type Interesse = "baixo" | "medio" | "alto";
export type Status = "quero_ver" | "assistindo" | "assistido";

// A nota também é fechada: 1 a 5 estrelas. "nota: number" aceitaria 7 ou -2.
export type Nota = 1 | 2 | 3 | 4 | 5;

export interface Filme {
  readonly id: number;          // quem gera é o banco (AUTO_INCREMENT)
  titulo: string;
  sinopse?: string | null;
  diretor?: string | null;
  ano?: number | null;
  duracaoMin?: number | null;
  interesse: Interesse;
  status: Status;
  nota?: Nota | null;           // só existe depois de assistir
  generos: string[];
  assistirAte?: string | null;  // "2026-12-20" ou null
  criadoEm: Date;
  assistidoEm?: Date | null;
}

// O que o usuário informa no formulário.
// id, status, nota e as datas são responsabilidade do sistema.
export type NovoFilme = Omit<Filme, "id" | "status" | "nota" | "criadoEm" | "assistidoEm">;

// Os números do painel. Record garante que as três chaves existam.
export type Contagem = Record<Status, number>;

export interface Estatisticas {
  contagem: Contagem;
  minutosAssistidos: number;
  notaMedia: number | null;
}

export interface GeneroResumo {
  nome: string;
  quantidade: number;
}

// Quem está logado. A API devolve isto no login.
export interface Sessao {
  token: string;
  nome: string;
}

// O filtro da tela tem uma opção a mais que o Status: "todos"
export type FiltroStatus = Status | "todos";

// Os textos que aparecem na tela. Com Record<Status, string>, se alguém
// acrescentar um status novo e esquecer o texto, o compilador reclama.
export const ROTULO_STATUS: Record<Status, string> = {
  quero_ver: "Quero ver",
  assistindo: "Assistindo",
  assistido: "Assistido",
};

export const ROTULO_INTERESSE: Record<Interesse, string> = {
  baixo: "Casual",
  medio: "Recomendado",
  alto: "Imperdível",
};
