import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { t } from '@/i18n';

import { FiltroDistancia } from './gpsFiltro';
import type { PontoTrajeto } from './trajeto';

/**
 * Medição da distância do treino guiado pelo GPS do celular.
 *
 * O GPS roda numa tarefa de segundo plano, ligada com o app aberto na largada, e continua medindo com o
 * celular bloqueado ou o app em segundo plano. Basta a permissão "durante o uso":
 *  - no Android, o serviço com a notificação fixa ("Corre+ medindo seu treino") mantém a localização;
 *  - no iPhone, aparece o indicador azul de localização no topo da tela.
 * Não pede mais a permissão "o tempo todo". Só se a tarefa não ligar, mede com o app aberto ('tela').
 *
 * Aqui: pontos com precisão pior que 30 m são ignorados, a largada espera um ponto preciso e a localização
 * simulada (app de GPS falso) não conta e fica marcada. A soma da distância (velocidade do GPS calibrada pela
 * posição nos trechos retos, GPS perdido coberto pelo ritmo, saltos e veículo) fica em lib/gpsFiltro.ts.
 */

export const TAREFA_GPS = 'corre-gps-treino';

const PRECISAO_MAX = 30;
/** precisão exigida para o primeiro ponto (largada): evita a ponta falsa no começo do desenho */
const PRECISAO_LARGADA = 15;
/** sem ponto bom na largada depois disso: aceita até PRECISAO_MAX */
const ESPERA_LARGADA_MS = 15000;

export interface EstadoGps {
  ativo: boolean;
  pausado: boolean;
  /** 'fundo' = mede com o celular bloqueado; 'tela' = só com o app aberto */
  modo: 'fundo' | 'tela' | null;
  metros: number;
  /** precisão do último ponto recebido, em metros */
  precisao: number | null;
  /** horário (ms) do último ponto recebido */
  sinalEm: number;
  /** algum ponto veio de localização simulada */
  simulado: boolean;
  /** pace do momento em s/km (null parado ou sem sinal) */
  paceAtual?: number | null;
  /** quantos pontos o trajeto tem (muda quando o desenho precisa atualizar) */
  pontos: number;
  /** metros andados acima de 43 km/h (carro, ônibus, moto): não contam na corrida, mas o app avisa */
  metrosVeiculo: number;
}

const estado: EstadoGps = { ativo: false, pausado: false, modo: null, metros: 0, precisao: null, sinalEm: 0, simulado: false, pontos: 0, metrosVeiculo: 0 };
/** soma a distância do treino (ver lib/gpsFiltro.ts) */
let filtro = new FiltroDistancia();
let assinatura: Location.LocationSubscription | null = null;
/** (horário, metros acumulados) dos últimos 60 s, para o pace do momento */
let amostras: { t: number; m: number }[] = [];
/** pontos aceitos do percurso (para o desenho do trajeto) */
let trajeto: PontoTrajeto[] = [];
/** precisão dos últimos pontos recebidos (para saber se o GPS já estabilizou antes da largada) */
let recentes: { t: number; acc: number }[] = [];
/** quando o GPS foi ligado (para a espera do primeiro ponto bom) */
let ligadoEm = 0;

/** Pace do momento (s/km) nos últimos ~30 s de corrida; null se parado ou sem dados */
function paceAtual() {
  const ult = amostras[amostras.length - 1];
  if (!ult || estado.pausado || Date.now() - ult.t > 15000) return null;
  const ini = amostras.find((a) => a.t >= ult.t - 30000) ?? amostras[0];
  const dm = ult.m - ini.m;
  const dt = (ult.t - ini.t) / 1000;
  return dm >= 20 && dt > 0 ? dt / (dm / 1000) : null;
}

function receber(locs: Location.LocationObject[]) {
  if (!estado.ativo) return;
  for (const l of locs) {
    estado.sinalEm = Math.max(estado.sinalEm, l.timestamp);
    estado.precisao = l.coords.accuracy;
    recentes.push({ t: Date.now(), acc: l.coords.accuracy ?? 99 });
    if (recentes.length > 10) recentes.shift();
    if (l.mocked) {
      estado.simulado = true;
      continue;
    }
    if (estado.pausado) continue;
    const acc = l.coords.accuracy ?? 99;
    if (acc > PRECISAO_MAX) {
      // sinal ruim: não conta, mas o filtro fica sabendo (no buraco, completa pelo ritmo)
      filtro.marcarLeituraRuim(l.timestamp);
      continue;
    }
    // largada: espera um ponto preciso (os primeiros do GPS costumam vir deslocados)
    if (!trajeto.length && acc > PRECISAO_LARGADA && Date.now() - ligadoEm < ESPERA_LARGADA_MS) continue;
    const vel = l.coords.speed;
    const p = { lat: l.coords.latitude, lon: l.coords.longitude, t: l.timestamp, acc, v: vel != null && vel >= 0 ? vel : null };
    // a distância (velocidade do GPS calibrada, GPS perdido, saltos e veículo) fica no filtro (lib/gpsFiltro.ts)
    const r = filtro.receber(p);
    estado.metrosVeiculo = filtro.metrosVeiculo;
    if (!r) continue;
    estado.metros = filtro.metros;
    if (r === 'ponto') {
      amostras.push({ t: p.t, m: estado.metros });
      while (amostras.length && amostras[0].t < p.t - 60000) amostras.shift();
    }
    // 'quebra': começo do trajeto, recomeço depois da pausa ou depois de um veículo (não liga ao trecho anterior)
    trajeto.push({ lat: p.lat, lon: p.lon, t: p.t, m: estado.metros, ...(r === 'quebra' ? { quebra: true } : null) });
    estado.pontos = trajeto.length;
  }
}

