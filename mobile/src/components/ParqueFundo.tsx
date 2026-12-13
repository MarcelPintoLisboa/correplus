import { memo, useMemo } from 'react';
import { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { getThemeMode } from '@/theme';

/**
 * Mapa fictício de parque, desenhado atrás do percurso: grama, um lago, caminhos de terra,
 * bosques de árvores e canteiros de flores. É só ambientação (não é o lugar real):
 * gerado a partir de uma semente, então a mesma corrida tem sempre o mesmo parque.
 */
export const ParqueFundo = memo(function ParqueFundo({ largura, altura, semente = 1 }: { largura: number; altura: number; semente?: number }) {
  const escuro = getThemeMode() !== 'light';
  const c = escuro ? ESCURO : CLARO;
  const p = useMemo(() => gerarParque(largura, altura, semente), [largura, altura, semente]);

  return (
    <G>
      <Defs>
        <LinearGradient id="parqueGrama" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={c.grama1} />
          <Stop offset="1" stopColor={c.grama2} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={largura} height={altura} fill="url(#parqueGrama)" />

      {/* manchas de grama mais clara/escura */}
      {p.manchas.map((m, i) => (
        <Ellipse key={`m${i}`} cx={m.x} cy={m.y} rx={m.rx} ry={m.ry} fill={i % 2 ? c.manchaClara : c.manchaEscura} />
      ))}

      {/* lago */}
      <Path d={p.lago.margem} fill={c.margem} />
      <Path d={p.lago.agua} fill={c.agua} />
      <Path d={p.lago.brilho} fill="none" stroke={c.brilho} strokeWidth={1.5} strokeLinecap="round" />

      {/* caminhos de terra */}
      {p.caminhos.map((d, i) => (
        <Path key={`cb${i}`} d={d} stroke={c.caminhoBorda} strokeWidth={i === 0 ? 11 : 8} fill="none" strokeLinecap="round" />
      ))}
      {p.caminhos.map((d, i) => (
        <Path key={`c${i}`} d={d} stroke={c.caminho} strokeWidth={i === 0 ? 8 : 5.5} fill="none" strokeLinecap="round" />
      ))}

      {/* canteiros de flores */}
      {p.flores.map((f, i) => (
        <Circle key={`f${i}`} cx={f.x} cy={f.y} r={f.r} fill={c.flores[i % c.flores.length]} />
      ))}

      {/* árvores: sombra, copa e luz */}
      {p.arvores.map((a, i) => (
        <G key={`a${i}`}>
          <Circle cx={a.x + a.r * 0.3} cy={a.y + a.r * 0.35} r={a.r} fill={c.sombra} />
          <Circle cx={a.x} cy={a.y} r={a.r} fill={a.tom ? c.copa2 : c.copa1} />
          <Circle cx={a.x - a.r * 0.3} cy={a.y - a.r * 0.3} r={a.r * 0.45} fill={c.luz} />
        </G>
      ))}

      {/* véu leve para o percurso se destacar do fundo */}
      <Rect x={0} y={0} width={largura} height={altura} fill={c.veu} />
    </G>
  );
});

const ESCURO = {
  grama1: '#1E3A27',
  grama2: '#17301F',
  manchaClara: 'rgba(120,170,90,0.10)',
  manchaEscura: 'rgba(0,0,0,0.12)',
  margem: '#2C4A3A',
  agua: '#1D4B5E',
  brilho: 'rgba(170,220,240,0.35)',
  caminhoBorda: 'rgba(0,0,0,0.25)',
  caminho: '#5A4E3A',
  flores: ['#B4677C', '#C9A84C', '#8C7BC0'],
  sombra: 'rgba(0,0,0,0.28)',
  copa1: '#2D5A35',
  copa2: '#356B3C',
  luz: 'rgba(160,210,120,0.16)',
  veu: 'rgba(12,21,17,0.28)',
};

const CLARO = {
  grama1: '#CDE8B8',
  grama2: '#BFE0A8',
  manchaClara: 'rgba(255,255,255,0.22)',
  manchaEscura: 'rgba(60,110,40,0.10)',
  margem: '#B5D9A0',
  agua: '#9FD3EA',
  brilho: 'rgba(255,255,255,0.7)',
  caminhoBorda: 'rgba(150,120,80,0.35)',
  caminho: '#EADBB8',
  flores: ['#E98BA5', '#F2C84B', '#B49BE6'],
  sombra: 'rgba(40,80,30,0.18)',
  copa1: '#7DBE6A',
  copa2: '#6AAE5A',
  luz: 'rgba(255,255,255,0.28)',
  veu: 'rgba(255,255,255,0.18)',
};

/** gerador pseudoaleatório simples (mulberry32): mesma semente, mesmo parque */
function aleatorio(semente: number) {
  let a = semente >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** contorno fechado e suave (bolha) em volta de um centro */
function bolha(cx: number, cy: number, rx: number, ry: number, rnd: () => number, n = 9) {
  const pts = Array.from({ length: n }, (_, i) => {
    const ang = (i / n) * Math.PI * 2;
    const k = 0.82 + rnd() * 0.3;
    return [cx + Math.cos(ang) * rx * k, cy + Math.sin(ang) * ry * k] as const;
  });
  // curva passando pelos pontos médios (suave e fechada)
  const mid = (a: readonly [number, number], b: readonly [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  const m0 = mid(pts[n - 1], pts[0]);
  let d = `M${m0[0].toFixed(1)},${m0[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    d += ` Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`;
  }
  return { d: d + ' Z', pts };
}

function gerarParque(w: number, h: number, semente: number) {
  const rnd = aleatorio(semente);
  const entre = (a: number, b: number) => a + rnd() * (b - a);

  // lago num dos cantos
  const canto = Math.floor(rnd() * 4);
  const lrx = w * entre(0.14, 0.2);
  const lry = h * entre(0.18, 0.26);
  const lcx = canto % 2 ? w - lrx * 0.9 : lrx * 0.9;
  const lcy = canto < 2 ? lry * 0.9 : h - lry * 0.9;
  const agua = bolha(lcx, lcy, lrx, lry, rnd);
  const margem = bolha(lcx, lcy, lrx + 6, lry + 6, aleatorio(semente + 7));
  const lago = {
    agua: agua.d,
    margem: margem.d,
    brilho: `M${(lcx - lrx * 0.35).toFixed(1)},${(lcy - lry * 0.2).toFixed(1)} q${(lrx * 0.25).toFixed(1)},${(-lry * 0.15).toFixed(1)} ${(lrx * 0.5).toFixed(1)},0`,
  };
  const noLago = (x: number, y: number, folga: number) => ((x - lcx) / (lrx + folga)) ** 2 + ((y - lcy) / (lry + folga)) ** 2 < 1;

  // caminhos: um principal atravessando e dois secundários
  const caminhos: string[] = [];
  const y1 = h * entre(0.3, 0.7);
  caminhos.push(`M-10,${y1.toFixed(1)} C${(w * 0.3).toFixed(1)},${(y1 + entre(-h, h) * 0.4).toFixed(1)} ${(w * 0.7).toFixed(1)},${(y1 + entre(-h, h) * 0.4).toFixed(1)} ${w + 10},${(h * entre(0.25, 0.75)).toFixed(1)}`);
  const x1 = w * entre(0.3, 0.7);
  caminhos.push(`M${x1.toFixed(1)},-10 C${(x1 + entre(-w, w) * 0.25).toFixed(1)},${(h * 0.35).toFixed(1)} ${(x1 + entre(-w, w) * 0.25).toFixed(1)},${(h * 0.65).toFixed(1)} ${(w * entre(0.2, 0.8)).toFixed(1)},${h + 10}`);
  // anel em volta do lago
  caminhos.push(bolha(lcx, lcy, lrx + 16, lry + 16, aleatorio(semente + 13), 10).d);

  const manchas = Array.from({ length: 7 }, () => ({ x: entre(0, w), y: entre(0, h), rx: entre(30, 90), ry: entre(20, 60) }));

  // bosques: grupos de árvores fora do lago
  const arvores: { x: number; y: number; r: number; tom: boolean }[] = [];
  const grupos = Math.max(4, Math.round((w * h) / 9000));
  for (let g = 0; g < grupos; g++) {
    const gx = entre(0, w);
    const gy = entre(0, h);
    const n = 2 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const x = gx + entre(-22, 22);
      const y = gy + entre(-18, 18);
      if (noLago(x, y, 14)) continue;
      arvores.push({ x, y, r: entre(5, 10), tom: rnd() > 0.5 });
    }
  }
  arvores.sort((a, b) => a.y - b.y);

  // canteiros de flores
  const flores: { x: number; y: number; r: number }[] = [];
  for (let g = 0; g < 3; g++) {
    const gx = entre(20, w - 20);
    const gy = entre(20, h - 20);
    if (noLago(gx, gy, 10)) continue;
    for (let i = 0; i < 7; i++) flores.push({ x: gx + entre(-9, 9), y: gy + entre(-6, 6), r: entre(1.3, 2.4) });
  }

  return { lago, caminhos, manchas, arvores, flores };
}
