import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export const SEGREDO = process.env.JWT_SEGREDO || "troque-este-segredo";

// O que vai dentro do token: só o id. Nada de nome, e-mail ou senha.
interface ConteudoToken {
  id: number;
}

// Middleware: roda antes da rota e só deixa passar quem tem token válido
export function exigirLogin(req: Request, res: Response, next: NextFunction): void {
  const cabecalho = req.headers.authorization;
  const token = cabecalho?.startsWith("Bearer ") ? cabecalho.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ erro: "Faça login para continuar." });
    return;
  }
  try {
    const dados = jwt.verify(token, SEGREDO) as ConteudoToken;
    res.locals.usuarioId = dados.id; // a rota lê o dono daqui
    next();
  } catch {
    res.status(401).json({ erro: "Sua sessão expirou. Entre de novo." });
  }
}

// Quem está logado nesta requisição. A API confia no id do token,
// nunca num usuario_id mandado pela página.
export function usuarioDe(res: Response): number {
  return res.locals.usuarioId as number;
}

export function gerarToken(id: number): string {
  const conteudo: ConteudoToken = { id };
  return jwt.sign(conteudo, SEGREDO, { expiresIn: "8h" });
}
