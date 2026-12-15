// Supabase Edge Function: e-mails de acesso aos corredores de uma corrida. Dois modos:
//
// 1) Boas-vindas de UM corredor associado (Corredores da corrida → Associar):
//      supabase.functions.invoke('st-boas-vindas', { body: { event_id, email } })
//
// 2) Importar corredores (Corredores da corrida → Importar corredores):
//      supabase.functions.invoke('st-boas-vindas', { body: { corredores: [{ event_id, email, nome, telefone, instagram, distance_id, km, level }] } })
//    Cada linha traz a corrida dela (a planilha tem a coluna da corrida); quem chamou precisa gerenciar cada corrida.
//    Para cada linha: cria o login com uma SENHA PROVISÓRIA (quem ainda não tem login), associa à corrida
//    e manda o e-mail com o e-mail de acesso e a senha no corpo. No 1º login o app obriga a trocar a senha
//    (corre_usuarios.trocar_senha). Quem já tinha login continua com a senha dele e recebe só as boas-vindas.
//    Devolve o resultado de cada linha; se o e-mail falhar, a senha volta na resposta para o gestor repassar.
//
// 3) Ler uma planilha .xlsx (o app não tem leitor de Excel): { planilha_xlsx: <base64> } → { linhas: string[][] }
//
// Segredos (Supabase → Edge Functions → Secrets). Use SMTP (ex.: HostDime/cPanel) OU Resend:
//   SMTP_HOST        servidor SMTP, ex.: mail.seudominio.com.br  (se existir, o SMTP é usado)
//   SMTP_PORT        465 (SSL). As Edge Functions bloqueiam as portas 25 e 587.
//   SMTP_USER        conta de e-mail completa, ex.: corridas@seudominio.com.br
//   SMTP_PASS        senha dessa conta
//   RESEND_API_KEY   chave da API do Resend (https://resend.com), usada quando não há SMTP_HOST
//   EMAIL_FROM       remetente, ex.: corridas@seudominio.com.br (no SMTP, padrão = SMTP_USER)
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já existem nas Edge Functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

import { type WelcomeData, welcomeHtml, welcomeSubject, welcomeText } from './template.ts';
import { lerXlsx } from './xlsx.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const LEVELS = ['beginner', 'intermediate', 'advanced'];
/** no máximo por chamada (o app manda em lotes): cada linha cria login e envia um e-mail */
const MAX_LOTE = 25;

interface Evento {
  id: string;
  name: string;
  event_date: string;
  location_name: string | null;
  city: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  website_url: string | null;
}

interface LinhaImport {
  event_id?: string;
  email?: string;
  telefone?: string | null;
  instagram?: string | null;
  nome?: string | null;
  distance_id?: string | null;
  /** KM da planilha: sem distance_id, vincula à distância com esses km ou cria uma nova na corrida */
  km?: number | string | null;
  level?: string | null;
}

interface ResultadoLinha {
  email: string;
  event_id?: string;
  /** criado = login novo · ja_tinha_conta = já estava na base, entrou na corrida · ja_na_corrida = já estava nesta corrida (sem e-mail repetido) */
  status: 'criado' | 'ja_tinha_conta' | 'ja_na_corrida' | 'erro';
  inscricao?: string; // 'inscrito' | 'pendente'
  enviado: boolean;
  senha?: string; // só quando o e-mail com a senha NÃO foi enviado
  erro?: string;
  distancia_criada?: string; // rótulo da distância que esta linha criou na corrida
  atualizados?: string[]; // dados do cadastro que a planilha trouxe de novo (nome, telefone, Instagram, distância)
  nome?: string | null; // para a mensagem de boas-vindas pelo WhatsApp
  telefone?: string | null;
  distancia?: string | null;
}

