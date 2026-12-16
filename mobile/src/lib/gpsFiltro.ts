/**
 * Distância da corrida a partir das leituras do GPS (sem depender do expo: dá para testar fora do app).
 *
 * 1. VELOCIDADE DO GPS (Doppler) integrada no tempo, conferida com a posição (entre 40% e 120% da linha reta
 *    + 2 m). A posição sozinha erra para mais (o ruído faz zigue-zague) e para menos (corta as curvas).
 *    Deslocamentos menores que o ruído do GPS não somam (parado não acumula). Aparelho que não informa a
 *    velocidade volta para a posição.
 * 2. CALIBRAÇÃO AUTOMÁTICA (como o relógio faz com o sensor de passada): em alguns aparelhos a velocidade do
 *    GPS vem sempre um pouco abaixo ou acima da real (no uso real, 12% abaixo: 2,57 km num percurso de ~2,9 km).
 *    Nos trechos RETOS a linha reta entre as posições é a distância de verdade; o app compara a linha reta com
 *    a velocidade integrada em cada trecho reto (~50 m) e usa a MEDIANA dessas razões como fator de correção
 *    (só depois de 6 trechos, entre 0,8 e 1,3). O que já tinha sido medido é corrigido aos poucos nos trechos
 *    seguintes (no máximo 25% de cada trecho), sem salto no km nem nos blocos por distância do treino.
 * 3. GPS PERDIDO (túnel, prédios, árvores): sem leitura boa por mais de 8 s, vale o MAIOR entre a linha reta
 *    e o ritmo do último minuto × o tempo sem sinal (até 5 min). A linha reta sozinha perde as curvas e o
 *    ida-e-volta feitos sem sinal. Só quando o sinal piorou de verdade nesse tempo (chegaram leituras ruins,
 *    ver marcarLeituraRuim) ou quando a linha reta mostra movimento (aí no máximo 1,5× a linha reta): o GPS
 *    só manda leitura a cada 3 m, então quem para no semáforo sem pausar também fica sem leituras.
 * 4. SALTOS acima de 12 m/s são erro do GPS; 5 seguidos são veículo: não somam, ficam em metrosVeiculo.
 *
 * Simulação: ver o README ("Precisão da distância").
 */

export interface Leitura {
  lat: number;
  lon: number;
  /** horário em ms */
  t: number;
  /** precisão informada, em metros */
  acc: number;
  /** velocidade medida pelo GPS (m/s); null quando o aparelho não informa */
  v: number | null;
}

/** salto acima disso (m/s) entre duas leituras é erro do GPS ou veículo */
export const VELOCIDADE_MAX = 12;
/** velocidade (m/s) abaixo disso é ruído do Doppler de quem está parado: não soma */
const VELOCIDADE_MIN_DOPPLER = 0.6;
/** buraco maior que isso entre duas leituras: o Doppler não cobre o trecho, vale a posição */
const DOPPLER_MAX_INTERVALO_S = 5;
/** limites da distância pelo Doppler em relação à linha reta entre os pontos */
const DOPPLER_MIN_FATOR = 0.4;
const DOPPLER_MAX_FATOR = 1.2;
/** sem leitura boa por mais que isso (s): o GPS se perdeu e o trecho pode ser estimado pelo ritmo */
const BURACO_S = 8;
/** buraco maior que isso (s): sem estimativa pelo ritmo, só a linha reta */
const BURACO_MAX_S = 300;
/** janela (ms) do ritmo recente usado para cobrir o buraco */
const JANELA_RITMO_MS = 60000;

/** calibração: tamanho do trecho (m pelo Doppler), tempo máximo, retidão mínima, trechos mínimos e limites */
const CAL_METROS = 50;
const CAL_MAX_S = 45;
const CAL_RETIDAO = 0.97;
const CAL_MIN_TRECHOS = 6;
const CAL_FATOR_MIN = 0.8;
const CAL_FATOR_MAX = 1.3;
/** precisão (m) exigida nas duas pontas do trecho de calibração */
const CAL_PRECISAO_MAX = 12;

type Ponto = Leitura & { v: number | null };
/** leitura guardada para a calibração: posição e Doppler acumulado até ela (sem o fator) */
type Marco = { lat: number; lon: number; t: number; dop: number; acc: number };

export class FiltroDistancia {
  /** distância medida (já com o fator de calibração) */
  metros = 0;
  metrosVeiculo = 0;
  /** metros acrescentados pelo ritmo enquanto o GPS esteve perdido */
  metrosEstimados = 0;
  /** fator de correção da velocidade do GPS (1 = sem correção) */
  fator = 1;

