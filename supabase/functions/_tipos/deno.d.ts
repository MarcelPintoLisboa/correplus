// Tipos do Deno só para o editor (o Cursor/VS Code confere estes arquivos com o TypeScript do Node).
// As Edge Functions rodam no Deno do Supabase, que já tem tudo isto; este arquivo não é publicado.

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

// pacotes "npm:" sem tipos na máquina: ficam como any no editor
// (o supabase-js usa os tipos de verdade, de mobile/node_modules, pelo tsconfig.json desta pasta)
declare module 'npm:nodemailer@6.9.16' {
  const nodemailer: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  export default nodemailer;
}
declare module 'npm:@anthropic-ai/sdk' {
  /** só o que a corre-plano-ia usa */
  class APIError extends Error {
    status?: number;
  }
  interface Mensagem {
    stop_reason: string | null;
    model: string;
    content: { type: string; text?: string }[];
    usage: { input_tokens: number; output_tokens: number };
  }
  export default class Anthropic {
    constructor(opcoes: { apiKey?: string });
    beta: { messages: { stream(params: Record<string, unknown>): { finalMessage(): Promise<Mensagem> } } };
    static APIError: typeof APIError;
    static AuthenticationError: typeof APIError;
    static PermissionDeniedError: typeof APIError;
    static RateLimitError: typeof APIError;
    static BadRequestError: typeof APIError;
  }
}
