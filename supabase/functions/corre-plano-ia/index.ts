// Supabase Edge Function: plano de treino pessoal montado pela IA (Claude, da Anthropic),
// a partir da anamnese do corredor.
//
// Chamada pelo app (anamnese → Revisão → "Montado pela IA") com o token do corredor:
//   supabase.functions.invoke('corre-plano-ia', { body: { event_id } })
//     → { ok: true, status: 'gerando' }   a IA começou; o app acompanha corre_anamneses.plano_ia_status
//     → { ok: false, code: 'ia_desligada' } a chave da IA ainda não foi configurada
//   supabase.functions.invoke('corre-plano-ia', { body: { verificar: true } })
//     → { ativa: boolean }                 o app usa para mostrar a opção da IA ou "em breve"
//
// A IA leva alguns minutos, mais do que o limite de uma chamada. Por isso a função responde
// na hora e monta o plano em segundo plano (EdgeRuntime.waitUntil). O plano é gravado com
// corre_salvar_plano_pessoal, como corredor: valem as mesmas regras do plano automático
// (corrida liberada e triagem de saúde "eligible").
//
// Segredos (Supabase → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY   chave da API (console.anthropic.com → API Keys). Sem ela, a IA fica desligada.
//   CORRE_IA_MODELO     opcional, padrão claude-opus-5-5
//   CORRE_IA_ESFORCO    opcional: low | medium | high (padrão medium)
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const TZ = 'America/Sao_Paulo';
const DIA_JS: Record<string, number> = { Segunda: 1, Terça: 2, Quarta: 3, Quinta: 4, Sexta: 5, Sábado: 6, Domingo: 0 };
const TIPOS = ['easy', 'long', 'tempo', 'interval', 'fartlek', 'recovery', 'strength', 'rest', 'race'] as const;
const ETAPAS = ['warmup', 'run', 'interval', 'recovery', 'walk', 'cooldown', 'strength'] as const;
const NIVEIS = ['beginner', 'intermediate', 'advanced'] as const;

type Answers = Record<string, string | string[] | undefined>;
const str = (v: Answers[string]) => (typeof v === 'string' ? v : '');
const list = (v: Answers[string]) => (Array.isArray(v) ? v : []);

/** dias de treino quando a anamnese não pergunta os dias: bem espaçados, com o longão no domingo */
const DIAS_PADRAO: Record<number, string[]> = {
  1: ['Domingo'],
  2: ['Quarta', 'Domingo'],
  3: ['Terça', 'Quinta', 'Domingo'],
  4: ['Segunda', 'Quarta', 'Sexta', 'Domingo'],
  5: ['Segunda', 'Terça', 'Quinta', 'Sexta', 'Domingo'],
  6: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Domingo'],
  7: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'],
};
/** dias informados (anamneses antigas) ou, sem eles, os dias padrão para a frequência */
const diasDoCorredor = (a: Answers) => {
  const d = list(a.days).filter((x) => x in DIA_JS);
  return d.length ? d : DIAS_PADRAO[Math.min(7, Math.max(1, Number(str(a.frequency)) || 3))];
};