  private ultimo: Ponto | null = null;
  private anterior: Ponto | null = null;
  private dopplerM = 0;
  private dopplerOk = true;
  private saltos = 0;
  /** aparelho que não mede a velocidade direito: depois de 200 m pela posição com o Doppler abaixo de 30% disso */
  private metrosPosicao = 0;
  private metrosDoppler = 0;
  private semDoppler = false;
  /** (horário, metros, segundos) dos trechos somados, para o ritmo recente */
  private ritmo: { t: number; m: number; dt: number }[] = [];
  /** metros somados com o fator 1 (para corrigir quando a calibração sai) */
  private metrosSemFator = 0;
  /** correção da primeira calibração que ainda falta espalhar pelos próximos trechos */
  private pendente = 0;
  /** horário da última leitura descartada por precisão ruim (o sinal piorou) */
  private ruimEm = 0;
  /** calibração: marcos do trecho em andamento, Doppler acumulado e razões dos trechos retos */
  private marcos: Marco[] = [];
  private dopAcum = 0;
  private razoes: number[] = [];

  /** Chegou uma leitura com precisão ruim (descartada): o GPS está perdendo o sinal */
  marcarLeituraRuim(t: number) {
    this.ruimEm = Math.max(this.ruimEm, t);
  }

  /** Pausa ou recomeço: a próxima leitura começa um trecho novo, sem ligar ao anterior */
  recomecar() {
    this.ultimo = null;
    this.anterior = null;
    this.dopplerM = 0;
    this.dopplerOk = true;
    this.saltos = 0;
    this.ritmo = [];
    this.marcos = [];
  }

  /**
   * Recebe uma leitura já aceita (precisão até o limite, não simulada, fora da pausa).
   * Devolve 'quebra' (começa um trecho novo no desenho), 'ponto' (somou: entra no desenho) ou null (não somou).
   */
  receber(p: Ponto): 'quebra' | 'ponto' | null {
    if (!this.ultimo) {
      this.ultimo = p;
      this.reiniciarDoppler(p);
      this.marcos = [{ lat: p.lat, lon: p.lon, t: p.t, dop: this.dopAcum, acc: p.acc }];
      return 'quebra';
    }
    if (p.t <= this.ultimo.t) return null;
    const d = distancia(this.ultimo, p);
    const dtUlt = (p.t - this.ultimo.t) / 1000;
    if (d / dtUlt > VELOCIDADE_MAX) {
      // vários saltos seguidos: o ponto antigo é que estava errado, ou é um veículo
      if (++this.saltos >= 5) {
        this.metrosVeiculo += d;
        this.ultimo = p;
        this.reiniciarDoppler(p);
        this.marcos = [];
        this.saltos = 0;
        return 'quebra';
      }
      return null;
    }
    this.saltos = 0;

    // GPS perdido: o maior entre a linha reta e o ritmo recente × o tempo sem sinal
    const dtAnt = this.anterior ? (p.t - this.anterior.t) / 1000 : 0;
    if (dtAnt > BURACO_S) {
      const vRitmo = this.ritmoRecente(p.t);
      const andando = vRitmo >= VELOCIDADE_MIN_DOPPLER && (p.v == null || p.v >= VELOCIDADE_MIN_DOPPLER);
      // sinal piorou no buraco (leituras ruins chegaram) ou a linha reta mostra movimento; senão, estava parado
      const perdeuSinal = this.ruimEm > this.anterior!.t;
      const moveu = d / dtAnt >= Math.max(VELOCIDADE_MIN_DOPPLER, vRitmo * 0.5);
      const estimado = perdeuSinal ? vRitmo * dtAnt : Math.min(vRitmo * dtAnt, d * 1.5);
      const pelaVelocidade = andando && dtAnt <= BURACO_MAX_S && (perdeuSinal || moveu) ? estimado : 0;
      if (!pelaVelocidade && d < Math.max(3, (this.ultimo.acc + p.acc) / 4)) {
        // parado com leituras espaçadas: o pulinho é ruído do GPS, não soma (igual ao caminho normal)
        this.reiniciarDoppler(p);
        return null;
      }
      const trecho = Math.max(d, pelaVelocidade);
      if (trecho > d) this.metrosEstimados += trecho - d;
      this.ultimo = p;
      this.reiniciarDoppler(p);
      this.marcos = [];
      this.somar(trecho, p.t, dtAnt, false);
      return 'ponto';
    }

    // integra a velocidade medida entre as leituras recebidas (média do trecho × tempo)
    if (this.anterior && p.t > this.anterior.t) {
      if (p.v != null && this.anterior.v != null && dtAnt <= DOPPLER_MAX_INTERVALO_S) {
        const vm = (p.v + this.anterior.v) / 2;
        if (vm >= VELOCIDADE_MIN_DOPPLER) {
          this.dopplerM += vm * dtAnt;
          this.dopAcum += vm * dtAnt;
        }
      } else {
        this.dopplerOk = false;
        this.marcos = [];
      }
    }
    this.anterior = p;
    this.calibrar(p);

    // abaixo do ruído do GPS: não soma ainda (senão ficar parado acumula distância); a velocidade continua contando
    if (d < Math.max(3, (this.ultimo.acc + p.acc) / 4)) return null;
    this.metrosPosicao += d;
    this.metrosDoppler += this.dopplerOk ? this.dopplerM : d;
    if (!this.semDoppler && this.metrosPosicao > 200 && this.metrosDoppler < this.metrosPosicao * 0.3) this.semDoppler = true;
    const pelaVel = this.dopplerOk && !this.semDoppler;
    // o fator corrige a velocidade do GPS; os limites pela linha reta valem depois da correção
    const trecho = pelaVel ? Math.min(Math.max(this.dopplerM * this.fator, d * DOPPLER_MIN_FATOR), d * DOPPLER_MAX_FATOR + 2) : d;
    this.ultimo = p;
    this.reiniciarDoppler(p);
    this.somar(trecho, p.t, dtUlt, pelaVel);
    return 'ponto';
  }