// A tarefa precisa ser definida no escopo do módulo (importado no _layout raiz)
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(TAREFA_GPS)) {
  TaskManager.defineTask(TAREFA_GPS, async ({ data, error }) => {
    if (error || !data) return;
    const locs = (data as { locations?: Location.LocationObject[] }).locations;
    if (locs?.length) receber(locs);
  });
}

/**
 * Liga o GPS. Chame com o app aberto (na largada): a tarefa de segundo plano só pode ser ligada assim,
 * e depois continua com a tela bloqueada mesmo com a permissão "durante o uso".
 * Retorna null se o corredor negou a localização.
 */
export async function iniciarGps(): Promise<EstadoGps['modo']> {
  await pararGps();
  zerarGps();
  const fg = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (fg?.status !== 'granted') return null;

  estado.ativo = true;
  ligadoEm = Date.now();
  recentes = [];

  if (Platform.OS !== 'web') {
    try {
      await Location.startLocationUpdatesAsync(TAREFA_GPS, {
        accuracy: Location.Accuracy.BestForNavigation,
        distanceInterval: 3,
        timeInterval: 1000,
        activityType: Location.ActivityType.Fitness,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: t('Corre+ medindo seu treino'),
          notificationBody: t('O GPS está registrando a distância do treino guiado.'),
          notificationColor: '#00E676',
          killServiceOnDestroy: true,
        },
      });
      estado.modo = 'fundo';
      return 'fundo';
    } catch {
      // a tarefa não ligou (ex.: localização desativada no aparelho): mede com o app aberto
    }
  }

  assinatura = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3, timeInterval: 1000 },
    (l) => receber([l]),
  );
  estado.modo = 'tela';
  return 'tela';
}

/** Zera distância, percurso, pace e sinal (começo de treino: nada do treino anterior aparece) */
export function zerarGps() {
  Object.assign(estado, { ativo: false, pausado: false, modo: null, metros: 0, precisao: null, sinalEm: 0, simulado: false, pontos: 0, metrosVeiculo: 0 });
  trajeto = [];
  amostras = [];
  filtro = new FiltroDistancia();
}

export async function pararGps() {
  estado.ativo = false;
  desligarSondaPrecisao();
  assinatura?.remove();
  assinatura = null;
  if (Platform.OS !== 'web') {
    const rodando = await Location.hasStartedLocationUpdatesAsync(TAREFA_GPS).catch(() => false);
    if (rodando) await Location.stopLocationUpdatesAsync(TAREFA_GPS).catch(() => {});
  }
}

/** Pausado não soma distância; ao continuar, recomeça do próximo ponto (o trecho da pausa não conta) */
export function pausarGps(pausado: boolean) {
  estado.pausado = pausado;
  if (!pausado) {
    amostras = [];
    // o trecho novo não liga ao anterior; a calibração da velocidade do GPS continua valendo
    filtro.recomecar();
  }
}

export function lerGps(): EstadoGps {
  return { ...estado, paceAtual: paceAtual() };
}

/** Pontos do percurso do treino atual (não altere o array devolvido) */
export function lerTrajeto(): readonly PontoTrajeto[] {
  return trajeto;
}

/** pontos seguidos com boa precisão para considerar o GPS estável */
const ESTAVEL_PONTOS = 3;
/** precisão (m) em que a corrida começa a ser registrada sozinha */
export const PRECISAO_INICIO = 10;

/**
 * O GPS já estabilizou? (antes da largada) Estável = os últimos pontos chegaram
 * nos últimos segundos, todos com precisão de até PRECISAO_INICIO (10) metros.
 */
export function gpsEstavel() {
  const agora = Date.now();
  const ult = recentes.slice(-ESTAVEL_PONTOS);
  return ult.length === ESTAVEL_PONTOS && agora - ult[0].t < 10000 && ult.every((r) => r.acc <= PRECISAO_INICIO);
}

/** leitura extra da espera da largada (ver ligarSondaPrecisao) */
let sonda: Location.LocationSubscription | null = null;
/** evita que uma sonda pedida antes de desligar fique ligada depois */
let sondaVez = 0;

/**
 * Enquanto espera a largada: lê o GPS a cada segundo, mesmo parado, só para medir a precisão.
 * O GPS do treino manda posição a cada 3 m de deslocamento; parado (como a tela pede), quase não
 * chegavam leituras e a corrida não começava sozinha. A sonda não soma distância nem percurso.
 */
export async function ligarSondaPrecisao() {
  desligarSondaPrecisao();
  if (Platform.OS === 'web') return;
  const vez = ++sondaVez;
  try {
    const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 0, timeInterval: 1000 }, (l) => {
      if (!estado.ativo) return;
      estado.sinalEm = Math.max(estado.sinalEm, l.timestamp);
      estado.precisao = l.coords.accuracy;
      if (l.mocked) estado.simulado = true;
      recentes.push({ t: Date.now(), acc: l.coords.accuracy ?? 99 });
      if (recentes.length > 10) recentes.shift();
    });
    if (vez !== sondaVez) s.remove();
    else sonda = s;
  } catch {
    // sem a sonda vale a leitura do GPS do treino
  }
}

/** Desliga a leitura extra da espera (na largada ou ao sair) */
export function desligarSondaPrecisao() {
  sondaVez++;
  sonda?.remove();
  sonda = null;
}

/** Recomeça a espera do primeiro ponto preciso da largada (o GPS ficou ligado esperando estabilizar) */
export function marcarLargadaGps() {
  ligadoEm = Date.now();
}
