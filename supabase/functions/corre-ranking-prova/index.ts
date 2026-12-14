// Corre+ — envia o ranking da prova por e-mail para todos os corredores da corrida.
// Chamada pelo app (Ranking da prova → "Enviar por e-mail a todos"), só por quem gerencia a corrida.
// Usa os mesmos segredos de e-mail do st-boas-vindas (SMTP_HOST/SMTP_USER/SMTP_PASS ou RESEND_API_KEY/EMAIL_FROM).
// Os corredores vão em cópia oculta (Cco), em lotes, para ninguém ver o e-mail dos outros.
//
// Body: { event_id: string }  →  { enviados: number, destinatarios: number, erros: string[] }

import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
/** destinatários por e-mail (Cco) */
const LOTE = 40;

interface Linha {
  distance_id: string | null;
  distancia: string;
  posicao: number;
  nome: string;
  tempo_segundos: number;
  pace_segundos: number | null;
  origem: 'gps' | 'oficial';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const dois = (n: number) => String(n).padStart(2, '0');
const tempo = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}` : `${Math.floor(s / 60)}:${dois(s % 60)}`);
const pace = (s: number | null) => (s ? `${Math.floor(s / 60)}:${dois(s % 60)}/km` : '—');

type Envio = (bcc: string[], subject: string, html: string, text: string, fromName: string) => Promise<string | null>;

function criarEnvio(): Envio | string {
  const SMTP_HOST = Deno.env.get('SMTP_HOST');
  const SMTP_USER = Deno.env.get('SMTP_USER');
  const SMTP_PASS = Deno.env.get('SMTP_PASS');
  const RESEND = Deno.env.get('RESEND_API_KEY');
  const FROM = Deno.env.get('EMAIL_FROM') || (SMTP_HOST ? SMTP_USER : undefined);
  if (SMTP_HOST ? !SMTP_USER || !SMTP_PASS : !RESEND || !FROM) return 'O envio de e-mail não está configurado no servidor.';
  const remetente = (nome: string) => `"${nome.replace(/[<>"\\]/g, '')}" <${FROM}>`;
  if (SMTP_HOST) {
    const port = Number(Deno.env.get('SMTP_PORT') || 465);
    const tx = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 15_000 });
    return async (bcc, subject, html, text, fromName) => {
      try {
        await tx.sendMail({ from: remetente(fromName), to: FROM, bcc, subject, html, text });
        return null;
      } catch (e) {
        return `SMTP: ${(e as Error).message}`;
      }
    };
  }
  return async (bcc, subject, html, text, fromName) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: remetente(fromName), to: [FROM], bcc, subject, html, text }),
    });
    if (res.ok) return null;
    const out = (await res.json().catch(() => ({}))) as { message?: string };
    return out.message ?? `Resend HTTP ${res.status}`;
  };
}

