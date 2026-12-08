import { t } from '@/i18n';

import { formatDate, formatTime } from './format';
import { supabase } from './supabase';

export type RaceAccessReason = 'ok' | 'desativado' | 'nao_inscrito' | 'encerrada';

interface Situacao {
  id: string;
  motivo: RaceAccessReason;
  nome: string | null;
  data_corrida: string | null;
  acesso_horas_apos: number | null;
  fecha_em: string | null;
  gestor: boolean;
}

/** Explicação pronta para mostrar: o que aconteceu e o que fazer */
export interface RaceAccess {
  ok: boolean;
  reason: RaceAccessReason;
  title: string;
  message: string;
  /** o próprio usuário (gestor) resolve: botão que leva à tela certa */
  fix: { label: string; route: string } | null;
}

/**
 * Diz se o usuário pode usar a corrida (anamnese, plano...) e, se não puder, por quê.
 * Devolve null se o servidor ainda não tem a função (migração 027), para não travar o app.
 */
export async function checkRaceAccess(eventId: string): Promise<RaceAccess | null> {
  const { data, error } = await supabase.rpc('corre_situacao_corrida', { p_event_id: eventId });
  if (error || !data) return null;
  return explain(data as Situacao);
}

function explain(s: Situacao): RaceAccess {
  const nome = s.nome ?? '';
  const base: Pick<RaceAccess, 'ok' | 'reason' | 'fix'> = { ok: false, reason: s.motivo, fix: null };
  switch (s.motivo) {
    case 'ok':
      return { ...base, ok: true, title: '', message: '' };

    case 'encerrada': {
      const quando = s.fecha_em ? t('{d} às {h}', { d: formatDate(s.fecha_em), h: formatTime(s.fecha_em) }) : '';
      const regra = s.acesso_horas_apos ? t('o acesso fecha {h} h depois da largada', { h: s.acesso_horas_apos }) : '';
      const oQue = t('A corrida "{nome}" foi encerrada em {quando} ({regra}). Por isso não dá mais para responder a anamnese nem gerar o plano dela.', { nome, quando, regra });
      if (s.gestor) {
        return {
          ...base,
          fix: { label: t('Reabrir a corrida'), route: `/admin/event-form?id=${s.id}` },
          title: t('Corrida encerrada'),
          message: `${oQue}\n\n${t('Você organiza esta corrida e pode reabrir: toque em "Reabrir a corrida" e corrija a "Data da corrida" ou deixe vazio o campo "Acesso dos corredores após a largada (horas)" para ela nunca fechar.')}`,
        };
      }
      return { ...base, title: t('Corrida encerrada'), message: `${oQue}\n\n${t('Se a data estiver errada ou você ainda vai correr, fale com a organização da corrida para reabrir o acesso.')}` };
    }

    case 'desativado':
      return {
        ...base,
        title: t('Cadastro desativado'),
        message: t('Seu cadastro no Corre+ está desativado, por isso não dá para responder a anamnese da corrida "{nome}". Fale com a organização da corrida para reativar seu acesso e depois tente de novo.', { nome }),
      };

    case 'nao_inscrito':
      return {
        ...base,
        fix: s.gestor ? { label: t('Inscrever-me na corrida'), route: `/admin/registrations?eventId=${s.id}` } : null,
        title: t('Você não está inscrito'),
        message: s.gestor
          ? t('Você organiza a corrida "{nome}", mas não está inscrito nela como corredor. Para fazer a anamnese, inscreva-se em Gestão → Corredores da corrida.', { nome })
          : t('Você não está inscrito na corrida "{nome}". Fale com a organização da corrida para ser associado a ela e depois responda a anamnese.', { nome }),
      };
  }
}
