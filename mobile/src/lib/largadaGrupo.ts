/**
 * Largada em grupo à distância (migração 0058): quem está na mesma corrida marca um horário no Mural,
 * os outros participam, e na hora cada um começa a corrida livre de onde estiver. Ao salvar a corrida,
 * a participação fica como concluída (km e tempo) e aparece no Mural.
 */
import { t } from '@/i18n';

import { agendarLembrete, cancelarLembrete } from './saudades';
import { supabase, unwrap } from './supabase';

export interface LargadaGrupo {
  id: string;
  event_id: string;
  criado_por: string;
  criador_nome: string | null;
  titulo: string;
  inicio_em: string;
}

export interface ParticipanteLargada {
  largada_id: string;
  user_id: string;
  nome: string | null;
  avatar_url: string | null;
  concluido_em: string | null;
  distancia_km: number | null;
  duracao_s: number | null;
}

/** dá para começar de 10 min antes até 3 h depois do horário marcado */
export const ABRE_ANTES_MS = 10 * 60_000;
export const FECHA_DEPOIS_MS = 3 * 3600_000;
/** o Mural mostra as largadas dos últimos 7 dias e as próximas */
const MOSTRA_DIAS = 7;

export type SituacaoLargada = 'antes' | 'agora' | 'encerrada';
export function situacao(l: LargadaGrupo, agora = Date.now()): SituacaoLargada {
  const ini = new Date(l.inicio_em).getTime();
  if (agora < ini - ABRE_ANTES_MS) return 'antes';
  if (agora <= ini + FECHA_DEPOIS_MS) return 'agora';
  return 'encerrada';
}

/** "Começa em 2 h 10 min" / "Começa em 3 dias" */
export function faltaPara(iso: string, agora = Date.now()) {
  const min = Math.max(0, Math.round((new Date(iso).getTime() - agora) / 60_000));
  if (min < 60) return t('Começa em {n} min', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? t('Começa em {h} h {m} min', { h, m: min % 60 }) : t('Começa em {h} h', { h });
  const d = Math.round(h / 24);
  return d === 1 ? t('Começa amanhã') : t('Começa em {n} dias', { n: d });
}

export async function listarLargadas(eventId: string) {
  const agoraMs = Date.now();
  const desde = new Date(agoraMs - MOSTRA_DIAS * 86_400_000).toISOString();
  // as que ainda podem começar (até 3 h depois do horário) e as encerradas, cada uma com o seu limite
  const corte = new Date(agoraMs - FECHA_DEPOIS_MS).toISOString();
  const campos = 'id,event_id,criado_por,criador_nome,titulo,inicio_em';
  const [proximas, antigas] = await Promise.all([
    supabase.from('corre_largadas_grupo').select(campos).eq('event_id', eventId).gte('inicio_em', corte).order('inicio_em', { ascending: true }).limit(20).then(unwrap),
    supabase.from('corre_largadas_grupo').select(campos).eq('event_id', eventId).gte('inicio_em', desde).lt('inicio_em', corte).order('inicio_em', { ascending: false }).limit(10).then(unwrap),
  ]);
  const largadas = [...(proximas as LargadaGrupo[]), ...(antigas as LargadaGrupo[])];
  const participantes = largadas.length
    ? (unwrap(
        await supabase
          .from('corre_largada_participantes')
          .select('largada_id,user_id,nome,avatar_url,concluido_em,distancia_km,duracao_s')
          .in('largada_id', largadas.map((l) => l.id))
          .order('entrou_em', { ascending: true }),
      ) as ParticipanteLargada[])
    : [];
  // as próximas primeiro (da mais perto para a mais longe), depois as encerradas (da mais recente)
  return { largadas, participantes };
}

const lembreteId = (id: string) => `corre-largada-${id}`;

/** lembrete 10 min antes (só no celular, com a notificação permitida) */
function lembrar(l: Pick<LargadaGrupo, 'id' | 'titulo' | 'inicio_em'>) {
  void agendarLembrete(lembreteId(l.id), t('Largada em grupo daqui a 10 min 🏃'), t('"{titulo}": abra o Mural e toque em Começar agora.', { titulo: l.titulo }), new Date(new Date(l.inicio_em).getTime() - ABRE_ANTES_MS));
}

/** nome e foto vêm do cadastro (o banco preenche, migração 0059) */
export async function participar(l: LargadaGrupo, uid: string) {
  const { error } = await supabase.from('corre_largada_participantes').upsert({ largada_id: l.id, user_id: uid }, { onConflict: 'largada_id,user_id', ignoreDuplicates: true });
  if (error) throw error;
  lembrar(l);
}

export async function sair(l: LargadaGrupo, uid: string) {
  const { error } = await supabase.from('corre_largada_participantes').delete().eq('largada_id', l.id).eq('user_id', uid);
  if (error) throw error;
  void cancelarLembrete(lembreteId(l.id));
}

export async function marcarLargada(eventId: string, uid: string, titulo: string, inicioIso: string) {
  const { data, error } = await supabase
    .from('corre_largadas_grupo')
    .insert({ event_id: eventId, criado_por: uid, titulo: titulo.trim(), inicio_em: inicioIso })
    .select('id,event_id,criado_por,criador_nome,titulo,inicio_em')
    .single();
  if (error || !data) throw error ?? new Error('largada');
  const l = data as LargadaGrupo;
  await participar(l, uid);
  return l;
}

export async function apagarLargada(l: LargadaGrupo) {
  const { error } = await supabase.from('corre_largadas_grupo').delete().eq('id', l.id);
  if (error) throw error;
  void cancelarLembrete(lembreteId(l.id));
}
