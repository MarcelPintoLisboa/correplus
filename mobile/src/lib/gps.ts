import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { t } from '@/i18n';

import type { PontoTrajeto } from './trajeto';

/**
 * Medição da distância do treino guiado pelo GPS do celular.
 *
 * Com a permissão "o tempo todo" o GPS roda numa tarefa de segundo plano
 * (no Android com a notificação fixa do serviço), então continua medindo com o
 * celular bloqueado no bolso. Sem ela, mede só com o app aberto.
 *
 * Filtros para a distância ser confiável:
 *  - pontos com precisão pior que 30 m são ignorados;
 *  - saltos acima de 12 m/s (43 km/h) são ignorados (erro de GPS, carro, ônibus); o que foi andado
 *    nessa velocidade fica em metrosVeiculo e a tela do fim avisa que não contou;
 *  - deslocamentos menores que o ruído do GPS não somam (parado não acumula km);
 *  - a distância de cada trecho usa a VELOCIDADE medida pelo GPS (Doppler), integrada no tempo, conferida
 *    com a posição (entre 40% e 120% da linha reta + 2 m). A posição sozinha erra para mais (o ruído faz
 *    zigue-zague) e para menos (corta as curvas). Em simulação de pista com GPS bom, médio e ruim, o erro
 *    caiu de +3% a +44% para dentro de ±2%. Aparelho que não informa a velocidade volta para a posição;
 *  - localização simulada (app de GPS falso) não conta e fica marcada.
 */

export const TAREFA_GPS = 'corre-gps-treino';

const PRECISAO_MAX = 30;
const VELOCIDADE_MAX = 12;
/** precisão exigida para o primeiro ponto (largada): evita a ponta falsa no começo do desenho */
const PRECISAO_LARGADA = 15;
/** sem ponto bom na largada depois disso: aceita até PRECISAO_MAX */
const ESPERA_LARGADA_MS = 15000;

/** velocidade (m/s) abaixo disso é ruído do Doppler de quem está parado: não soma */
const VELOCIDADE_MIN_DOPPLER = 0.6;
/** buraco maior que isso entre dois pontos: o Doppler não cobre o trecho, vale a posição */
const DOPPLER_MAX_INTERVALO_S = 5;
/** limites da distância pelo Doppler em relação à linha reta entre os pontos */
const DOPPLER_MIN_FATOR = 0.4;
const DOPPLER_MAX_FATOR = 1.2;

/** v = velocidade medida pelo GPS (Doppler), em m/s; null quando o aparelho não informa */
type Ponto = { lat: number; lon: number; t: number; acc: number; v: number | null };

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
let ultimo: Ponto | null = null;
let rejeitados = 0;
/** último ponto bom recebido (para integrar a velocidade, mesmo os que ficaram abaixo do ruído) */
let anterior: Ponto | null = null;
/** metros pela velocidade desde o último ponto aceito; dopplerOk = o trecho todo teve velocidade medida */
let dopplerM = 0;
let dopplerOk = true;
/** aparelho que não mede a velocidade direito: depois de 200 m pela posição com o Doppler abaixo de 30% disso, desliga */
let metrosPosicao = 0;
let metrosDoppler = 0;
let semDoppler = false;

/** recomeça a integração da velocidade a partir deste ponto */
function reiniciarDoppler(p: Ponto | null) {
  anterior = p;
  dopplerM = 0;
  dopplerOk = true;
}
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