// ---------------------------------------------------------------- calendário do plano
/** "AAAA-MM-DD" no fuso de São Paulo */
function ymd(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const diaUTC = (iso: string) => new Date(`${iso}T12:00:00Z`);
const somaDias = (iso: string, n: number) => new Date(diaUTC(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const br = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Mesmo esquema do plano automático: semana 1..N, dia 7 = dia da semana da prova
 * (a semana N termina no dia da prova). day_of_week de cada dia da semana do corredor.
 */
function calendario(eventDate: string) {
  const hoje = ymd(new Date());
  const prova = ymd(new Date(eventDate));
  const dias = Math.round((diaUTC(prova).getTime() - diaUTC(hoje).getTime()) / 86_400_000);
  const semanas = Math.min(24, Math.max(1, Math.floor(dias / 7)));
  const provaWd = diaUTC(prova).getUTCDay();
  const dowOf = (dia: string) => 7 - ((provaWd - DIA_JS[dia] + 7) % 7);
  const dataDe = (semana: number, dow: number) => somaDias(prova, -((semanas - semana) * 7 + (7 - dow)));
  return { hoje, prova, dias, semanas, dowOf, dataDe };
}

function distanciaKm(a: Answers) {
  const km = Number(str(a.distanceKm));
  if (km > 0) return km;
  if (a.distance === 'Outra') return Number(str(a.customDistance).replace(',', '.')) || 5;
  const n = parseFloat(str(a.distance));
  return n === 21 ? 21.1 : n === 42 ? 42.2 : n || 5;
}

// ---------------------------------------------------------------- formato da resposta da IA
const numOuNulo = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const intOuNulo = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const txtOuNulo = { anyOf: [{ type: 'string' }, { type: 'null' }] };

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['plano', 'sessoes'],
  properties: {
    plano: {
      type: 'object',
      additionalProperties: false,
      required: ['nome', 'descricao', 'nivel'],
      properties: {
        nome: { type: 'string', description: 'Nome curto do plano, ex.: "Meu plano · 10 km"' },
        descricao: { type: 'string', description: '2 a 4 frases: a estratégia do plano e o porquê, falando com o corredor' },
        nivel: { type: 'string', enum: NIVEIS },
      },
    },
    sessoes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['week', 'day_of_week', 'type', 'title', 'description', 'distance_km', 'duration_min', 'duration_max_min', 'target_pace', 'warmup', 'steps'],
        properties: {
          week: { type: 'integer' },
          day_of_week: { type: 'integer' },
          type: { type: 'string', enum: TIPOS },
          title: { type: 'string' },
          description: { type: 'string' },
          distance_km: numOuNulo,
          duration_min: intOuNulo,
          duration_max_min: intOuNulo,
          target_pace: txtOuNulo,
          warmup: txtOuNulo,
          steps: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind', 'title', 'distance_km', 'duration_min', 'pace', 'repeat', 'note'],
              properties: {
                kind: { type: 'string', enum: ETAPAS },
                title: { type: 'string' },
                distance_km: numOuNulo,
                duration_min: numOuNulo,
                pace: txtOuNulo,
                repeat: intOuNulo,
                note: txtOuNulo,
              },
            },
          },
        },
      },
    },
  },
} as const;

const SYSTEM = `Você é treinador(a) de corrida de rua do app Corre+ e monta planos de treino pessoais para corredores amadores brasileiros, a partir da anamnese que o próprio corredor respondeu.

Princípios (segurança em primeiro lugar):
- Parta do volume que a pessoa já faz hoje (histórico informado). Aumente o volume semanal no máximo ~10% por semana (≈7% se a preferência for "Conservadora", até ≈13% se for "Desafiadora").
- A cada 3–4 semanas, uma semana de recuperação (~20% a menos). Antes da prova, polimento: penúltima semana ~70% do volume, semana da prova bem leve.
- Treine só nos dias disponíveis informados, com no máximo a quantidade de dias por semana pedida, e nenhuma sessão pode passar dos minutos disponíveis naquele dia (quando informados).
- O treino longo vai no dia preferido para o longão (se houver).
- Quem ainda não corre 10 min sem parar, nunca correu, ou está começando: use corrida + caminhada (etapas "run"/"walk" com repeat), progredindo até correr contínuo. Sem tiros para essas pessoas.
- Treinos de qualidade (tiros, ritmo, fartlek): no máximo 1 por semana para iniciantes que já correm contínuo e até 2 para avançados, nunca em dias seguidos nem na véspera do longão. A maior parte do volume é em ritmo leve, de conversa.
- Se a meta for um tempo, calcule os ritmos a partir dele (leve ≈ ritmo de prova + 60 a 90 s/km). Sem meta de tempo, use ritmos conservadores para o nível.
- Lesão resolvida, outra atividade física e observações do corredor: leve em conta (ex.: evitar dias seguidos de impacto, encaixar a musculação que a pessoa já faz).
- Semana da prova: no máximo 2 trotes curtos e soltos, nunca na véspera. A prova é a sessão da última semana no dia 7, com type "race".

Formato:
- Escreva tudo em português do Brasil, de forma curta, clara e motivadora, falando com o corredor ("você").
- week vai de 1 até o número de semanas informado; day_of_week vai de 1 a 7 e segue a tabela de dias informada (dia 7 = dia da semana da prova).
- Ritmos em min/km no formato "m:ss" ou faixa "m:ss-m:ss" (ex.: "6:10-6:40"), sem "/km".
- Se a pessoa prefere treinar por tempo, use duration_min nas sessões e etapas; por distância, use distance_km. Preencha duration_min e duration_max_min com a faixa estimada de duração da sessão inteira.
- steps descreve a sessão por etapas (aquecimento, blocos, tiros com repeat, recuperação, desaquecimento). warmup é um texto curto de aquecimento para sessões de qualidade (ou null).
- Não crie sessões de descanso (dias sem sessão já são descanso).`;

