/**
 * Dados do painel da corrida na tela bloqueada (Live Activity no iPhone, notificação com layout próprio
 * no Android). Tudo já vem formatado e traduzido: o layout roda num ambiente isolado, sem `t()` nem `format`.
 */
export type PainelCorrida = {
  /** "Em treino" ou "Pausado" */
  estado: string;
  pausado: boolean;
  /** treino do plano (tem o botão Próxima etapa) */
  temEtapas: boolean;
  /** "0,172" */
  km: string;
  tempo: string;
  paceAtual: string;
  paceMedio: string;
  velAtual: string;
  velMedia: string;
  /** "Etapa 3 de 8: Tiro · faltam 250 m" ou "" */
  etapa: string;
  /** rótulos já traduzidos */
  r: {
    distancia: string;
    tempo: string;
    paceAtual: string;
    paceMedio: string;
    velAtual: string;
    velMedia: string;
    pausar: string;
    continuar: string;
    proxima: string;
    encerrar: string;
  };
};

