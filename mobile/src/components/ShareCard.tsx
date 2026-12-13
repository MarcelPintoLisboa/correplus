import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState, type ComponentRef, type Ref } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { formatDate, formatDuration, formatKm, formatPace } from '@/lib/format';
import { desenharTrajeto, expandir, parciaisKm } from '@/lib/trajeto';
import type { RaceEvent, Sponsor, Workout } from '@/lib/types';

import { EvolutionChart, type ChartPoint } from './charts';
import { ParqueFundo } from './ParqueFundo';
import { t, tn } from '@/i18n';

const APP_LOGO = require('../../assets/images/logo.png');

export type ShareMetric = 'distance' | 'time' | 'pace' | 'map' | 'bestKm' | 'chart' | 'sponsors';

/** quantos patrocinadores cabem na faixa do post */
export const MAX_SPONSORS_NO_POST = 5;

/** "@marca", "marca" ou "instagram.com/marca" → "@marca" (vazio → null) */
export function instagramHandle(raw?: string | null) {
  if (!raw) return null;
  const nome = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@+/, '');
  return nome ? `@${nome}` : null;
}

export type ShareCardRef = ComponentRef<typeof View>;

interface Props {
  ref?: Ref<ShareCardRef>;
  workout: Workout;
  event: RaceEvent | null;
  history: ChartPoint[];
  photoUri?: string | null;
  width: number;
  athleteName?: string | null;
  daysToRace?: number | null;
  show: Record<ShareMetric, boolean>;
  chartMode: 'pace' | 'km';
  /** patrocinadores ativos da corrida, já na ordem de destaque */
  sponsors?: Sponsor[];
  /** enquadramento da foto de fundo (zoom, posição e escurecimento) */
  ajuste?: AjusteFoto;
  /** tamanho original da foto (vem do onLoad): define até onde dá para arrastar */
  fotoTamanho?: TamanhoFoto | null;
  onFotoTamanho?: (t: TamanhoFoto) => void;
  /** distância da prova em que a pessoa está inscrita (ex.: 21 km), ao lado do nome da corrida */
  provaKm?: number | null;
  /** posição e tamanho do mapa do percurso (arrastado pela pessoa) */
  posMapa?: PosicaoMapa;
}

/** deslocamento do mapa em fração da arte (x, y), a partir do lugar padrão, e tamanho (1 = padrão) */
export interface PosicaoMapa {
  x: number;
  y: number;
  escala: number;
}
export const MAPA_PADRAO: PosicaoMapa = { x: 0, y: 0, escala: 1 };
export const MAPA_ESCALA = { min: 0.5, max: 1.5 };

/** zoom (1 = preenche a arte), deslocamento em fração da arte (x, y) e escurecimento (0 a 0,7) */
export interface AjusteFoto {
  escala: number;
  x: number;
  y: number;
  escuro: number;
}
export type TamanhoFoto = { w: number; h: number };
export const AJUSTE_PADRAO: AjusteFoto = { escala: 1, x: 0, y: 0, escuro: 0 };

/** quanto a foto pode andar para cada lado (fração da arte) sem mostrar borda vazia */
export function limitesFoto(tam: TamanhoFoto | null | undefined, largura: number, altura: number, escala: number) {
  if (!tam || !tam.w || !tam.h) return { mx: 0, my: 0 };
  const cobre = Math.max(largura / tam.w, altura / tam.h);
  return {
    mx: Math.max(0, (tam.w * cobre * escala - largura) / 2 / largura),
    my: Math.max(0, (tam.h * cobre * escala - altura) / 2 / altura),
  };
}

const limitar = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/**
 * Arte 9:16 (formato Stories) capturada pelo react-native-view-shot.
 * Foto de fundo + métricas + gráfico da evolução até a prova.
 */