function prompt(a: Answers, c: ReturnType<typeof calendario>, extra: { corrida: string; distanciaInscricao: string | null }) {
  const escolhidos = diasDoCorredor(a);
  const tabelaDias = escolhidos
    .map((d) => {
      const m = str(a['minutes' + d]);
      return `- ${d}: day_of_week ${c.dowOf(d)} · ${m ? `até ${m} min` : 'sem limite de tempo'}`;
    })
    .join('\n');
  const semanas = Array.from({ length: c.semanas }, (_, i) => `- Semana ${i + 1}: ${br(c.dataDe(i + 1, 1))} a ${br(c.dataDe(i + 1, 7))}`).join('\n');
  const respostas = Object.entries(a)
    .filter(([k, v]) => v !== undefined && v !== '' && !k.startsWith('minutes'))
    .map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    .join('\n');
  return `Monte o plano de treino deste corredor.

Corrida: ${extra.corrida}
Data da prova: ${br(c.prova)} (hoje é ${br(c.hoje)}, faltam ${c.dias} dias)
Distância da prova: ${distanciaKm(a)} km${extra.distanciaInscricao ? ` (inscrição: ${extra.distanciaInscricao})` : ''}
Número de semanas do plano: ${c.semanas}

Dias disponíveis (use exatamente estes day_of_week):
${tabelaDias}
Dia 7 = dia da prova.

Calendário:
${semanas}

Anamnese (respostas do corredor; triagem de saúde liberada):
${respostas}

Legenda das chaves: goal objetivo · distance/customDistance distância · race/date prova marcada e data · outcome/targetTime meta e tempo (hh:mm:ss) · condition/restriction/warning/injury/pain triagem de saúde (e seus detalhes) · frequency dias por semana · days dias disponíveis · longDay dia do longão · surface onde corre · cross/crossType outra atividade · recent corre recentemente · sessions corridas por semana · weeklyKm km por semana · longest maior distância nos últimos 30 dias (km) · lastRun última corrida · level condicionamento · continuous quanto tempo corre sem caminhar · unit treino por tempo ou distância · progression como prefere evoluir · notes observações do corredor para o treinador.`;
}

// ---------------------------------------------------------------- conferência do que a IA devolveu
type Etapa = { kind: string; title: string; distance_km: number | null; duration_min: number | null; pace: string | null; repeat: number | null; note: string | null };
type Sessao = {
  week: number; day_of_week: number; type: string; title: string; description: string; distance_km: number | null;
  duration_min: number | null; duration_max_min: number | null; target_pace: string | null; warmup: string | null; steps: Etapa[];
};
type Resposta = { plano: { nome: string; descricao: string; nivel: string }; sessoes: Sessao[] };

const numero = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
const inteiro = (v: unknown, min: number, max: number) => { const n = numero(v, min, max); return n === null ? null : Math.round(n); };
const texto = (v: unknown, max = 600) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const ritmo = (v: unknown) => { const t = texto(v, 20)?.replace(/\s*\/\s*km/i, ''); return t && /^\d{1,2}:[0-5]\d(-\d{1,2}:[0-5]\d)?$/.test(t) ? t : null; };

