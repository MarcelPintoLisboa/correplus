import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';

import { ParqueFundo } from '@/components/ParqueFundo';
import { t } from '@/i18n';
import { formatKm, formatPace } from '@/lib/format';
import { CORES_RITMO, desenharTrajeto, expandir, parciaisKm, type PontoTrajeto, type TrajetoSalvo } from '@/lib/trajeto';
import { alpha, colors, radius } from '@/theme';

/**
 * Desenho do percurso medido pelo GPS sobre um mapa fictício de parque (só ambientação): o caminho no formato real,
 * colorido pelo ritmo (verde = mais rápido, vermelho = mais lento), com a largada,
 * a chegada e a marca de cada km. Ao vivo, o parque já aparece antes dos primeiros passos (com o ponto "você"
 * no meio) e o caminho começa a ser desenhado quando o GPS registra os primeiros metros.
 * `semente` fixa o parque (o mesmo antes e depois dos primeiros pontos); sem ela, vem do início da corrida.
 */
export function TrajetoGrafico({ pontos, largura, altura = 220, aoVivo, semente }: { pontos: readonly PontoTrajeto[]; largura: number; altura?: number; aoVivo?: boolean; semente?: number }) {
  const d = useMemo(() => desenharTrajeto(pontos, largura, altura), [pontos, largura, altura]);

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
      {d ? (
        <Svg width={largura} height={altura}>
          {/* parque fictício ao fundo; a semente vem do início da corrida (o mesmo parque a cada vez que ela é vista) */}
          <ParqueFundo largura={largura} altura={altura} semente={semente ?? Math.floor((pontos[0]?.t ?? 1) / 1000)} />
          {/* sombra do caminho para destacar do fundo */}
          {d.caminhos.map((c) => (
            <Path key={`s${c.cor}`} d={c.d} stroke={alpha('#000000', 0.35)} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
          {d.caminhos.map((c) => (
            <Path key={c.cor} d={c.d} stroke={c.cor} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
          {d.kms.map((k) => (
            <G key={k.km}>
              <Circle cx={k.x} cy={k.y} r={9} fill={colors.bg} stroke={colors.text} strokeWidth={1.5} />
              <SvgText x={k.x} y={k.y + 3.5} fontSize={10} fontWeight="bold" fill={colors.text} textAnchor="middle">
                {String(k.km)}
              </SvgText>
            </G>
          ))}
          <Circle cx={d.largada.x} cy={d.largada.y} r={7} fill={colors.success} stroke={colors.bg} strokeWidth={2} />
          {aoVivo ? (
            <>
              <Circle cx={d.chegada.x} cy={d.chegada.y} r={12} fill={alpha(colors.cyan, 0.25)} />
              <Circle cx={d.chegada.x} cy={d.chegada.y} r={6} fill={colors.cyan} stroke={colors.bg} strokeWidth={2} />
            </>
          ) : (
            <Circle cx={d.chegada.x} cy={d.chegada.y} r={7} fill={colors.text} stroke={colors.danger} strokeWidth={3} />
          )}
        </Svg>
      ) : aoVivo ? (
        // antes dos primeiros passos: o parque já aparece, com você no meio; o caminho vem depois
        <View style={{ height: altura }}>
          <Svg width={largura} height={altura}>
            <ParqueFundo largura={largura} altura={altura} semente={semente ?? 1} />
            <Circle cx={largura / 2} cy={altura / 2} r={12} fill={alpha(colors.cyan, 0.25)} />
            <Circle cx={largura / 2} cy={altura / 2} r={6} fill={colors.cyan} stroke={colors.bg} strokeWidth={2} />
          </Svg>
          <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10, alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 10, fontWeight: '700', textAlign: 'center', backgroundColor: alpha(colors.bg, 0.75), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' }}>
              {t('O percurso começa a ser desenhado nos primeiros passos.')}
            </Text>
          </View>
        </View>
      ) : (
        <View style={{ height: altura, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('O desenho do percurso aparece assim que o GPS registrar os primeiros metros.')}</Text>
        </View>
      )}

      {d ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Legenda cor={colors.success} texto={t('Largada')} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: colors.textMuted, fontSize: 9 }}>{t('rápido')}</Text>
            {CORES_RITMO.map((c) => (
              <View key={c} style={{ width: 14, height: 5, borderRadius: 3, backgroundColor: c }} />
            ))}
            <Text style={{ color: colors.textMuted, fontSize: 9 }}>{t('lento')}</Text>
          </View>
          <Legenda cor={aoVivo ? colors.cyan : colors.text} texto={t(aoVivo ? 'Você' : 'Chegada')} />
        </View>
      ) : null}
    </View>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: cor }} />
      <Text style={{ color: colors.textMuted, fontSize: 9 }}>{texto}</Text>
    </View>
  );
}

/** Tempo de cada km (barras: quanto maior, mais rápido), com o km mais rápido em destaque */
export function ParciaisKm({ pontos, cor = colors.primary }: { pontos: readonly PontoTrajeto[]; cor?: string }) {
  const parciais = useMemo(() => parciaisKm(pontos), [pontos]);
  if (!parciais.length) return null;
  // ritmo de cada parcial (o trecho final é proporcional à distância)
  const ritmos = parciais.map((p) => p.seg / (p.metros / 1000));
  const melhor = Math.min(...ritmos.filter((r, i) => parciais[i].metros === 1000 || parciais.length === 1));
  const max = Math.max(...ritmos);
  const min = Math.min(...ritmos);

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 }}>
      {parciais.map((p, i) => {
        const r = ritmos[i];
        // barra maior = mais rápido; mínimo de 25% para o km mais lento não sumir
        const largura = max === min ? 100 : 25 + ((max - r) / (max - min)) * 75;
        const destaque = r === melhor;
        return (
          <View key={p.km} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '800', width: 52, fontSize: 10 }}>
              {p.metros === 1000 ? `km ${p.km}` : `${p.metros} m`}
            </Text>
            <View style={{ flex: 1, height: 16, borderRadius: 8, backgroundColor: alpha(colors.text, 0.06), overflow: 'hidden' }}>
              <View style={{ width: `${largura}%`, height: '100%', borderRadius: 8, backgroundColor: destaque ? colors.success : alpha(cor, 0.75) }} />
            </View>
            <Text style={{ color: destaque ? colors.success : colors.text, fontWeight: '900', width: 54, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {formatPace(r)}
            </Text>
            {/* velocidade média do km: 3600 s ÷ pace (s/km) */}
            <Text style={{ color: destaque ? colors.success : colors.textMuted, fontWeight: '800', width: 72, textAlign: 'right', fontSize: 11, fontVariant: ['tabular-nums'] }}>
              {formatKm(r > 0 ? 3600 / r : 0, 1)} km/h
            </Text>
          </View>
        );
      })}
      <Text style={{ color: colors.textDim, fontSize: 9 }}>{t('Pace (min/km) e velocidade (km/h) de cada km. Em verde, o km mais rápido.')}</Text>
    </View>
  );
}

/** Percurso de um treino salvo: desenho do trajeto + pace de cada km */
export function PercursoSalvo({ trajeto, cor }: { trajeto?: TrajetoSalvo | null; cor?: string }) {
  const largura = useLarguraConteudo();
  const pontos = useMemo(() => expandir(trajeto), [trajeto]);
  if (pontos.length < 2) return null;
  return (
    <View style={{ gap: 10 }}>
      <TrajetoGrafico pontos={pontos} largura={Math.min(largura, 688)} altura={240} />
      <ParciaisKm pontos={pontos} cor={cor} />
    </View>
  );
}
