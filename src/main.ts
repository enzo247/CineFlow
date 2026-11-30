import { areaDeTexto, campo, criar, elemento, formulario, selecao } from "./dom";
import {
  alterarStatus,
  buscarEstatisticas,
  buscarResumoGeneros,
  buscarUsuarioLogado,
  cadastrarFilme,
  criarConta,
  darNota,
  editarFilme,
  encerrarSessao,
  entrar,
  guardarSessao,
  listarFilmes,
  listarGeneros,
  removerFilme,
  sessaoAtual,
} from "./api";
import {
  estaVencido,
  existeImperdivelNaFila,
  filtrarPorGenero,
  filtrarPorStatus,
  formatarData,
  formatarDuracao,
  gerarCsv,
  lerGeneros,
  ordenar,
  pesquisar,
  todosAssistidos,
} from "./servicos";
import {
  ROTULO_INTERESSE,
  ROTULO_STATUS,
  type Filme,
  type FiltroStatus,
  type Interesse,
  type Nota,
  type NovoFilme,
  type Status,
} from "./tipos";

elemento("nome-do-sistema").textContent = "CineFlow";
elemento("data-de-hoje").textContent = new Date().toLocaleDateString("pt-BR");

// =====================================================================
// O ESTADO DO PROGRAMA
// =====================================================================
let lista: Filme[] = [];                       // os filmes que vieram do banco
let statusSelecionado: FiltroStatus = "todos";
let termoDeBusca = "";
let generoSelecionado: string | undefined;     // clique num gênero do cartão
let editandoId: number | undefined;            // undefined = cadastrando

function mostrarErro(erro: unknown): void {
  elemento("erro").textContent = erro instanceof Error ? erro.message : "Erro inesperado.";
}

// =====================================================================
// TEMA CLARO / ESCURO (fica guardado no navegador)
// =====================================================================
type Tema = "claro" | "escuro";
const CHAVE_TEMA = "cineflow:tema";

function aplicarTema(tema: Tema): void {
  document.documentElement.dataset.tema = tema;
  elemento("botao-tema").textContent = tema === "escuro" ? "Tema claro" : "Tema escuro";
}

function temaGuardado(): Tema {
  try {
    return localStorage.getItem(CHAVE_TEMA) === "claro" ? "claro" : "escuro";
  } catch {
    return "escuro";
  }
}

elemento("botao-tema").addEventListener("click", () => {
  const novo: Tema = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
  aplicarTema(novo);
  try {
    localStorage.setItem(CHAVE_TEMA, novo);
  } catch {
    // navegador sem localStorage: o tema só não fica guardado
  }
});

aplicarTema(temaGuardado());

// =====================================================================
// O CARTÃO DE UM FILME
// =====================================================================

// Uma ajudante para criar botões sem repetir código
function botao(texto: string, extra: string, aoClicar: () => void): HTMLButtonElement {
  const elementoBotao = criar("button", `botao botao--pequeno ${extra}`, texto);
  elementoBotao.type = "button";
  elementoBotao.addEventListener("click", aoClicar); // callback
  return elementoBotao;
}

