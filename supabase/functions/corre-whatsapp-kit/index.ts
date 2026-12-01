// Supabase Edge Function: lembrete de retirada de kit pelo WhatsApp (WhatsApp Cloud API da Meta).
//
// Chamada pelo app (Admin → corrida → Lembrete de kit pelo WhatsApp) com o token do gestor:
//   supabase.functions.invoke('corre-whatsapp-kit', { body: { event_id, image_url, teste?, todos? } })
//     teste = true  → manda só para o WhatsApp de quem está enviando (para conferir a mensagem)
//     todos = true  → manda também para quem já retirou o kit (padrão: só quem ainda não retirou)
//
// Segredos (Supabase → Edge Functions → Secrets):
//   WHATSAPP_TOKEN        token permanente do usuário do sistema (Meta Business → Usuários do sistema)
//   WHATSAPP_PHONE_ID     "Identificação do número de telefone" (WhatsApp → Configuração da API)
//   WHATSAPP_TEMPLATE     nome do modelo aprovado (padrão: lembrete_kit)
//   WHATSAPP_LANG         idioma do modelo (padrão: pt_BR)
//
// Modelo (WhatsApp Manager → Modelos de mensagem), categoria UTILIDADE:
//   Cabeçalho: IMAGEM
//   Corpo:
//     Olá, {{1}}! 🏃 A retirada do kit da {{2}} está chegando.
//     📍 Onde e quando: {{3}}
//     📄 Leve: {{4}}
//     Patrocínio: {{5}}
//     Nos vemos na largada!
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const TZ = 'America/Sao_Paulo';
const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