function distancia(a: Ponto, b: Ponto) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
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
    if (acc > PRECISAO_MAX) continue;
    // largada: espera um ponto preciso (os primeiros do GPS costumam vir deslocados)
    if (!trajeto.length && acc > PRECISAO_LARGADA && Date.now() - ligadoEm < ESPERA_LARGADA_MS) continue;
    const vel = l.coords.speed;
    const p: Ponto = { lat: l.coords.latitude, lon: l.coords.longitude, t: l.timestamp, acc, v: vel != null && vel >= 0 ? vel : null };
    if (!ultimo) {
      ultimo = p;
      reiniciarDoppler(p);
      // começo do trajeto (ou recomeço depois da pausa): o trecho anterior não liga neste
      trajeto.push({ lat: p.lat, lon: p.lon, t: p.t, m: estado.metros, quebra: true });
      estado.pontos = trajeto.length;
      continue;
    }
    if (p.t <= ultimo.t) continue;
    const d = distancia(ultimo, p);
    if (d / ((p.t - ultimo.t) / 1000) > VELOCIDADE_MAX) {
      // vários saltos seguidos: o ponto antigo é que estava errado, recomeça dele
      if (++rejeitados >= 5) {
        // 5 saltos seguidos acima de 43 km/h: deslocamento de veículo, não corrida. Não soma, mas fica registrado
        // para o aviso no fim (senão parece que o GPS travou)
        estado.metrosVeiculo += d;
        ultimo = p;
        reiniciarDoppler(p);
        trajeto.push({ lat: p.lat, lon: p.lon, t: p.t, m: estado.metros, quebra: true });
        rejeitados = 0;
      }
      continue;
    }
    rejeitados = 0;
    // integra a velocidade medida entre os pontos recebidos (média do trecho × tempo)
    if (anterior && p.t > anterior.t) {
      const dt = (p.t - anterior.t) / 1000;
      if (p.v != null && anterior.v != null && dt <= DOPPLER_MAX_INTERVALO_S) {
        const vm = (p.v + anterior.v) / 2;
        if (vm >= VELOCIDADE_MIN_DOPPLER) dopplerM += vm * dt;
      } else dopplerOk = false;
    }
    anterior = p;
    // abaixo do ruído do GPS: não soma ainda (senão ficar parado acumula distância); a velocidade continua contando
    if (d < Math.max(3, (ultimo.acc + acc) / 4)) continue;
    metrosPosicao += d;
    metrosDoppler += dopplerOk ? dopplerM : d;
    if (!semDoppler && metrosPosicao > 200 && metrosDoppler < metrosPosicao * 0.3) semDoppler = true;
    const trecho = dopplerOk && !semDoppler ? Math.min(Math.max(dopplerM, d * DOPPLER_MIN_FATOR), d * DOPPLER_MAX_FATOR + 2) : d;
    reiniciarDoppler(p);
    estado.metros += trecho;
    amostras.push({ t: p.t, m: estado.metros });
    while (amostras.length && amostras[0].t < p.t - 60000) amostras.shift();
    ultimo = p;
    trajeto.push({ lat: p.lat, lon: p.lon, t: p.t, m: estado.metros });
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

/** Já tem a permissão de segundo plano? (para não repetir o aviso antes de pedir) */
export async function gpsSegundoPlanoLiberado() {
  if (Platform.OS === 'web') return true;
  const r = await Location.getBackgroundPermissionsAsync().catch(() => null);
  return r?.status === 'granted';
}

/** Liga o GPS (segundoPlano: pedir a permissão "o tempo todo"). Retorna null se o corredor negou a localização. */
export async function iniciarGps(segundoPlano: boolean): Promise<EstadoGps['modo']> {
  await pararGps();
  zerarGps();
  const fg = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (fg?.status !== 'granted') return null;

  estado.ativo = true;
  ligadoEm = Date.now();
  recentes = [];

  if (segundoPlano && Platform.OS !== 'web') {
    const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
    if (bg?.status === 'granted') {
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
        // cai para a medição com o app aberto
      }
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
  ultimo = null;
  rejeitados = 0;
  amostras = [];
  reiniciarDoppler(null);
  metrosPosicao = 0;
  metrosDoppler = 0;
  semDoppler = false;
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
    ultimo = null;
    amostras = [];
    reiniciarDoppler(null);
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
