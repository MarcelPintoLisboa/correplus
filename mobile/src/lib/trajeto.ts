/**
 * Percurso do treino medido pelo GPS: pontos, compactação para guardar no
 * treino registrado (coluna corre_workouts.trajeto), parciais por km e a
 * divisão dos trechos por ritmo para o desenho.
 */

export interface PontoTrajeto {
  lat: number;
  lon: number;
  /** horário do ponto (ms) */
  t: number;
  /** metros acumulados do treino até este ponto */
  m: number;
  /** começa um trecho novo (largada ou volta da pausa): não liga ao ponto anterior */
  quebra?: boolean;
}

/** Formato guardado no banco: { v: 1, t0, p: [[lat×1e5, lon×1e5, segundos desde t0, metros, quebra 0/1], …] } */
export interface TrajetoSalvo {
  v: 1;
  t0: number;
  p: [number, number, number, number, number][];
}

/** no máximo isso de pontos no treino salvo (~20 KB) */
const MAX_SALVO = 800;

/** Reduz a quantidade de pontos mantendo o desenho (sempre mantém as quebras e o último) */
export function decimar(pontos: readonly PontoTrajeto[], max: number): PontoTrajeto[] {
  if (pontos.length <= max) return pontos.slice();
  const passo = pontos.length / max;
  const out: PontoTrajeto[] = [];
  let prox = 0;
  pontos.forEach((p, i) => {
    if (i >= prox || p.quebra || i === pontos.length - 1) {
      out.push(p);
      if (i >= prox) prox += passo;
    }
  });
  return out;
}

export function compactar(pontos: readonly PontoTrajeto[]): TrajetoSalvo | null {
  if (pontos.length < 2) return null;
  const t0 = pontos[0].t;
  return {
    v: 1,
    t0,
    p: decimar(pontos, MAX_SALVO).map((p) => [
      Math.round(p.lat * 1e5),
      Math.round(p.lon * 1e5),
      Math.round((p.t - t0) / 1000),
      Math.round(p.m),
      p.quebra ? 1 : 0,
    ]),
  };
}

export function expandir(s?: TrajetoSalvo | null): PontoTrajeto[] {
  if (!s || s.v !== 1 || !Array.isArray(s.p)) return [];
  return s.p.map(([la, lo, ts, m, q]) => ({ lat: la / 1e5, lon: lo / 1e5, t: s.t0 + ts * 1000, m, quebra: q === 1 }));
}

/** Tempo (s) de cada km completo e do trecho final: [{ km: 1, seg: 342, metros: 1000 }, …] */
export function parciaisKm(pontos: readonly PontoTrajeto[]) {
  const out: { km: number; seg: number; metros: number }[] = [];
  if (pontos.length < 2) return out;
  let inicioT = pontos[0].t;
  let alvo = 1000;
  let pausado = 0; // tempo parado entre trechos (pausa) não conta no km
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    if (b.quebra) {
      pausado += b.t - a.t;
      continue;
    }
    while (b.m >= alvo && b.m > a.m) {
      // interpola o instante em que cruzou o km
      const f = (alvo - a.m) / (b.m - a.m);
      const tCruz = a.t + f * (b.t - a.t);
      out.push({ km: out.length + 1, seg: (tCruz - inicioT - pausado) / 1000, metros: 1000 });
      inicioT = tCruz;
      pausado = 0;
      alvo += 1000;
    }
  }
  const ult = pontos[pontos.length - 1];
  const resto = ult.m - (alvo - 1000);
  if (resto >= 50) out.push({ km: out.length + 1, seg: (ult.t - inicioT - pausado) / 1000, metros: Math.round(resto) });
  return out;
}

/** Cores do ritmo: do mais rápido (verde) ao mais lento (vermelho) */
export const CORES_RITMO = ['#00E676', '#AEEA00', '#FFC400', '#FF9100', '#FF3D71'];

/**
 * Projeta o percurso numa caixa (largura × altura) e separa os trechos por faixa de ritmo.
 * Retorna um caminho SVG por cor, os pontos de largada/chegada e as marcas de cada km.
 */