/** km da planilha ("10", "10K", "21,1 km") → número */
function lerKm(v: unknown): number | null {
  const n = parseFloat(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 && n <= 500 ? Math.round(n * 1000) / 1000 : null;
}

/** mesma distância: diferença pequena, e a meia/maratona com o arredondamento de sempre (21 = 21,1; 42 = 42,2) */
const mesmoKm = (a: number, b: number) => Math.abs(a - b) < 0.15 || (Math.min(a, b) >= 21 && Math.max(a, b) < 22) || (Math.min(a, b) >= 42 && Math.max(a, b) < 43);

/** rótulo e km de uma distância nova, no padrão das cadastradas (5K, 10K, 21K com 21,1 km, 42K com 42,2 km) */
function novaDistancia(km: number): { label: string; distance_km: number } {
  if (km >= 21 && km < 22) return { label: '21K', distance_km: 21.1 };
  if (km >= 42 && km < 43) return { label: '42K', distance_km: 42.2 };
  return { label: `${String(km).replace('.', ',')}K`, distance_km: km };
}

// ---------------------------------------------------------------- envio
type Envio = (to: string, subject: string, html: string, text: string, fromName: string) => Promise<{ ok: true; id: string | null } | { ok: false; erro: string }>;

function criarEnvio(): Envio | string {
  const SMTP_HOST = Deno.env.get('SMTP_HOST');
  const SMTP_USER = Deno.env.get('SMTP_USER');
  const SMTP_PASS = Deno.env.get('SMTP_PASS');
  const RESEND = Deno.env.get('RESEND_API_KEY');
  const FROM = Deno.env.get('EMAIL_FROM') || (SMTP_HOST ? SMTP_USER : undefined);
  if (SMTP_HOST ? !SMTP_USER || !SMTP_PASS : !RESEND || !FROM)
    return SMTP_HOST ? 'Configure os segredos SMTP_USER e SMTP_PASS' : 'Configure os segredos SMTP_HOST/SMTP_USER/SMTP_PASS (ou RESEND_API_KEY e EMAIL_FROM)';
  const remetente = (nome: string) => `"${nome.replace(/[<>"\\]/g, '')}" <${FROM}>`;

  if (SMTP_HOST) {
    const port = Number(Deno.env.get('SMTP_PORT') || 465);
    const tx = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 15_000 });
    return async (to, subject, html, text, fromName) => {
      try {
        const info = await tx.sendMail({ from: remetente(fromName), to, subject, html, text });
        return { ok: true, id: info.messageId ?? null };
      } catch (e) {
        return { ok: false, erro: `SMTP: ${(e as Error).message}` };
      }
    };
  }
  return async (to, subject, html, text, fromName) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: remetente(fromName), to: [to], subject, html, text }),
    });
    const out = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    return res.ok ? { ok: true, id: out.id ?? null } : { ok: false, erro: out.message ?? `Resend HTTP ${res.status}` };
  };
}

function dadosEmail(ev: Evento, email: string, nome: string | null, distancia: string | null, hasAccount: boolean, senha?: string): WelcomeData {
  return {
    runnerName: nome,
    runnerEmail: email,
    raceName: ev.name,
    raceDate: ev.event_date,
    location: ev.location_name,
    city: ev.city,
    distance: distancia,
    logoUrl: ev.logo_url,
    coverUrl: ev.cover_image_url,
    primary: ev.primary_color ?? '#FF4D2E',
    secondary: ev.secondary_color ?? '#7B2FF7',
    websiteUrl: ev.website_url,
    hasAccount,
    password: senha ?? null,
  };
}

