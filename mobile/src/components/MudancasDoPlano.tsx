import { Text, View } from 'react-native';

import { Ionicons } from '@/components/Icone';
import { isEn, t, tn } from '@/i18n';
import type { MudancasPlano, ResumoPlano } from '@/lib/comparacaoPlano';
import { alpha, colors, legivel, radius } from '@/theme';

const num = (n: number) => (isEn() ? String(n) : String(n).replace('.', ','));

/** Uma linha "antes → agora", com a seta para cima ou para baixo quando mudou */
function Linha({ rotulo, antes, agora, unidade, cor }: { rotulo: string; antes: number; agora: number; unidade: string; cor: string }) {
  const mudou = antes !== agora;
  const sobe = agora > antes;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={{ color: colors.textMuted, fontSize: 11, flex: 1 }}>{t(rotulo)}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 12, textDecorationLine: mudou ? 'line-through' : 'none' }}>{`${num(antes)}${unidade}`}</Text>
      <Ionicons name={mudou ? (sobe ? 'arrow-up' : 'arrow-down') : 'remove'} size={14} color={mudou ? cor : colors.textMuted} />
      <Text style={{ color: mudou ? colors.text : colors.textMuted, fontSize: 12, fontWeight: '900', minWidth: 52, textAlign: 'right' }}>{`${num(agora)}${unidade}`}</Text>
    </View>
  );
}

/**
 * "O que mudou no seu plano" (tela Plano pronto, ao refazer a anamnese): as respostas trocadas e o
 * plano de hoje até a prova, antes e agora.
 */
export function MudancasDoPlano({ m, accent }: { m: MudancasPlano; accent: string }) {
  const linhas: { rotulo: string; k: keyof ResumoPlano; unidade: string }[] = [
    { rotulo: 'Treinos por semana', k: 'treinosSemana', unidade: '' },
    { rotulo: 'Km por semana', k: 'kmSemana', unidade: ' km' },
    { rotulo: 'Maior longão', k: 'maiorLongao', unidade: ' km' },
    { rotulo: 'Treinos fortes até a prova', k: 'fortes', unidade: '' },
  ];
  return (
    <View style={{ marginTop: 12, borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(accent, 0.55), backgroundColor: colors.surface, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="git-compare" size={20} color={legivel(accent)} />
        <Text style={{ color: colors.text, fontWeight: '900', flex: 1 }}>{t('O que mudou no seu plano')}</Text>
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
        {m.treinosMudaram
          ? tn(m.treinosMudaram, '{n} treino de hoje até a prova mudou com as suas respostas.', '{n} treinos de hoje até a prova mudaram com as suas respostas.')
          : t('Os treinos de hoje até a prova continuam os mesmos.')}
      </Text>

      {m.semRespostasAntes ? null : m.respostas.length ? (
        <View style={{ marginTop: 10, gap: 6 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5 }}>{t('VOCÊ MUDOU')}</Text>
          {m.respostas.map((r) => (
            <View key={r.label} style={{ padding: 8, borderRadius: radius.md, backgroundColor: alpha(accent, 0.08) }}>
              <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>{t(r.label)}</Text>
              <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
                <Text style={{ color: colors.textMuted, textDecorationLine: 'line-through' }}>{r.antes ? t(r.antes) : '—'}</Text>
                {'  →  '}
                <Text style={{ fontWeight: '800' }}>{r.depois ? t(r.depois) : '—'}</Text>
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>{t('Você manteve as respostas: o plano foi refeito com a sua evolução de hoje.')}</Text>
      )}

      <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 12 }}>{t('DE HOJE ATÉ A PROVA: ANTES → AGORA')}</Text>
      {/* planos por tempo (adaptação com caminhada) não têm km: a linha 0 km → 0 km não aparece */}
      {linhas.filter((l) => m.antes[l.k] || m.depois[l.k]).map((l) => (
        <Linha key={l.k} rotulo={l.rotulo} antes={m.antes[l.k]} agora={m.depois[l.k]} unidade={l.unidade} cor={legivel(accent)} />
      ))}
    </View>
  );
}