  private reiniciarDoppler(p: Ponto | null) {
    this.anterior = p;
    this.dopplerM = 0;
    this.dopplerOk = true;
  }

  private somar(m: number, t: number, dt: number, pelaVel: boolean) {
    if (m <= 0) return;
    this.metros += m;
    if (pelaVel && this.fator === 1) this.metrosSemFator += m;
    if (this.pendente) {
      // espalha a correção da primeira calibração: no máximo 25% de cada trecho
      const extra = Math.sign(this.pendente) * Math.min(Math.abs(this.pendente), m * 0.25);
      this.metros += extra;
      this.pendente -= extra;
    }
    this.ritmo.push({ t, m, dt });
    while (this.ritmo.length && this.ritmo[0].t < t - JANELA_RITMO_MS) this.ritmo.shift();
  }

  /** ritmo (m/s) do último minuto com distância somada; 0 sem dados suficientes */
  private ritmoRecente(agora: number) {
    let m = 0;
    let s = 0;
    for (const r of this.ritmo) {
      if (r.t < agora - JANELA_RITMO_MS - BURACO_MAX_S * 1000) continue;
      m += r.m;
      s += r.dt;
    }
    return s >= 10 ? m / s : 0;
  }

  /** Fecha trechos de ~50 m (pelo Doppler) e, nos retos, guarda a razão linha reta ÷ Doppler */
  private calibrar(p: Ponto) {
    if (this.semDoppler || p.v == null) {
      this.marcos = [];
      return;
    }
    this.marcos.push({ lat: p.lat, lon: p.lon, t: p.t, dop: this.dopAcum, acc: p.acc });
    const a = this.marcos[0];
    const dop = this.dopAcum - a.dop;
    if ((p.t - a.t) / 1000 > CAL_MAX_S) {
      // devagar demais para fechar um trecho (parado ou andando muito devagar): recomeça daqui
      this.marcos = [this.marcos[this.marcos.length - 1]];
      return;
    }
    if (dop < CAL_METROS) return;
    // retidão: a linha reta do começo ao fim quase igual ao caminho passando pelo meio
    const meio = this.marcos.reduce((m, x) => (Math.abs(x.dop - a.dop - dop / 2) < Math.abs(m.dop - a.dop - dop / 2) ? x : m), a);
    const corda = distancia(a, p);
    const caminho = distancia(a, meio) + distancia(meio, p);
    this.marcos = [this.marcos[this.marcos.length - 1]];
    // só com GPS bom nas pontas: com precisão ruim o ruído engana a linha reta
    if (a.acc > CAL_PRECISAO_MAX || p.acc > CAL_PRECISAO_MAX) return;
    if (caminho <= 0 || corda / caminho < CAL_RETIDAO) return;
    this.razoes.push(corda / dop);
    if (this.razoes.length < CAL_MIN_TRECHOS) return;
    const ord = [...this.razoes].sort((x, y) => x - y);
    const med = ord[Math.floor(ord.length / 2)];
    const novo = Math.min(CAL_FATOR_MAX, Math.max(CAL_FATOR_MIN, med));
    if (this.fator === 1 && novo !== 1) {
      // primeira calibração: corrige também o que já foi medido pela velocidade, aos poucos (ver somar)
      this.pendente = this.metrosSemFator * (novo - 1);
      this.metrosSemFator = 0;
    }
    this.fator = novo;
  }
}

export function distancia(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