// ---------------------------------------------------------------- senha provisória
// sem caracteres que confundem ao ler/digitar (0/O, 1/l/I), sempre com minúscula, maiúscula e número
function gerarSenha(tam = 10) {
  const LOWER = 'abcdefghijkmnpqrstuvwxyz';
  const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const DIGITS = '23456789';
  const ALL = LOWER + UPPER + DIGITS;
  const r = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0] % max;
  const chars = [LOWER[r(LOWER.length)], UPPER[r(UPPER.length)], DIGITS[r(DIGITS.length)]];
  while (chars.length < tam) chars.push(ALL[r(ALL.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = r(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// ---------------------------------------------------------------- importar uma linha
async function importarLinha(
  admin: SupabaseClient,
  asCaller: SupabaseClient,
  ev: Evento,
  distancias: Map<string, string>,
  linha: LinhaImport,
  enviar: Envio,
): Promise<ResultadoLinha> {
  const email = (linha.email ?? '').trim().toLowerCase();
  const nome = (linha.nome ?? '').trim() || null;
  if (!EMAIL_RE.test(email)) return { email, status: 'erro', enviado: false, erro: 'E-mail inválido' };
  const distanceId = linha.distance_id || null;
  // só as distâncias cadastradas nesta corrida
  if (distanceId && !distancias.has(distanceId)) return { email, status: 'erro', enviado: false, erro: 'Distância não pertence a esta corrida' };
  if (!distanceId && distancias.size) return { email, status: 'erro', enviado: false, erro: 'Escolha uma das distâncias da corrida' };
  const level = LEVELS.includes(linha.level ?? '') ? linha.level! : 'beginner';

  const { data: existente } = await admin.from('corre_usuarios').select('id,user_id,full_name,ativo,desativado_auto_em,phone,instagram').eq('email', email).maybeSingle();
  // desativado pelo gestor não volta pela planilha; o desativado automaticamente (prazo de corrida anterior) é reativado ao associar
  if (existente && !existente.ativo && !existente.desativado_auto_em) return { email, status: 'erro', enviado: false, erro: 'Este acesso está desativado' };

  // 0) já está na base: atualiza o que a planilha trouxe de novo (nome só quando o cadastro não tem um de verdade)
  const telefone = (linha.telefone ?? '').trim() || null;
  const insta = (linha.instagram ?? '').trim().replace(/^@+/, '');
  const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');
  const atualizados: string[] = [];
  const extra: Record<string, string> = {};
  if (nome && (!existente?.full_name?.trim() || existente.full_name.trim() === email.split('@')[0])) {
    extra.full_name = nome;
    if (existente) atualizados.push('nome');
  }
  if (telefone && digitos(telefone).length >= 10 && digitos(telefone) !== digitos(existente?.phone)) {
    extra.phone = telefone;
    if (existente) atualizados.push('telefone');
  }
  if (insta && `@${insta}`.toLowerCase() !== (existente?.instagram ?? '').toLowerCase()) {
    extra.instagram = `@${insta}`;
    if (existente) atualizados.push('Instagram');
  }

  // 0b) já está nesta corrida (inscrito ou aguardando o 1º acesso): só atualiza, sem login nem e-mail repetido
  if (existente) {
    const { data: reg } = existente.user_id
      ? await admin.from('corre_registrations').select('id,distance_id').eq('event_id', ev.id).eq('user_id', existente.user_id).is('desassociado_em', null).maybeSingle()
      : { data: null };
    const { data: pend } = reg ? { data: null } : await admin.from('corre_inscricoes_pendentes').select('id,distance_id').eq('event_id', ev.id).eq('usuario_id', existente.id).maybeSingle();
    const atual = (reg ?? pend) as { id: string; distance_id: string | null } | null;
    if (atual) {
      if (distanceId && distanceId !== atual.distance_id) {
        await admin.from(reg ? 'corre_registrations' : 'corre_inscricoes_pendentes').update({ distance_id: distanceId }).eq('id', atual.id);
        atualizados.push('distância');
      }
      if (Object.keys(extra).length) await admin.from('corre_usuarios').update(extra).eq('id', existente.id);
      return {
        email, status: 'ja_na_corrida', inscricao: reg ? 'inscrito' : 'pendente', enviado: false, atualizados,
        nome: extra.full_name ?? existente.full_name, telefone: extra.phone ?? existente.phone, distancia: distancias.get(distanceId ?? atual.distance_id ?? '') ?? null,
      };
    }
  }

  // 1) login: cria com senha provisória para quem ainda não tem
  let senha: string | undefined;
  let novoUid: string | null = null;
  if (!existente?.user_id) {
    senha = gerarSenha();
    const { data: criado, error } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { full_name: nome ?? existente?.full_name ?? email.split('@')[0], app: 'Corre+' },
    });
    if (criado?.user) novoUid = criado.user.id;
    else if (error && /already|registered|exists/i.test(error.message)) senha = undefined; // já tem login (ex.: outro app do mesmo Supabase): mantém a senha dele
    else return { email, status: 'erro', enviado: false, erro: error?.message ?? 'Não foi possível criar o login' };
  }

  // 2) acesso já cadastrado sem login: liga o login novo (o gatilho efetiva as associações pendentes)
  if (existente && !existente.user_id && novoUid) {
    const { error } = await admin.from('corre_usuarios').update({ user_id: novoUid, trocar_senha: true, importado_em: new Date().toISOString() }).eq('id', existente.id);
    if (error) {
      await admin.auth.admin.deleteUser(novoUid);
      return { email, status: 'erro', enviado: false, erro: error.message };
    }
  }

  // 3) associa à corrida com as permissões de quem chamou (gestor da corrida ou admin geral)
  const { data: inscricao, error: errAssoc } = await asCaller.rpc('corre_associar_corredor_email', {
    p_event_id: ev.id,
    p_email: email,
    p_full_name: nome,
    p_distance_id: distanceId,
    p_level: level,
  });
  if (errAssoc) {
    if (novoUid && !existente) await admin.auth.admin.deleteUser(novoUid);
    return { email, status: 'erro', enviado: false, erro: errAssoc.message };
  }
  // cadastro novo com senha provisória: precisa criar a própria senha no 1º acesso
  // (importado_em: sujeito à desativação automática configurada na corrida)
  if (novoUid && !existente) await admin.from('corre_usuarios').update({ trocar_senha: true, importado_em: new Date().toISOString() }).eq('email', email);
  // inscrição feita pela planilha
  const { data: conta } = await admin.from('corre_usuarios').select('user_id').eq('email', email).maybeSingle();
  if (conta?.user_id) await admin.from('corre_registrations').update({ importado_em: new Date().toISOString() }).eq('event_id', ev.id).eq('user_id', conta.user_id);
  // nome, telefone e Instagram novos da planilha (calculados no passo 0)
  if (Object.keys(extra).length) await admin.from('corre_usuarios').update(extra).eq('email', email);
  const contato = { atualizados, nome: extra.full_name ?? nome ?? existente?.full_name ?? null, telefone: extra.phone ?? existente?.phone ?? null, distancia: distanceId ? distancias.get(distanceId)! : null };

  // 4) e-mail: com a senha provisória (login novo) ou só as boas-vindas (já tinha login)
  const status = novoUid ? 'criado' : 'ja_tinha_conta';
  const d = dadosEmail(ev, email, nome ?? existente?.full_name ?? null, distanceId ? distancias.get(distanceId)! : null, !novoUid, novoUid ? senha : undefined);
  const envio = await enviar(email, welcomeSubject(d), welcomeHtml(d), welcomeText(d), ev.name);
  if (!envio.ok) return { email, status, inscricao: inscricao as string, enviado: false, senha: novoUid ? senha : undefined, erro: envio.erro, ...contato };
  return { email, status, inscricao: inscricao as string, enviado: true, ...contato };
}

// ---------------------------------------------------------------- servidor
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const enviar = criarEnvio();
  if (typeof enviar === 'string') return json({ error: enviar }, 500);

  let body: { event_id?: string; email?: string; corredores?: LinhaImport[]; planilha_xlsx?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  // quem chamou: as permissões são as dele (gestor da corrida ou admin geral)
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  // service role: leitura direta e criação do login
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // ------------------------------------------------ modo ler planilha (.xlsx → linhas)
  if (typeof body.planilha_xlsx === 'string') {
    const { data: ehAdmin } = await asCaller.rpc('corre_is_admin');
    if (!ehAdmin) return json({ error: 'Somente gestores importam corredores' }, 403);
    try {
      const bin = Uint8Array.from(atob(body.planilha_xlsx), (c) => c.charCodeAt(0));
      return json({ linhas: await lerXlsx(bin) });
    } catch (e) {
      return json({ error: `Não foi possível ler a planilha: ${(e as Error).message}` }, 400);
    }
  }

  const SELECT_EV = 'id,name,event_date,location_name,city,logo_url,cover_image_url,primary_color,secondary_color,website_url';

  // ------------------------------------------------ modo importação (cada linha com a sua corrida)
  if (Array.isArray(body.corredores)) {
    if (!body.corredores.length) return json({ error: 'Nenhum corredor para importar' }, 400);
    if (body.corredores.length > MAX_LOTE) return json({ error: `Envie no máximo ${MAX_LOTE} corredores por vez` }, 400);
    const corridas = new Map<string, { ev: Evento; distancias: Map<string, string>; kms: { id: string; km: number; ordem: number }[] } | string>();
    async function corrida(id: string) {
      if (!corridas.has(id)) {
        const { data: pode, error } = await asCaller.rpc('corre_can_manage_event', { p_event_id: id });
        if (error || !pode) corridas.set(id, 'Sem permissão para esta corrida');
        else {
          const { data: ev } = await admin.from('corre_events').select(SELECT_EV).eq('id', id).maybeSingle<Evento>();
          const { data: dists } = await admin.from('corre_event_distances').select('id,label,distance_km,sort_order').eq('event_id', id);
          const ds = (dists ?? []) as { id: string; label: string; distance_km: number; sort_order: number }[];
          corridas.set(
            id,
            ev
              ? { ev, distancias: new Map(ds.map((d) => [d.id, d.label])), kms: ds.map((d) => ({ id: d.id, km: Number(d.distance_km), ordem: d.sort_order })) }
              : 'Corrida não encontrada',
          );
        }
      }
      return corridas.get(id)!;
    }
    const resultados: ResultadoLinha[] = [];
    // em sequência: o SMTP não gosta de muitas conexões ao mesmo tempo
    for (const linha of body.corredores) {
      const email = (linha.email ?? '').trim().toLowerCase();
      try {
        const c = linha.event_id ? await corrida(linha.event_id) : 'Informe a corrida';
        if (typeof c === 'string') resultados.push({ email, event_id: linha.event_id, status: 'erro', enviado: false, erro: c });
        else {
          // coluna KM: vincula à distância da corrida com esses km ou, se não existir, cria a distância
          let criada: string | undefined;
          const km = linha.distance_id ? null : lerKm(linha.km);
          if (km) {
            const iguais = c.kms.filter((d) => mesmoKm(d.km, km));
            if (iguais.length > 1) {
              resultados.push({ email, event_id: c.ev.id, status: 'erro', enviado: false, erro: 'A corrida tem mais de uma distância com esses km: escolha na conferência' });
              continue;
            }
            if (iguais.length === 1) linha.distance_id = iguais[0].id;
            else {
              const nova = novaDistancia(km);
              const ordem = c.kms.reduce((m, d) => Math.max(m, d.ordem), 0) + 1;
              const { data: d, error } = await admin.from('corre_event_distances').insert({ event_id: c.ev.id, label: nova.label, distance_km: nova.distance_km, sort_order: ordem }).select('id').single();
              if (error || !d) {
                resultados.push({ email, event_id: c.ev.id, status: 'erro', enviado: false, erro: `Não foi possível criar a distância ${nova.label}: ${error?.message ?? ''}` });
                continue;
              }
              c.distancias.set(d.id, nova.label);
              c.kms.push({ id: d.id, km: nova.distance_km, ordem });
              linha.distance_id = d.id;
              criada = nova.label;
            }
          }
          resultados.push({ ...(await importarLinha(admin, asCaller, c.ev, c.distancias, linha, enviar)), event_id: c.ev.id, ...(criada ? { distancia_criada: criada } : {}) });
        }
      } catch (e) {
        resultados.push({ email, event_id: linha.event_id, status: 'erro', enviado: false, erro: (e as Error).message });
      }
    }
    return json({ resultados });
  }

  // ------------------------------------------------ modo boas-vindas (um corredor)
  const eventId = body.event_id;
  if (!eventId) return json({ error: 'Informe event_id' }, 400);
  const { data: canManage, error: permError } = await asCaller.rpc('corre_can_manage_event', { p_event_id: eventId });
  if (permError || !canManage) return json({ error: 'Sem permissão para esta corrida' }, 403);
  const { data: ev } = await admin.from('corre_events').select(SELECT_EV).eq('id', eventId).single<Evento>();
  if (!ev) return json({ error: 'Corrida não encontrada' }, 404);

  const email = (body.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ error: 'Informe event_id e email' }, 400);

  const { data: usuario } = await admin.from('corre_usuarios').select('id,user_id,full_name').eq('email', email).maybeSingle();
  // distância: da inscrição (já tem conta) ou da associação pendente (1º acesso)
  let distance: string | null = null;
  if (usuario?.user_id) {
    const { data: reg } = await admin
      .from('corre_registrations')
      .select('distance:corre_event_distances(label)')
      .eq('event_id', eventId)
      .eq('user_id', usuario.user_id)
      .maybeSingle();
    distance = (reg?.distance as { label?: string } | null)?.label ?? null;
  } else if (usuario?.id) {
    const { data: pend } = await admin
      .from('corre_inscricoes_pendentes')
      .select('distance:corre_event_distances(label)')
      .eq('event_id', eventId)
      .eq('usuario_id', usuario.id)
      .maybeSingle();
    distance = (pend?.distance as { label?: string } | null)?.label ?? null;
  }

  const d = dadosEmail(ev, email, usuario?.full_name ?? null, distance, !!usuario?.user_id);
  const envio = await enviar(email, welcomeSubject(d), welcomeHtml(d), welcomeText(d), ev.name);
  if (!envio.ok) return json({ error: 'Falha no envio', detail: { message: envio.erro } }, 502);
  return json({ sent: true, id: envio.id });
});