export function desenharTrajeto(pontos: readonly PontoTrajeto[], largura: number, altura: number, margem = 14) {
  const pts = suavizar(pontos.filter((p) => isFinite(p.lat) && isFinite(p.lon)));
  if (pts.length < 2) return null;
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p.lon * k);
  const ys = pts.map((p) => -p.lat);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  // percurso curto: não amplia além de ~150 m na caixa (senão o ruído do GPS vira rabisco)
  const minimo = 150 / 111320;
  const escala = Math.min((largura - 2 * margem) / Math.max(maxX - minX, minimo), (altura - 2 * margem) / Math.max(maxY - minY, minimo));
  // centraliza na caixa
  const offX = (largura - (maxX - minX) * escala) / 2;
  const offY = (altura - (maxY - minY) * escala) / 2;
  const X = (i: number) => offX + (xs[i] - minX) * escala;
  const Y = (i: number) => offY + (ys[i] - minY) * escala;

  // ritmo de cada trecho, suavizado numa janela de ~60 m
  const ritmo: (number | null)[] = pts.map(() => null);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].quebra) continue;
    let j = i - 1;
    while (j > 0 && !pts[j].quebra && pts[i].m - pts[j].m < 60) j--;
    const dm = pts[i].m - pts[j].m;
    const dt = (pts[i].t - pts[j].t) / 1000;
    ritmo[i] = dm > 5 && dt > 0 ? dt / (dm / 1000) : null;
  }
  const validos = ritmo.filter((r): r is number => r != null).sort((a, b) => a - b);
  const q = (f: number) => validos[Math.min(validos.length - 1, Math.floor(f * validos.length))];
  const rapido = validos.length ? q(0.1) : 0;
  const lento = validos.length ? q(0.9) : 1;

  const caminhos = CORES_RITMO.map(() => '');
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].quebra) continue;
    const r = ritmo[i];
    const f = r == null || lento <= rapido ? 0.5 : Math.min(1, Math.max(0, (r - rapido) / (lento - rapido)));
    const c = Math.min(CORES_RITMO.length - 1, Math.floor(f * CORES_RITMO.length));
    caminhos[c] += `M${X(i - 1).toFixed(1)} ${Y(i - 1).toFixed(1)}L${X(i).toFixed(1)} ${Y(i).toFixed(1)}`;
  }

  // marcas de km: o primeiro ponto que passa de cada km
  const kms: { km: number; x: number; y: number }[] = [];
  let prox = 1000;
  pts.forEach((p, i) => {
    if (p.m >= prox) {
      kms.push({ km: prox / 1000, x: X(i), y: Y(i) });
      prox = (Math.floor(p.m / 1000) + 1) * 1000;
    }
  });

  return {
    caminhos: caminhos.map((d, i) => ({ d, cor: CORES_RITMO[i] })).filter((c) => c.d),
    largada: { x: X(0), y: Y(0) },
    chegada: { x: X(pts.length - 1), y: Y(pts.length - 1) },
    kms,
    rapido,
    lento,
  };
}

/**
 * Suaviza o desenho (média de 5 pontos vizinhos do mesmo trecho), tirando o zigue-zague
 * do GPS. Só muda a posição no desenho: metros e horários ficam iguais.
 */
function suavizar(pts: PontoTrajeto[]): PontoTrajeto[] {
  if (pts.length < 5) return pts;
  // trecho de cada ponto (as quebras da pausa separam os trechos)
  const trecho: number[] = [];
  let n = 0;
  pts.forEach((p, i) => trecho.push(i && p.quebra ? ++n : n));
  return pts.map((p, i) => {
    let lat = 0;
    let lon = 0;
    let c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(pts.length - 1, i + 2); j++) {
      if (trecho[j] !== trecho[i]) continue;
      lat += pts[j].lat;
      lon += pts[j].lon;
      c++;
    }
    // largada e ponto atual ficam no lugar exato
    return i === 0 || i === pts.length - 1 ? p : { ...p, lat: lat / c, lon: lon / c };
  });
}