function montar(ev: { name: string; event_date: string; logo_url: string | null; primary_color: string | null }, linhas: Linha[]) {
  const cor = ev.primary_color || '#1DB954';
  const data = new Date(ev.event_date).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  const grupos = new Map<string, Linha[]>();
  for (const l of linhas) grupos.set(l.distancia, [...(grupos.get(l.distancia) ?? []), l]);

  let html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#111">`;
  if (ev.logo_url) html += `<div style="text-align:center;margin:16px 0"><img src="${esc(ev.logo_url)}" alt="" style="max-height:80px"></div>`;
  html += `<h1 style="font-size:22px;margin:8px 0;color:${esc(cor)}">Ranking da prova</h1>`;
  html += `<p style="margin:0 0 16px;color:#444">${esc(ev.name)} · ${data}</p>`;
  let text = `Ranking da prova — ${ev.name} (${data})\n`;
  for (const [dist, ls] of grupos) {
    html += `<h2 style="font-size:16px;margin:20px 0 6px">${esc(dist)}</h2><table style="width:100%;border-collapse:collapse;font-size:13px">`;
    html += `<tr style="background:${esc(cor)};color:#fff"><th style="padding:6px;text-align:left">#</th><th style="padding:6px;text-align:left">Corredor</th><th style="padding:6px;text-align:right">Tempo</th><th style="padding:6px;text-align:right">Pace</th></tr>`;
    text += `\n${dist}\n`;
    ls.forEach((l, i) => {
      const fundo = i % 2 ? '#f4f4f4' : '#fff';
      const marca = l.origem === 'gps' ? ' <span style="color:#888;font-size:11px">(GPS)</span>' : '';
      html += `<tr style="background:${fundo}"><td style="padding:6px">${l.posicao}º</td><td style="padding:6px">${esc(l.nome)}${marca}</td><td style="padding:6px;text-align:right">${tempo(l.tempo_segundos)}</td><td style="padding:6px;text-align:right">${pace(l.pace_segundos)}</td></tr>`;
      text += `${l.posicao}º ${l.nome} — ${tempo(l.tempo_segundos)} (${pace(l.pace_segundos)})${l.origem === 'gps' ? ' (GPS)' : ''}\n`;
    });
    html += `</table>`;
  }
  html += `<p style="margin-top:20px;font-size:12px;color:#666">Tempos marcados com (GPS) foram medidos pelo app; os demais são os tempos oficiais informados pelos corredores. Veja o ranking completo no app Corre+, na aba Corrida.</p></div>`;
  text += `\nTempos com (GPS) foram medidos pelo app; os demais são os oficiais informados pelos corredores.\n`;
  return { html, text };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  let body: { event_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const eventId = body.event_id;
  if (!eventId) return json({ error: 'Informe a corrida' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: pode } = await asCaller.rpc('corre_can_manage_event', { p_event_id: eventId });
  if (!pode) return json({ error: 'Só quem organiza a corrida pode enviar o ranking.' }, 403);

  const enviar = criarEnvio();
  if (typeof enviar === 'string') return json({ error: enviar }, 500);

  const [{ data: ev, error: e1 }, { data: ranking, error: e2 }, { data: inscritos, error: e3 }] = await Promise.all([
    admin.from('corre_events').select('name,event_date,logo_url,primary_color').eq('id', eventId).single(),
    asCaller.rpc('corre_ranking_prova', { p_event_id: eventId }),
    admin.from('corre_registrations').select('user_id').eq('event_id', eventId).is('desassociado_em', null),
  ]);
  if (e1 || e2 || e3 || !ev) return json({ error: (e1 ?? e2 ?? e3)?.message ?? 'Corrida não encontrada' }, 500);
  const linhas = (ranking ?? []) as Linha[];
  if (!linhas.length) return json({ error: 'O ranking ainda está vazio.' }, 400);

  const ids = [...new Set((inscritos ?? []).map((r: { user_id: string }) => r.user_id))];
  const emails: string[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from('corre_usuarios').select('email').in('user_id', ids.slice(i, i + 200)).eq('ativo', true);
    for (const u of (data ?? []) as { email: string | null }[]) if (u.email && /^\S+@\S+\.\S+$/.test(u.email)) emails.push(u.email.trim().toLowerCase());
  }
  const destinos = [...new Set(emails)];
  if (!destinos.length) return json({ error: 'Nenhum corredor com e-mail nesta corrida.' }, 400);

  const { html, text } = montar(ev, linhas);
  const assunto = `Ranking da prova — ${ev.name}`;
  let enviados = 0;
  const erros: string[] = [];
  for (let i = 0; i < destinos.length; i += LOTE) {
    const lote = destinos.slice(i, i + LOTE);
    const erro = await enviar(lote, assunto, html, text, ev.name);
    if (erro) erros.push(erro);
    else enviados += lote.length;
  }
  return json({ enviados, destinatarios: destinos.length, erros });
});