function conferir(r: Resposta, a: Answers, c: ReturnType<typeof calendario>) {
  const permitidos = new Set(diasDoCorredor(a).map((d) => c.dowOf(d)));
  const esteira = a.surface === 'Esteira' || a.surface === 'Misto'
    ? 'Na esteira, use 1% de inclinação. As velocidades em km/h aparecem na aba Esteira.'
    : null;
  const vistos = new Set<string>();
  const sessoes = (Array.isArray(r?.sessoes) ? r.sessoes : [])
    .map((s) => ({
      week: inteiro(s.week, 0, 99) ?? 0,
      day_of_week: inteiro(s.day_of_week, 0, 99) ?? 0,
      title: texto(s.title, 80) ?? 'Treino',
      type: (TIPOS as readonly string[]).includes(s.type) ? s.type : 'easy',
      distance_km: numero(s.distance_km, 0.1, 60),
      duration_min: inteiro(s.duration_min, 5, 400),
      duration_max_min: inteiro(s.duration_max_min, 5, 400),
      target_pace: ritmo(s.target_pace),
      description: texto(s.description),
      warmup: texto(s.warmup),
      steps: (Array.isArray(s.steps) ? s.steps : []).slice(0, 12).filter((e) => (ETAPAS as readonly string[]).includes(e?.kind)).map((e) => ({
        kind: e.kind,
        title: texto(e.title, 80) ?? '',
        distance_km: numero(e.distance_km, 0.05, 60),
        duration_min: numero(e.duration_min, 0.25, 400),
        pace: ritmo(e.pace),
        repeat: inteiro(e.repeat, 1, 40),
        note: texto(e.note, 300),
      })),
      treadmill_notes: esteira,
    }))
    .filter((s) => {
      if (s.week < 1 || s.week > c.semanas || s.day_of_week < 1 || s.day_of_week > 7 || s.type === 'rest') return false;
      const prova = s.type === 'race';
      if (prova && !(s.week === c.semanas && s.day_of_week === 7)) return false;
      if (!prova && !permitidos.has(s.day_of_week)) return false; // só nos dias que a pessoa pode
      if (!prova && s.week === c.semanas && s.day_of_week === 7) return false; // o dia da prova é só da prova
      const k = `${s.week}-${s.day_of_week}`;
      if (vistos.has(k)) return false; // um treino por dia
      vistos.add(k);
      return true;
    });

  if (!sessoes.some((s) => s.type === 'race')) {
    // a prova sempre aparece no plano
    const k = `${c.semanas}-7`;
    const i = sessoes.findIndex((s) => `${s.week}-${s.day_of_week}` === k);
    if (i >= 0) sessoes.splice(i, 1);
    sessoes.push({
      week: c.semanas, day_of_week: 7, title: 'Dia da prova! 🏁', type: 'race', distance_km: distanciaKm(a), duration_min: null,
      duration_max_min: null, target_pace: null, description: 'Confie no treino', warmup: null, steps: [], treadmill_notes: null,
    });
  }
  if (sessoes.length < 2) throw new Error('A IA não devolveu treinos válidos.');
  sessoes.sort((x, y) => x.week - y.week || x.day_of_week - y.day_of_week);

  return {
    plan: {
      name: texto(r.plano?.nome, 80) ?? `Meu plano · ${distanciaKm(a)} km`,
      description: texto(r.plano?.descricao, 800) ?? `Plano pessoal de ${c.semanas} semanas montado pela IA a partir da sua anamnese.`,
      level: (NIVEIS as readonly string[]).includes(r.plano?.nivel) ? r.plano.nivel : 'beginner',
      weeks: c.semanas,
    },
    sessions: sessoes,
  };
}