// O "pôster": as iniciais do título sobre uma cor calculada a partir do
// próprio título. O mesmo filme sempre ganha a mesma cor.
function criarPoster(filme: Filme): HTMLDivElement {
  let soma = 0;
  for (const letra of filme.titulo) {
    soma = (soma * 31 + letra.charCodeAt(0)) % 360;
  }
  const poster = criar("div", "filme__poster");
  poster.style.setProperty("--matiz", String(soma));

  // iniciais das palavras "fortes": "O Labirinto do Fauno" -> "LF"
  const palavras = filme.titulo.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
  const fortes = palavras.filter((p) => p.length > 2);
  const iniciais = (fortes.length > 0 ? fortes : palavras)
    .slice(0, 2)
    .map((p) => (p.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase())
    .join("");
  poster.append(criar("span", "filme__iniciais", iniciais));
  if (filme.ano) {
    poster.append(criar("span", "filme__ano", String(filme.ano)));
  }
  return poster;
}

// As estrelas: cada uma é um botão que grava a nota no banco
function criarEstrelas(filme: Filme): HTMLDivElement {
  const caixa = criar("div", "estrelas");
  caixa.setAttribute("role", "group");
  caixa.setAttribute("aria-label", "Sua nota");
  const notas: Nota[] = [1, 2, 3, 4, 5];
  for (const n of notas) {
    const ligada = filme.nota !== null && filme.nota !== undefined && n <= filme.nota;
    const estrela = botao("★", `estrela${ligada ? " estrela--ligada" : ""}`, () => avaliar(filme.id, n));
    estrela.setAttribute("aria-label", `${n} de 5`);
    estrela.title = `Dar nota ${n}`;
    caixa.append(estrela);
  }
  if (!filme.nota) {
    caixa.append(criar("span", "estrelas__dica", "Dê sua nota"));
  }
  return caixa;
}

function criarItem(filme: Filme): HTMLLIElement {
  const item = criar("li", `filme filme--${filme.interesse}`);
  if (filme.status === "assistido") item.classList.add("filme--assistido");
  const vencido = estaVencido(filme);
  if (vencido) item.classList.add("filme--vencido");

  const corpo = criar("div", "filme__corpo");
  corpo.append(criar("h3", "filme__titulo", filme.titulo));

  // "2002 · Fernando Meirelles · 2h10" — só o que estiver preenchido
  const detalhes = [
    filme.ano ? String(filme.ano) : "",
    filme.diretor ?? "",
    filme.duracaoMin ? formatarDuracao(filme.duracaoMin) : "",
  ].filter((texto) => texto !== "");
  if (detalhes.length > 0) {
    corpo.append(criar("p", "filme__info", detalhes.join(" · ")));
  }

  const meta = criar("div", "filme__meta");
  meta.append(
    criar("span", `etiqueta etiqueta--${filme.interesse}`, ROTULO_INTERESSE[filme.interesse]),
    criar("span", `etiqueta etiqueta--status etiqueta--${filme.status}`, ROTULO_STATUS[filme.status])
  );
  if (filme.assistirAte && filme.status !== "assistido") {
    const texto = vencido
      ? `Prazo vencido em ${formatarData(filme.assistirAte)}`
      : `Assistir até ${formatarData(filme.assistirAte)}`;
    meta.append(criar("span", `etiqueta etiqueta--prazo${vencido ? " etiqueta--vencido" : ""}`, texto));
  }
  // map de novo: cada gênero vira um botão que filtra a lista
  const generos = filme.generos.map((genero) => {
    const chip = botao(genero, "genero", () => escolherGenero(genero));
    chip.className = "genero";
    chip.title = `Ver só filmes de ${genero}`;
    return chip;
  });
  meta.append(...generos);
  corpo.append(meta);

  if (filme.sinopse) {
    corpo.append(criar("p", "filme__sinopse", filme.sinopse));
  }
  if (filme.status === "assistido") {
    corpo.append(criarEstrelas(filme));
  }

  // Os botões: cada um fecha sobre o SEU filme
  const acoes = criar("div", "filme__acoes");
  if (filme.status === "quero_ver") {
    acoes.append(
      botao("Comecei a ver", "", () => mudarStatus(filme.id, "assistindo")),
      botao("Já assisti", "botao--sucesso", () => mudarStatus(filme.id, "assistido"))
    );
  } else if (filme.status === "assistindo") {
    acoes.append(
      botao("Terminei", "botao--sucesso", () => mudarStatus(filme.id, "assistido")),
      botao("Voltar para a fila", "", () => mudarStatus(filme.id, "quero_ver"))
    );
  } else {
    const voltar = botao("Voltar para a fila", "", () => mudarStatus(filme.id, "quero_ver"));
    voltar.title = "Volta para Quero ver (a nota é apagada)";
    acoes.append(voltar);
  }
  acoes.append(
    botao("Editar", "", () => comecarEdicao(filme)),
    botao("Remover", "botao--perigo", () => remover(filme))
  );
  corpo.append(acoes);

  item.append(criarPoster(filme), corpo);
  return item;
}

// =====================================================================
// O QUE APARECE NA TELA
// =====================================================================

// Quais filmes mostrar: filtrar, pesquisar, ordenar.
// O filtro muda o que é MOSTRADO, nunca a lista que existe.
function filmesVisiveis(): Filme[] {
  let resultado = lista;
  if (statusSelecionado !== "todos") {
    resultado = filtrarPorStatus(resultado, statusSelecionado);
  }
  if (generoSelecionado) {
    resultado = filtrarPorGenero(resultado, generoSelecionado);
  }
  if (termoDeBusca.trim() !== "") {
    resultado = pesquisar(resultado, termoDeBusca);
  }
  return ordenar(resultado);
}

function desenhar(): void {
  const visiveis = filmesVisiveis();
  elemento("lista").replaceChildren(...visiveis.map(criarItem));

  const vazio = elemento("vazio");
  vazio.hidden = visiveis.length > 0;
  vazio.textContent =
    lista.length === 0
      ? "Sua lista está vazia. Comece adicionando um filme no formulário."
      : "Nenhum filme encontrado com esses filtros.";

  // o chip do gênero escolhido, com o X para limpar
  const chipGenero = elemento("filtro-genero");
  chipGenero.hidden = generoSelecionado === undefined;
  chipGenero.textContent = generoSelecionado ? `Gênero: ${generoSelecionado}  ✕` : "";

  // some: existe pelo menos um imperdível que nem comecei?
  const vencidos = lista.filter((f) => estaVencido(f)).length;
  const avisos: string[] = [];
  if (existeImperdivelNaFila(lista)) avisos.push("há filmes imperdíveis ainda na sua fila");
  if (vencidos > 0) avisos.push(`${vencidos} ${vencidos === 1 ? "filme passou" : "filmes passaram"} da data limite`);
  const aviso = elemento("aviso-urgente");
  aviso.textContent = avisos.length > 0 ? `Atenção: ${avisos.join(" e ")}.` : "";
  aviso.classList.toggle("aviso--oculto", avisos.length === 0);

  // every: todos assistidos?
  if (todosAssistidos(lista)) {
    console.log("Parabéns: você assistiu a todos os filmes da lista!");
  }
}

// O painel vem pronto do banco (GROUP BY + SUM + AVG e a VIEW de gêneros).
// Ele só é pedido quando os DADOS mudam — digitar na busca não muda os
// números, então não precisa ir ao banco a cada tecla.
async function atualizarPainel(): Promise<void> {
  const [estatisticas, generos] = await Promise.all([buscarEstatisticas(), buscarResumoGeneros()]);
  const { contagem, minutosAssistidos, notaMedia } = estatisticas;

  elemento("total").textContent = String(contagem.quero_ver + contagem.assistindo + contagem.assistido);
  elemento("quero-ver").textContent = String(contagem.quero_ver);
  elemento("assistindo").textContent = String(contagem.assistindo);
  elemento("assistidos").textContent = String(contagem.assistido);
  elemento("horas-assistidas").textContent = minutosAssistidos > 0 ? formatarDuracao(minutosAssistidos) : "0h";
  elemento("nota-media").textContent =
    notaMedia === null ? "—" : `${notaMedia.toFixed(1).replace(".", ",")} ★`;

  // as barras dos gêneros: a largura é proporcional ao maior
  const maior = generos.reduce((max, g) => Math.max(max, g.quantidade), 0);
  const barras = generos.map((g) => {
    const linha = criar("li", "barra");
    const rotulo = botao(g.nome, "", () => escolherGenero(g.nome));
    rotulo.className = "barra__nome";
    const trilho = criar("span", "barra__trilho");
    const preenchimento = criar("span", "barra__preenchimento");
    preenchimento.style.width = `${(g.quantidade / maior) * 100}%`;
    trilho.append(preenchimento);
    linha.append(rotulo, trilho, criar("span", "barra__numero", String(g.quantidade)));
    return linha;
  });
  elemento("barras-generos").replaceChildren(
    ...(barras.length > 0 ? barras : [criar("li", "barras__vazio", "Os gêneros dos seus filmes aparecem aqui.")])
  );
}

// As sugestões do campo de gêneros
async function atualizarSugestoesDeGenero(): Promise<void> {
  const nomes = await listarGeneros();
  const opcoes = nomes.map((nome) => {
    const opcao = criar("option");
    opcao.value = nome;
    return opcao;
  });
  elemento("lista-generos").replaceChildren(...opcoes);
}

// =====================================================================
// AS AÇÕES — sempre o trio: o banco confirma, a lista é reatribuída,
// a tela é desenhada
// =====================================================================
async function mudarStatus(id: number, status: Status): Promise<void> {
  elemento("erro").textContent = "";
  try {
    await alterarStatus(id, status);
    lista = lista.map((f) =>
      f.id === id
        ? {
            ...f,
            status,
            nota: status === "assistido" ? f.nota : null, // voltou para a fila? perde a nota
            assistidoEm: status === "assistido" ? (f.assistidoEm ?? new Date()) : null,
          }
        : f
    );
    desenhar();
    await atualizarPainel();
  } catch (erro) {
    mostrarErro(erro);
  }
}

async function avaliar(id: number, nota: Nota): Promise<void> {
  try {
    await darNota(id, nota);
    lista = lista.map((f) => (f.id === id ? { ...f, nota } : f));
    desenhar();
    await atualizarPainel();
  } catch (erro) {
    mostrarErro(erro);
  }
}

async function remover(filme: Filme): Promise<void> {
  if (!confirm(`Remover "${filme.titulo}" da sua lista?`)) return;
  try {
    await removerFilme(filme.id);
    lista = lista.filter((f) => f.id !== filme.id);
    if (editandoId === filme.id) encerrarEdicao();
    desenhar();
    await atualizarPainel();
  } catch (erro) {
    mostrarErro(erro);
  }
}

function escolherGenero(genero: string): void {
  generoSelecionado = genero;
  desenhar();
}

elemento("filtro-genero").addEventListener("click", () => {
  generoSelecionado = undefined;
  desenhar();
});

// =====================================================================
// O FORMULÁRIO: cadastrar e editar usam o mesmo
// =====================================================================

// "" vira null; "2002" vira 2002
function numeroOuNulo(texto: string): number | null {
  return texto.trim() === "" ? null : Number(texto);
}

function lerFormulario(): NovoFilme {
  return {
    titulo: campo("titulo").value.trim(),
    diretor: campo("diretor").value.trim() || null,
    ano: numeroOuNulo(campo("ano").value),
    duracaoMin: numeroOuNulo(campo("duracao").value),
    interesse: selecao("interesse").value as Interesse,
    assistirAte: campo("assistir-ate").value || null,
    generos: lerGeneros(campo("generos").value),
    sinopse: areaDeTexto("sinopse").value.trim() || null,
  };
}

function comecarEdicao(filme: Filme): void {
  editandoId = filme.id;
  campo("titulo").value = filme.titulo;
  campo("diretor").value = filme.diretor ?? "";
  campo("ano").value = filme.ano ? String(filme.ano) : "";
  campo("duracao").value = filme.duracaoMin ? String(filme.duracaoMin) : "";
  selecao("interesse").value = filme.interesse;
  campo("assistir-ate").value = filme.assistirAte ?? "";
  campo("generos").value = filme.generos.join(", ");
  areaDeTexto("sinopse").value = filme.sinopse ?? "";

  elemento("titulo-formulario").textContent = `Editando: ${filme.titulo}`;
  elemento("botao-salvar").textContent = "Salvar alterações";
  elemento("botao-cancelar").hidden = false;
  elemento("formulario").classList.add("formulario--editando");
  elemento("erro").textContent = "";
  elemento("formulario").scrollIntoView({ behavior: "smooth", block: "start" });
  campo("titulo").focus();
}

function encerrarEdicao(): void {
  editandoId = undefined;
  formulario("formulario").reset();
  elemento("titulo-formulario").textContent = "Adicionar filme";
  elemento("botao-salvar").textContent = "Adicionar filme";
  elemento("botao-cancelar").hidden = true;
  elemento("formulario").classList.remove("formulario--editando");
}

elemento("botao-cancelar").addEventListener("click", () => {
  encerrarEdicao();
  elemento("erro").textContent = "";
});

elemento("formulario").addEventListener("submit", async (evento) => {
  evento.preventDefault(); // sem isto, a página recarrega e tudo se perde
  elemento("erro").textContent = "";
  const dados = lerFormulario();
  if (dados.titulo === "") {
    mostrarErro(new Error("Informe o título do filme."));
    return;
  }
  try {
    if (editandoId === undefined) {
      const novo = await cadastrarFilme(dados);
      lista = [...lista, novo]; // acrescentar sem alterar: uma lista nova
    } else {
      const id = editandoId;
      const atualizado = await editarFilme(id, dados);
      lista = lista.map((f) => (f.id === id ? atualizado : f)); // trocar sem alterar
    }
    encerrarEdicao();
    desenhar();
    await Promise.all([atualizarPainel(), atualizarSugestoesDeGenero()]);
  } catch (erro) {
    mostrarErro(erro);
  }
});

// =====================================================================
// FILTROS, BUSCA E EXPORTAR
// =====================================================================

// Os botões de filtro: um só "ouvinte" para o grupo inteiro
elemento("filtros-status").addEventListener("click", (evento) => {
  const alvo = evento.target;
  if (!(alvo instanceof HTMLButtonElement)) return;
  const escolhido = alvo.dataset.status;
  if (!escolhido) return;

  statusSelecionado = escolhido as FiltroStatus;
  for (const b of elemento("filtros-status").querySelectorAll("button")) {
    b.classList.toggle("filtro--ativo", b === alvo);
  }
  desenhar();
});

// A busca filtra enquanto o usuário digita
campo("busca").addEventListener("input", () => {
  termoDeBusca = campo("busca").value;
  desenhar();
});

// Exporta exatamente o que está na tela (com os filtros aplicados)
elemento("botao-exportar").addEventListener("click", () => {
  const visiveis = filmesVisiveis();
  if (visiveis.length === 0) {
    mostrarErro(new Error("Não há filmes na tela para exportar."));
    return;
  }
  const arquivo = new Blob([gerarCsv(visiveis)], { type: "text/csv;charset=utf-8" });
  const link = criar("a");
  link.href = URL.createObjectURL(arquivo);
  link.download = `cineflow-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
});

// =====================================================================
// A TELA DE ENTRADA
// =====================================================================
function mostrarErroEntrada(erro: unknown): void {
  elemento("erro-entrada").textContent = erro instanceof Error ? erro.message : "Erro inesperado.";
}

// Troca entre "Entrar" e "Criar conta"
function mostrarFormulario(criando: boolean): void {
  elemento("form-criar").hidden = !criando;
  elemento("form-entrar").hidden = criando;
  elemento("alternar-entrada").textContent = criando ? "Já tenho conta" : "Ainda não tenho conta";
  elemento("erro-entrada").textContent = "";
}

elemento("alternar-entrada").addEventListener("click", () => {
  mostrarFormulario(elemento("form-criar").hidden === true); // escondido? então mostra
});

elemento("form-entrar").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  try {
    guardarSessao(await entrar(campo("entrar-email").value, campo("entrar-senha").value));
    campo("entrar-senha").value = "";
    await iniciar();
  } catch (erro) {
    mostrarErroEntrada(erro);
  }
});

elemento("form-criar").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const email = campo("criar-email").value;
  const senha = campo("criar-senha").value;
  try {
    await criarConta(campo("criar-nome").value, email, senha);
    guardarSessao(await entrar(email, senha)); // criou? já entra direto
    formulario("form-criar").reset(); // não deixa a senha no campo
    await iniciar();
  } catch (erro) {
    mostrarErroEntrada(erro);
  }
});

elemento("botao-sair").addEventListener("click", () => {
  encerrarSessao();
  lista = [];
  statusSelecionado = "todos";
  termoDeBusca = "";
  generoSelecionado = undefined;
  campo("busca").value = "";
  encerrarEdicao();
  formulario("form-entrar").reset();
  mostrarFormulario(false); // volta sempre para "Entrar"
  iniciar();
});

// =====================================================================
// O COMEÇO: com sessão, mostra o sistema; sem, a entrada
// =====================================================================
async function iniciar(): Promise<void> {
  const sessao = sessaoAtual();
  elemento("tela-entrada").hidden = sessao !== undefined;
  elemento("tela-app").hidden = sessao === undefined;
  elemento("botao-sair").hidden = sessao === undefined;
  elemento("usuario-nome").textContent = sessao?.nome ?? "";
  if (!sessao) {
    return;
  }
  elemento("erro-entrada").textContent = "";
  elemento("erro").textContent = "";
  try {
    lista = await listarFilmes();
    desenhar();
    await Promise.all([atualizarPainel(), atualizarSugestoesDeGenero()]);
    // o nome do cabeçalho vem do banco (GET /api/eu)
    const eu = await buscarUsuarioLogado();
    elemento("usuario-nome").textContent = `Olá, ${eu.nome}`;
  } catch (erro) {
    mostrarErro(erro);
  }
}

iniciar();