/** Parâmetros de modelo não aceitam quebra de linha, tab nem mais de 4 espaços seguidos */
function limpar(s: string | null | undefined, max = 600) {
  const v = (s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return (v || '—').slice(0, max);
}

/** Telefone brasileiro → formato internacional só com dígitos (5511999999999) */
export function normalizarTelefone(raw: string | null | undefined): string | null {
  let d = (raw ?? '').replace(/\D/g, '');
  if (!d) return null;
  d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  if (d.length >= 11 && d.length <= 15 && !d.startsWith('55')) return d; // número de outro país já com DDI
  return null;
}

function primeiroNome(nome: string | null | undefined) {
  return limpar((nome ?? '').trim().split(/\s+/)[0] || 'corredor(a)', 60);
}

type Pickup = { location_name: string; address: string | null; starts_at: string; ends_at: string; required_docs: string | null };
function textoRetirada(pickups: Pickup[]) {
  if (!pickups.length) return 'a organização vai divulgar no app';
  return pickups
    .slice(0, 3)
    .map((p) => {
      const ini = new Date(p.starts_at);
      const fim = new Date(p.ends_at);
      const mesmoDia = dia.format(ini) === dia.format(fim);
      const quando = mesmoDia
        ? `${dia.format(ini)} das ${hora.format(ini)} às ${hora.format(fim)}`
        : `${dia.format(ini)} ${hora.format(ini)} até ${dia.format(fim)} ${hora.format(fim)}`;
      return `${p.location_name}${p.address ? ` (${p.address})` : ''}, ${quando}`;
    })
    .join(' | ');
}

function arroba(raw: string | null | undefined) {
  const v = (raw ?? '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?].*$/, '').replace(/^@/, '');
  return v ? `@${v}` : '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const TOKEN = Deno.env.get('WHATSAPP_TOKEN');
  const PHONE_ID = Deno.env.get('WHATSAPP_PHONE_ID');
  const TEMPLATE = Deno.env.get('WHATSAPP_TEMPLATE') || 'lembrete_kit';
  const LANG = Deno.env.get('WHATSAPP_LANG') || 'pt_BR';
  const VERSION = Deno.env.get('WHATSAPP_API_VERSION') || 'v21.0';
  if (!TOKEN || !PHONE_ID) return json({ error: 'Configure os segredos WHATSAPP_TOKEN e WHATSAPP_PHONE_ID no Supabase (Edge Functions → Secrets).' }, 500);

  let body: { event_id?: string; image_url?: string; teste?: boolean; todos?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const eventId = body.event_id;
  if (!eventId) return json({ error: 'Informe event_id' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  // 1) quem chamou precisa gerenciar a corrida
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: caller } = await asCaller.auth.getUser();
  const { data: canManage, error: permError } = await asCaller.rpc('corre_can_manage_event', { p_event_id: eventId });
  if (!caller?.user || permError || !canManage) return json({ error: 'Sem permissão para esta corrida' }, 403);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 2) dados da corrida, retirada e patrocinadores
  const { data: ev } = await admin.from('corre_events').select('id,name,cover_image_url,logo_url').eq('id', eventId).single();
  if (!ev) return json({ error: 'Corrida não encontrada' }, 404);

  const { data: todasRetiradas } = await admin
    .from('corre_kit_pickups')
    .select('location_name,address,starts_at,ends_at,required_docs')
    .eq('event_id', eventId)
    .order('starts_at');
  const agora = Date.now();
  const proximas = (todasRetiradas ?? []).filter((p) => new Date(p.ends_at).getTime() >= agora);
  const retiradas = proximas.length ? proximas : todasRetiradas ?? [];
  const docs = retiradas.find((p) => p.required_docs)?.required_docs ?? 'documento com foto e comprovante de inscrição';

  const { data: patrocinadores } = await admin
    .from('corre_sponsors')
    .select('name,instagram,tier,sort_order')
    .eq('event_id', eventId)
    .eq('active', true);
  const ordem: Record<string, number> = { master: 0, gold: 1, silver: 2, support: 3 };
  const textoPatrocinio =
    (patrocinadores ?? [])
      .sort((a, b) => (ordem[a.tier] ?? 9) - (ordem[b.tier] ?? 9) || a.sort_order - b.sort_order)
      .slice(0, 8)
      .map((s) => (arroba(s.instagram) ? `${s.name} ${arroba(s.instagram)}` : s.name))
      .join(', ') || 'organização da corrida';

  const imagem = body.image_url || ev.cover_image_url || ev.logo_url;
  if (!imagem) return json({ error: 'A corrida não tem imagem. Cadastre a capa da corrida ou gere a arte do lembrete.' }, 400);

  // 3) destinatários
  type Destino = { user_id: string | null; nome: string | null; telefone: string };
  const destinos: Destino[] = [];
  let semTelefone = 0;
  let recusou = 0;

  if (body.teste) {
    const { data: eu } = await admin.from('corre_usuarios').select('full_name,phone').eq('user_id', caller.user.id).maybeSingle();
    const tel = normalizarTelefone(eu?.phone);
    if (!tel) return json({ error: 'Cadastre o seu WhatsApp em Meu perfil para receber o teste.' }, 400);
    destinos.push({ user_id: caller.user.id, nome: eu?.full_name ?? null, telefone: tel });
  } else {
    let q = admin.from('corre_registrations').select('user_id').eq('event_id', eventId);
    if (!body.todos) q = q.eq('kit_picked_up', false);
    const { data: regs, error: regErr } = await q;
    if (regErr) return json({ error: regErr.message }, 500);
    const ids = [...new Set((regs ?? []).map((r) => r.user_id))];
    for (let i = 0; i < ids.length; i += 300) {
      const { data: us } = await admin
        .from('corre_usuarios')
        .select('user_id,full_name,phone,aceita_whatsapp')
        .in('user_id', ids.slice(i, i + 300));
      for (const u of us ?? []) {
        if (u.aceita_whatsapp === false) { recusou++; continue; }
        const tel = normalizarTelefone(u.phone);
        if (!tel) { semTelefone++; continue; }
        destinos.push({ user_id: u.user_id, nome: u.full_name, telefone: tel });
      }
    }
    semTelefone = ids.length - destinos.length - recusou; // inclui inscritos sem linha em corre_usuarios
  }

  // 4) envio (8 por vez)
  const retiradaTxt = limpar(textoRetirada(retiradas));
  const docsTxt = limpar(docs, 200);
  const corridaTxt = limpar(ev.name, 120);
  const patrocinioTxt = limpar(textoPatrocinio, 400);

  async function enviar(d: Destino) {
    const r = await fetch(`https://graph.facebook.com/${VERSION}/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: d.telefone,
        type: 'template',
        template: {
          name: TEMPLATE,
          language: { code: LANG },
          components: [
            { type: 'header', parameters: [{ type: 'image', image: { link: imagem } }] },
            {
              type: 'body',
              parameters: [primeiroNome(d.nome), corridaTxt, retiradaTxt, docsTxt, patrocinioTxt].map((text) => ({ type: 'text', text })),
            },
          ],
        },
      }),
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = res?.error;
      return { ok: false as const, erro: [e?.message, e?.error_data?.details].filter(Boolean).join(' · ') || `HTTP ${r.status}` };
    }
    return { ok: true as const, id: res?.messages?.[0]?.id as string | undefined };
  }

  const registros: Record<string, unknown>[] = [];
  const erros: string[] = [];
  let enviados = 0;
  let pos = 0;
  async function worker() {
    while (pos < destinos.length) {
      const d = destinos[pos++];
      try {
        const r = await enviar(d);
        if (r.ok) enviados++;
        else if (erros.length < 5) erros.push(`${d.nome ?? d.telefone}: ${r.erro}`);
        registros.push({
          event_id: eventId, user_id: d.user_id, telefone: d.telefone, tipo: 'kit',
          status: r.ok ? (body.teste ? 'teste' : 'enviado') : 'erro',
          erro: r.ok ? null : r.erro, message_id: r.ok ? r.id ?? null : null, enviado_por: caller.user!.id,
        });
      } catch (e) {
        if (erros.length < 5) erros.push(`${d.nome ?? d.telefone}: ${(e as Error).message}`);
        registros.push({ event_id: eventId, user_id: d.user_id, telefone: d.telefone, tipo: 'kit', status: 'erro', erro: (e as Error).message, enviado_por: caller.user!.id });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, destinos.length) }, worker));

  if (registros.length) await admin.from('corre_whatsapp_envios').insert(registros);

  return json({
    destinatarios: destinos.length,
    enviados,
    falhas: destinos.length - enviados,
    sem_telefone: semTelefone,
    nao_aceita: recusou,
    erros,
  });
});
