import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, type ComponentRef, type Ref } from 'react';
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
}

/**
 * Arte 9:16 (formato Stories) capturada pelo react-native-view-shot.
 * Foto de fundo + métricas + gráfico da evolução até a prova.
 */
export function ShareCard({ ref, workout, event, history, photoUri, width, athleteName, daysToRace, show, chartMode, sponsors = [] }: Props) {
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
  const alturaMapa = Math.min(300 * s, height - topoMapa - base - 12 * s);
  const larguraMapa = width - 40 * s;
  const mapa = useMemo(
    () => (show.map && pontos.length > 1 && alturaMapa >= 110 * s ? desenharTrajeto(pontos, larguraMapa, alturaMapa, 18 * s) : null),
    [show.map, pontos, larguraMapa, alturaMapa, s],
  );

  return (
    <View ref={ref} collapsable={false} style={{ width, height, backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 * s }}>
      {photoUri ? (
        <Image source={photoUri} style={{ position: 'absolute', width, height }} contentFit="cover" />
      ) : (
        <LinearGradient colors={[c2, '#0C1511', c1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width, height }} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.55)', 'transparent', 'rgba(0,0,0,0.92)']} locations={[0, 0.35, 0.7]} style={{ position: 'absolute', width, height }} />

      {/* Topo: evento */}
      <View style={{ padding: 20 * s, flexDirection: 'row', alignItems: 'center', gap: 10 * s }}>
        {/* ícone da corrida cadastrado no admin (sem ícone: logo do Corre+) */}
        <View style={{ width: 58 * s, height: 58 * s, borderRadius: 16 * s, backgroundColor: event?.logo_url ? '#fff' : '#0C1511', padding: event?.logo_url ? 4 * s : 0, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, elevation: 6 }}>
          <Image source={event?.logo_url ? { uri: event.logo_url } : APP_LOGO} style={{ width: '100%', height: '100%', borderRadius: event?.logo_url ? 12 * s : 0 }} contentFit="contain" cachePolicy="memory-disk" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 * s }} numberOfLines={1}>
            {event?.name ?? t('Meu treino')}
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
        <View style={{ position: 'absolute', top: topoMapa, left: 20 * s, width: larguraMapa, height: alturaMapa, borderRadius: 16 * s, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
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
              {formatKm(workout.distance_km, 2)}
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
                      {m.logo_url ? (
                        <Image source={{ uri: m.logo_url }} style={{ width: '100%', height: '100%' }} contentFit="contain" cachePolicy="memory-disk" />
                      ) : (
                        <Text style={{ color: '#0C1511', fontWeight: '900', fontSize: 9 * s, textAlign: 'center' }} numberOfLines={2}>{m.name}</Text>
                      )}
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

function Metric({ label, value, s }: { label: string; value: string; s: number }) {
  return (
    <View>
      <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 * s, fontWeight: '800', letterSpacing: 2 }}>{label}</Text>
      <Text style={{ color: '#fff', fontSize: 28 * s, fontWeight: '900' }}>{value}</Text>
    </View>
  );
}
