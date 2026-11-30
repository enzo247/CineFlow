// Funções para achar os elementos da página pelo id.
// document.getElementById devolve HTMLElement | null — o elemento ou nada.
// Estas funções fazem num lugar só a verificação que o TypeScript exige:
// se o id não existir, o erro aparece na hora, com o nome do id.

export function elemento(id: string): HTMLElement {
  const encontrado = document.getElementById(id);
  if (!encontrado) {
    throw new Error(`Não existe nenhum elemento com o id "${id}".`);
  }
  return encontrado;
}

// Um <input>: devolve já com o tipo certo, para poder usar .value
export function campo(id: string): HTMLInputElement {
  const encontrado = elemento(id);
  if (!(encontrado instanceof HTMLInputElement)) {
    throw new Error(`O elemento "${id}" não é um <input>.`);
  }
  return encontrado;
}

// Um <select>
export function selecao(id: string): HTMLSelectElement {
  const encontrado = elemento(id);
  if (!(encontrado instanceof HTMLSelectElement)) {
    throw new Error(`O elemento "${id}" não é um <select>.`);
  }
  return encontrado;
}

// Um <textarea>
export function areaDeTexto(id: string): HTMLTextAreaElement {
  const encontrado = elemento(id);
  if (!(encontrado instanceof HTMLTextAreaElement)) {
    throw new Error(`O elemento "${id}" não é um <textarea>.`);
  }
  return encontrado;
}

// Um <form>: usado para o reset()
export function formulario(id: string): HTMLFormElement {
  const encontrado = elemento(id);
  if (!(encontrado instanceof HTMLFormElement)) {
    throw new Error(`O elemento "${id}" não é um <form>.`);
  }
  return encontrado;
}

// Atalho para criar um elemento com classe e texto
export function criar<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classe = "",
  texto = ""
): HTMLElementTagNameMap[K] {
  const novo = document.createElement(tag);
  if (classe) novo.className = classe;
  if (texto) novo.textContent = texto;
  return novo;
}