export function ShareCard({ ref, workout, event, history, photoUri, width, athleteName, daysToRace, show, chartMode, sponsors = [], ajuste = AJUSTE_PADRAO, fotoTamanho, onFotoTamanho, posMapa = MAPA_PADRAO, provaKm }: Props) {
  const marcas = show.sponsors ? sponsors.slice(0, MAX_SPONSORS_NO_POST) : [];
  const height = width * (16 / 9);
  const c1 = event?.primary_color ?? '#C7F753';
  const c2 = event?.secondary_color ?? '#24463A';
  const s = width / 360; // escala tipográfica

  // percurso do GPS e o km mais rápido (treino feito com o app)
  const pontos = useMemo(() => expandir(workout.trajeto), [workout.trajeto]);
  const melhorKm = useMemo(() => {
    const cheios = parciaisKm(pontos).filter((p) => p.metros >= 1000 && p.seg > 0);
    return cheios.length ? Math.min(...cheios.map((p) => p.seg)) : null;
  }, [pontos]);
  // altura do mapa: o que sobra entre o topo e o bloco de métricas (estimado pelo que está ligado)
  const topoMapa = 98 * s;
  const base = (22 + (show.distance ? 90 : 0) + 64 + 30 + 22) * s + (show.chart && history.length > 1 ? 130 * s : 0) + (marcas.length ? 75 * s : 0);
  const alturaBase = Math.min(300 * s, height - topoMapa - base - 12 * s);
  // com o mapa mexido pela pessoa, ele não precisa caber no espaço livre (ela escolhe onde fica)
  const mexido = posMapa.x !== 0 || posMapa.y !== 0 || posMapa.escala !== 1;
  const alturaPadrao = mexido ? Math.max(alturaBase, 180 * s) : alturaBase;
  const escalaMapa = Math.max(MAPA_ESCALA.min, Math.min(MAPA_ESCALA.max, posMapa.escala));
  const larguraMapa = Math.min(width - 8 * s, (width - 40 * s) * escalaMapa);
  const alturaMapa = Math.min(height - 8 * s, alturaPadrao * escalaMapa);
  // posição final sempre dentro da arte
  const esquerdaMapa = Math.max(0, Math.min(width - larguraMapa, (width - larguraMapa) / 2 + posMapa.x * width));
  const topoFinal = Math.max(0, Math.min(height - alturaMapa, topoMapa + posMapa.y * height));
  const mapa = useMemo(
    () => (show.map && pontos.length > 1 && (mexido || alturaMapa >= 110 * s) ? desenharTrajeto(pontos, larguraMapa, alturaMapa, 18 * s) : null),
    [show.map, pontos, larguraMapa, alturaMapa, s, mexido],
  );

  return (
    <View ref={ref} collapsable={false} style={{ width, height, backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 * s }}>
      {photoUri ? (
        <FotoAjustada uri={photoUri} largura={width} altura={height} ajuste={ajuste} tamanho={fotoTamanho} onTamanho={onFotoTamanho} />
      ) : (
        <LinearGradient colors={[c2, '#0C1511', c1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width, height }} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.55)', 'transparent', 'rgba(0,0,0,0.92)']} locations={[0, 0.35, 0.7]} style={{ position: 'absolute', width, height }} />

      {/* Topo: evento */}
      <View style={{ padding: 20 * s, flexDirection: 'row', alignItems: 'center', gap: 10 * s }}>
        {/* ícone da corrida cadastrado no admin (sem ícone ou imagem quebrada: logo do Corre+) */}
        <LogoCorrida url={event?.logo_url} s={s} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 * s }} numberOfLines={1}>
            {event?.name ?? t('Meu treino')}
            {event && provaKm ? <Text style={{ color: c1 }}>{`  ·  ${formatKm(provaKm, Number.isInteger(provaKm) ? 0 : 1)} km`}</Text> : null}
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 * s, fontWeight: '600' }}>
            {formatDate(workout.performed_at)}
            {daysToRace != null && daysToRace > 0 ? `  ·  ${tn(daysToRace, 'falta {n} dia', 'faltam {n} dias')}` : ''}
          </Text>
        </View>
        <View style={{ backgroundColor: c1, paddingHorizontal: 10 * s, paddingVertical: 5 * s, borderRadius: 99 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10 * s, letterSpacing: 1 }}>{t(workout.is_race ? 'PROVA' : 'TREINO')}</Text>
        </View>
      </View>

      {/* Mapa do percurso (GPS): parque ao fundo, trechos coloridos pelo ritmo, largada e chegada */}
      {mapa ? (
        <View style={{ position: 'absolute', top: topoFinal, left: esquerdaMapa, width: larguraMapa, height: alturaMapa, borderRadius: 16 * s, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
          <Svg width={larguraMapa} height={alturaMapa}>
            <ParqueFundo largura={larguraMapa} altura={alturaMapa} semente={Math.floor((pontos[0]?.t ?? 1) / 1000)} />
            {mapa.caminhos.map((c) => (
              <Path key={`s${c.cor}`} d={c.d} stroke="rgba(0,0,0,0.4)" strokeWidth={9 * s} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            ))}
            {mapa.caminhos.map((c) => (
              <Path key={c.cor} d={c.d} stroke={c.cor} strokeWidth={5 * s} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            ))}
            <Circle cx={mapa.largada.x} cy={mapa.largada.y} r={7 * s} fill="#00E676" stroke="#fff" strokeWidth={2 * s} />
            <Circle cx={mapa.chegada.x} cy={mapa.chegada.y} r={7 * s} fill="#fff" stroke="#FF3D71" strokeWidth={3 * s} />
          </Svg>
        </View>
      ) : null}

      {/* Base: métricas */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 22 * s }}>
        {show.distance ? (
          <View style={{ marginBottom: 8 * s }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 * s, fontWeight: '800', letterSpacing: 2 }}>{t('DISTÂNCIA')}</Text>
            <Text style={{ color: '#fff', fontSize: 64 * s, fontWeight: '900', letterSpacing: -2, lineHeight: 68 * s }}>
              {formatKm(workout.distance_km, 3)}
              <Text style={{ fontSize: 22 * s, color: c1 }}> km</Text>
            </Text>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: (show.bestKm && melhorKm ? 16 : 24) * s, marginBottom: 14 * s }}>
          {show.time ? <Metric label={t('TEMPO')} value={formatDuration(workout.duration_seconds)} s={s} /> : null}
          {show.pace ? <Metric label="PACE" value={`${formatPace(workout.avg_pace_seconds)}/km`} s={s} /> : null}
          {show.bestKm && melhorKm ? <Metric label={t('MELHOR KM')} value={formatPace(melhorKm)} s={s} /> : null}
        </View>

        {show.chart && history.length > 1 ? (
          <View style={{ backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14 * s, padding: 10 * s, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10 * s, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 * s }}>
              {t(chartMode === 'pace' ? 'EVOLUÇÃO DO PACE' : 'KM ACUMULADOS')} · {t('{n} TREINOS', { n: history.length })}
            </Text>
            <EvolutionChart
              data={history}
              width={width - 64 * s}
              height={90 * s}
              color={c1}
              color2={c2}
              invert={chartMode === 'pace'}
              showLabels={false}
            />
          </View>
        ) : null}

        {/* Patrocinadores: logo + @ do Instagram cadastrado em cada marca */}
        {marcas.length ? (
          <View style={{ marginTop: 14 * s }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 9 * s, fontWeight: '800', letterSpacing: 2, marginBottom: 6 * s }}>{t('PATROCÍNIO')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 * s }}>
              {marcas.map((m) => {
                const arroba = instagramHandle(m.instagram);
                return (
                  <View key={m.id} style={{ flex: 1, maxWidth: 66 * s, alignItems: 'center' }}>
                    <View style={{ width: '100%', aspectRatio: 1.6, borderRadius: 10 * s, backgroundColor: '#fff', padding: 5 * s, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      <LogoPatrocinador url={m.logo_url} nome={m.name} s={s} />
                    </View>
                    {arroba ? (
                      <Text style={{ color: '#fff', fontSize: 8 * s, fontWeight: '700', marginTop: 3 * s }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                        {arroba}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 * s }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 * s }}>{athleteName ?? ''}</Text>
          <Text style={{ color: c1, fontWeight: '900', fontSize: 12 * s }}>{event?.hashtag ?? '#RumoAProva'}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Foto de fundo enquadrada: no tamanho que cobre a arte (como "cover"), com zoom e deslocamento
 * limitados para nunca mostrar borda vazia, e uma camada escura opcional.
 */
function FotoAjustada({ uri, largura, altura, ajuste, tamanho, onTamanho }: {
  uri: string; largura: number; altura: number; ajuste: AjusteFoto; tamanho?: TamanhoFoto | null; onTamanho?: (t: TamanhoFoto) => void;
}) {
  const cobre = tamanho ? Math.max(largura / tamanho.w, altura / tamanho.h) : 1;
  const w = tamanho ? tamanho.w * cobre : largura;
  const h = tamanho ? tamanho.h * cobre : altura;
  const { mx, my } = limitesFoto(tamanho, largura, altura, ajuste.escala);
  return (
    <>
      <Image
        source={uri}
        onLoad={(e) => onTamanho?.({ w: e.source.width, h: e.source.height })}
        style={{
          position: 'absolute',
          left: (largura - w) / 2,
          top: (altura - h) / 2,
          width: w,
          height: h,
          transform: [{ translateX: limitar(ajuste.x, mx) * largura }, { translateY: limitar(ajuste.y, my) * altura }, { scale: ajuste.escala }],
        }}
        contentFit={tamanho ? 'fill' : 'cover'}
      />
      {ajuste.escuro > 0 ? <View style={{ position: 'absolute', width: largura, height: altura, backgroundColor: `rgba(0,0,0,${ajuste.escuro})` }} /> : null}
    </>
  );
}

function Metric({ label, value, s }: { label: string; value: string; s: number }) {
  return (
    <View>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 * s, fontWeight: '800', letterSpacing: 2 }}>{label}</Text>
      <Text style={{ color: '#fff', fontSize: 28 * s, fontWeight: '900' }}>{value}</Text>
    </View>
  );
}

/** ícone da corrida no topo da arte; sem ícone, ou se a imagem não carregar, entra o logo do Corre+ */
function LogoCorrida({ url, s }: { url?: string | null; s: number }) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const usar = url && falhou !== url ? url : null;
  return (
    <View style={{ width: 58 * s, height: 58 * s, borderRadius: 16 * s, backgroundColor: usar ? '#fff' : '#0C1511', padding: usar ? 4 * s : 0, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 }}>
      <Image
        source={usar ? { uri: usar } : APP_LOGO}
        onError={() => usar && setFalhou(usar)}
        style={{ width: '100%', height: '100%', borderRadius: usar ? 12 * s : 0 }}
        contentFit="contain"
        cachePolicy="memory-disk"
      />
    </View>
  );
}

/** logo do patrocinador; sem logo, ou se a imagem não carregar, mostra o nome (nunca um quadro vazio) */
function LogoPatrocinador({ url, nome, s }: { url?: string | null; nome: string; s: number }) {
  const [falhou, setFalhou] = useState<string | null>(null);
  if (url && falhou !== url) {
    return <Image source={{ uri: url }} onError={() => setFalhou(url)} style={{ width: '100%', height: '100%' }} contentFit="contain" cachePolicy="memory-disk" />;
  }
  return (
    <Text style={{ color: '#0C1511', fontWeight: '900', fontSize: 9 * s, textAlign: 'center' }} numberOfLines={2}>
      {nome}
    </Text>
  );
}