// ---------------------------------------------------------------- chamada à IA
async function pedirPlano(apiKey: string, a: Answers, c: ReturnType<typeof calendario>, extra: { corrida: string; distanciaInscricao: string | null }) {
  const client = new Anthropic({ apiKey });
  const esforco = (['low', 'medium', 'high'] as const).find((e) => e === Deno.env.get('CORRE_IA_ESFORCO')) ?? 'medium';
  // streaming: o plano é longo e assim a resposta não estoura o tempo de uma requisição
  const stream = client.beta.messages.stream({
    model: Deno.env.get('CORRE_IA_MODELO') || 'claude-opus-5-5',
    max_tokens: 64000,
    // se a IA principal recusar o pedido, outra IA da Anthropic assume na mesma chamada
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: esforco, format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt(a, c, extra) }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('A IA recusou montar este plano.');
  if (msg.stop_reason === 'max_tokens') throw new Error('O plano ficou longo demais para a IA. Tente com menos semanas ou menos dias.');
  const txt = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  console.log('corre-plano-ia: tokens', msg.model, msg.usage.input_tokens, msg.usage.output_tokens);
  return JSON.parse(txt) as Resposta;
}

function mensagemDeErro(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'A chave da IA não é válida. Avise a organização da corrida.';
  if (e instanceof Anthropic.RateLimitError) return 'A IA está muito ocupada agora. Tente de novo em alguns minutos.';
  if (e instanceof Anthropic.BadRequestError && /credit|billing|balance/i.test(e.message)) return 'O pacote da IA está sem créditos. Avise a organização da corrida.';
  if (e instanceof Anthropic.APIError) return `A IA não respondeu (${e.status ?? 'erro'}). Tente de novo em alguns minutos.`;
  if (e instanceof SyntaxError) return 'A resposta da IA veio incompleta. Tente de novo.';
  return (e as Error)?.message || 'Erro desconhecido ao montar o plano.';
}

async function gerar(opts: {
  apiKey: string; asCaller: SupabaseClient; admin: SupabaseClient; userId: string; eventId: string;
  answers: Answers; eventDate: string; corrida: string; distanciaInscricao: string | null;
}) {
  const status = (s: Record<string, unknown>) =>
    opts.admin.from('corre_anamneses').update(s).eq('user_id', opts.userId).eq('event_id', opts.eventId);
  try {
    const c = calendario(opts.eventDate);
    const r = await pedirPlano(opts.apiKey, opts.answers, c, { corrida: opts.corrida, distanciaInscricao: opts.distanciaInscricao });
    const plano = conferir(r, opts.answers, c);
    // grava como o corredor: mesmas regras do plano automático (corrida liberada, triagem "eligible")
    const { data: planId, error } = await opts.asCaller.rpc('corre_salvar_plano_pessoal', {
      p_event_id: opts.eventId, p_plan: plano.plan, p_sessions: plano.sessions,
    });
    if (error) throw new Error(error.message);
    if (planId) await opts.admin.from('corre_training_plans').update({ coach_name: 'Treinador IA Corre+' }).eq('id', planId);
    await status({ plano_ia_status: 'pronto', plano_ia_erro: null });
  } catch (e) {
    console.error('corre-plano-ia', e);
    await status({ plano_ia_status: 'erro', plano_ia_erro: mensagemDeErro(e) });
  }
}

// ---------------------------------------------------------------- entrada
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  let body: { event_id?: string; verificar?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (body.verificar) return json({ ativa: !!apiKey });
  if (!apiKey) return json({ ok: false, code: 'ia_desligada', error: 'A IA ainda não está ativa.' });

  const eventId = body.event_id;
  if (!eventId) return json({ error: 'Informe event_id' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: caller } = await asCaller.auth.getUser();
  if (!caller?.user) return json({ error: 'Entre no app de novo.' }, 401);
  const userId = caller.user.id;

  // a anamnese gravada é a fonte (nunca o que vem no pedido)
  const { data: anam } = await asCaller
    .from('corre_anamneses')
    .select('answers, safety_state, plano_ia_status, plano_ia_em')
    .eq('user_id', userId)
    .eq('event_id', eventId)
    .maybeSingle();
  if (!anam) return json({ ok: false, code: 'sem_anamnese', error: 'Responda a anamnese antes de gerar o plano.' });
  if (anam.safety_state !== 'eligible') return json({ ok: false, code: 'bloqueado', error: 'Plano bloqueado pela triagem de saúde.' });

  // pedido em andamento (menos de 10 min): não dispara outro
  if (anam.plano_ia_status === 'gerando' && anam.plano_ia_em && Date.now() - new Date(anam.plano_ia_em).getTime() < 10 * 60_000) {
    return json({ ok: true, status: 'gerando' });
  }

  const { data: ev } = await asCaller.from('corre_events').select('name, event_date').eq('id', eventId).maybeSingle();
  if (!ev) return json({ ok: false, code: 'sem_acesso', error: 'Você não está associado a esta corrida' });
  const { data: reg } = await asCaller
    .from('corre_registrations')
    .select('distance:corre_event_distances(label)')
    .eq('user_id', userId)
    .eq('event_id', eventId)
    .maybeSingle();
  const dist = (reg as { distance?: { label?: string } | null } | null)?.distance?.label ?? null;

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  await admin
    .from('corre_anamneses')
    .update({ plano_ia_status: 'gerando', plano_ia_erro: null, plano_ia_em: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('event_id', eventId);

  EdgeRuntime.waitUntil(gerar({
    apiKey, asCaller, admin, userId, eventId,
    answers: (anam.answers ?? {}) as Answers, eventDate: ev.event_date, corrida: ev.name, distanciaInscricao: dist,
  }));
  return json({ ok: true, status: 'gerando' });
});
