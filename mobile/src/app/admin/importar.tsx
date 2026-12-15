import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { BoasVindasWhatsApp, type PessoaBoasVindas } from '@/components/BoasVindasWhatsApp';
import { BackHeader } from '@/components/Header';
import { Badge, Card, Chip, EmptyState, GradientButton, Loading, Muted, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { gerarModeloXlsx } from '@/lib/modeloXlsx';
import { acharCorrida, acharDistancia, kmNovo, lerTexto, mapearColunas, MODELO_CSV, rotuloKm, type Coluna } from '@/lib/planilha';
import { supabase, unwrap } from '@/lib/supabase';
import type { EventDistance } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { colors, font, radius } from '@/theme';
import { t } from '@/i18n';

interface Corrida {
  id: string;
  name: string;
  slug: string | null;
  event_date: string;
  dias_desativar_importados: number | null;
}

interface Linha {
  chave: string;
  nome: string;
  email: string;
  telefone: string;
  instagram: string;
  corridaTexto: string;
  distanciaTexto: string;
  /** escolhas feitas na tela (corrigem o que a planilha não casou) */
  eventId: string | null;
  distanceId: string | null;
  /** KM da planilha que a corrida ainda não tem: a importação cria a distância */
  kmNovo: number | null;
}

interface Resultado {
  email: string;
  event_id?: string;
  status: 'criado' | 'ja_tinha_conta' | 'ja_na_corrida' | 'erro';
  inscricao?: string;
  enviado: boolean;
  atualizados?: string[];
  nome?: string | null;
  telefone?: string | null;
  distancia?: string | null;
  senha?: string;
  erro?: string;
  distancia_criada?: string;
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const LOTE = 20;

/** base64 de um ArrayBuffer (no computador o arquivo vem como File do navegador) */
function paraBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** motivo devolvido pela função (o supabase-js só diz "non-2xx") */
async function motivo(error: unknown) {
  try {
    const ctx = (error as { context?: Response }).context;
    const body = await ctx?.json();
    return body?.error ?? (error as Error).message;
  } catch {
    return (error as Error).message;
  }
}

/** Importar corredores por planilha: cria o login com senha provisória, associa à corrida da planilha e envia o e-mail de acesso */
export default function ImportarCorredoresScreen() {
  const { eventId: corridaPadrao } = useLocalSearchParams<{ eventId?: string }>();
  const { isAdmin, isAdminGeral } = useAuth();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [colado, setColado] = useState('');
  const [arquivo, setArquivo] = useState('');
  const [lendo, setLendo] = useState(false);
  const [importando, setImportando] = useState('');
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const [whats, setWhats] = useState(false);
  /** conferência: quem já está na base (e-mail) e em quais corridas (inscrito ou aguardando 1º acesso) */
  const [naBase, setNaBase] = useState<Map<string, Set<string>> | null>(null);

  // corridas que esta pessoa gerencia e as distâncias cadastradas em cada uma
  const q = useAsync(async () => {
    const todas = unwrap(
      await supabase.from('corre_events').select('id,name,slug,event_date,dias_desativar_importados').order('event_date', { ascending: false }),
    ) as Corrida[];
    const minhas = isAdminGeral
      ? todas
      : (await Promise.all(todas.map(async (c) => ((await supabase.rpc('corre_can_manage_event', { p_event_id: c.id })).data ? c : null)))).filter(
          (c): c is Corrida => !!c,
        );
    const dists = minhas.length
      ? (unwrap(await supabase.from('corre_event_distances').select('*').in('event_id', minhas.map((c) => c.id)).order('sort_order')) as EventDistance[])
      : [];
    return { corridas: minhas, dists };
  }, [isAdminGeral]);

  if (!isAdmin) {
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Importar corredores" />
        <EmptyState icon="lock-closed" title="Acesso restrito" message="Somente administradores podem gerenciar acessos." />
      </Screen>
    );
  }
  if (q.loading || !q.data) return <Loading />;
  const { corridas, dists } = q.data;
  const distanciasDe = (id: string | null) => (id ? dists.filter((d) => d.event_id === id) : []);

  /** linhas da planilha → prévia, já casando corrida e distância com o cadastro */
  function montar(tabela: string[][]) {
    const { mapa, temCabecalho } = mapearColunas(tabela);
    const val = (l: string[], c: Coluna) => (mapa[c] != null ? (l[mapa[c]!] ?? '').trim() : '');
    const corpo = temCabecalho ? tabela.slice(1) : tabela;
    const prontas = corpo
      .map((l, i): Linha => {
        const corridaTexto = val(l, 'corrida');
        const corrida = corridaTexto ? acharCorrida(corridaTexto, corridas) : corridas.find((c) => c.id === corridaPadrao) ?? null;
        const distanciaTexto = val(l, 'distancia');
        const distancia = corrida ? acharDistancia(distanciaTexto, distanciasDe(corrida.id)) : null;
        const novo = corrida && !distancia ? kmNovo(distanciaTexto, distanciasDe(corrida.id)) : null;
        return {
          chave: `${i}`,
          nome: val(l, 'nome'),
          email: val(l, 'email').toLowerCase(),
          telefone: val(l, 'telefone'),
          instagram: val(l, 'instagram'),
          corridaTexto,
          distanciaTexto,
          eventId: corrida?.id ?? null,
          distanceId: distancia?.id ?? null,
          kmNovo: novo,
        };
      })
      .filter((l) => l.email || l.nome);
    if (!prontas.length) return Alert.alert(t('Planilha vazia'), t('Não achei nenhum corredor. Confira se a planilha tem as colunas Nome, E-mail e Corrida (Telefone, Instagram e KM são opcionais).'));
    setResultados(null);
    setLinhas(prontas);
    verificarBase(prontas.map((l) => l.email).filter((e) => EMAIL_RE.test(e)));
  }

  /** quem da planilha já existe na base e em quais corridas já está */
  async function verificarBase(emails: string[]) {
    setNaBase(null);
    if (!emails.length) return setNaBase(new Map());
    const m = new Map<string, Set<string>>();
    for (let i = 0; i < emails.length; i += 200) {
      const { data: us } = await supabase.from('corre_usuarios').select('id,user_id,email').in('email', emails.slice(i, i + 200));
      const pessoas = (us ?? []) as { id: string; user_id: string | null; email: string }[];
      pessoas.forEach((p) => m.set(p.email, new Set()));
      const uids = pessoas.map((p) => p.user_id).filter((x): x is string => !!x);
      const [regs, pends] = await Promise.all([
        uids.length ? supabase.from('corre_registrations').select('user_id,event_id').in('user_id', uids).is('desassociado_em', null) : Promise.resolve({ data: [] }),
        supabase.from('corre_inscricoes_pendentes').select('usuario_id,event_id').in('usuario_id', pessoas.map((p) => p.id)),
      ]);
      for (const r of (regs.data ?? []) as { user_id: string; event_id: string }[]) {
        const p = pessoas.find((x) => x.user_id === r.user_id);
        if (p) m.get(p.email)!.add(r.event_id);
      }
      for (const r of (pends.data ?? []) as { usuario_id: string; event_id: string }[]) {
        const p = pessoas.find((x) => x.id === r.usuario_id);
        if (p) m.get(p.email)!.add(r.event_id);
      }
    }
    setNaBase(m);
  }

  async function escolherArquivo() {
    const r = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'text/tab-separated-values', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', '*/*'],
      copyToCacheDirectory: true,
      base64: false,
    });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    setLendo(true);
    try {
      const xlsx = /\.xlsx$/i.test(a.name) || a.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (/\.xls$/i.test(a.name)) throw new Error(t('Arquivo .xls antigo: salve a planilha como .xlsx ou CSV e tente de novo.'));
      if (xlsx) {
        const b64 = Platform.OS === 'web' && a.file ? paraBase64(await a.file.arrayBuffer()) : await new File(a.uri).base64();
        const { data, error } = await supabase.functions.invoke('st-boas-vindas', { body: { planilha_xlsx: b64 } });
        if (error) throw new Error(await motivo(error));
        montar((data as { linhas: string[][] }).linhas);
      } else {
        const texto = Platform.OS === 'web' && a.file ? await a.file.text() : await new File(a.uri).text();
        montar(lerTexto(texto));
      }
      setArquivo(a.name);
    } catch (e) {
      Alert.alert(t('Não foi possível ler a planilha'), (e as Error).message);
    } finally {
      setLendo(false);
    }
  }

  /** corrida escolhida na conferência: casa a distância de novo (ou marca o KM para criar) */
  function escolherCorrida(l: Linha, eventId: string) {
    const ds = distanciasDe(eventId);
    const d = acharDistancia(l.distanciaTexto, ds);
    mudar(l.chave, { eventId, distanceId: d?.id ?? null, kmNovo: d ? null : kmNovo(l.distanciaTexto, ds) });
  }

  function mudar(chave: string, patch: Partial<Linha>) {
    setLinhas((ls) => (ls ?? []).map((l) => (l.chave === chave ? { ...l, ...patch } : l)));
  }

  // ------------------------------------------------ validação da prévia
  const vistos = new Set<string>();
  const problemas = new Map<string, string>();
  for (const l of linhas ?? []) {
    const ds = distanciasDe(l.eventId);
    const chaveDup = `${l.email}|${l.eventId}`;
    const p = !EMAIL_RE.test(l.email)
      ? 'E-mail inválido'
      : !l.eventId
        ? l.corridaTexto
          ? 'Corrida não encontrada: escolha abaixo'
          : 'Escolha a corrida'
        : ds.length && !l.distanceId && !l.kmNovo
          ? 'Escolha a distância desta corrida'
          : vistos.has(chaveDup)
            ? 'Repetido na planilha'
            : '';
    vistos.add(chaveDup);
    if (p) problemas.set(l.chave, p);
  }
  const validas = (linhas ?? []).filter((l) => !problemas.has(l.chave));

  async function importar() {
    if (!validas.length) return;
    setImportando(t('Importando {n} de {total}…', { n: 0, total: validas.length }));
    const todos: Resultado[] = [];
    for (let i = 0; i < validas.length; i += LOTE) {
      const lote = validas.slice(i, i + LOTE);
      setImportando(t('Importando {n} de {total}…', { n: Math.min(i + LOTE, validas.length), total: validas.length }));
      const { data, error } = await supabase.functions.invoke('st-boas-vindas', {
        body: {
          corredores: lote.map((l) => ({ event_id: l.eventId, email: l.email, nome: l.nome, telefone: l.telefone, instagram: l.instagram, distance_id: l.distanceId, km: l.distanceId ? null : l.kmNovo })),
        },
      });
      if (error) {
        const m = await motivo(error);
        lote.forEach((l) => todos.push({ email: l.email, event_id: l.eventId ?? undefined, status: 'erro', enviado: false, erro: m }));
      } else todos.push(...(data as { resultados: Resultado[] }).resultados);
    }
    setImportando('');
    setResultados(todos);
    setLinhas(null);
    // distâncias criadas pela coluna KM passam a valer nas próximas importações
    if (todos.some((r) => r.distancia_criada)) q.refresh();
    setColado('');
  }

  const nomeCorrida = (id?: string | null) => corridas.find((c) => c.id === id)?.name ?? '';

  // ------------------------------------------------ resultado da importação
  if (resultados) {
    const criados = resultados.filter((r) => r.status === 'criado');
    const jaTinham = resultados.filter((r) => r.status === 'ja_tinha_conta');
    const jaNaCorrida = resultados.filter((r) => r.status === 'ja_na_corrida');
    const comAtualizacao = resultados.filter((r) => r.status !== 'erro' && r.atualizados?.length);
    const corridaDe = (id?: string) => corridas.find((c) => c.id === id);
    const paraWhats: PessoaBoasVindas[] = resultados
      .filter((r) => r.status !== 'erro' && r.event_id)
      .map((r) => ({
        chave: `${r.email}|${r.event_id}`,
        event_id: r.event_id!,
        corrida: corridaDe(r.event_id)?.name ?? '',
        data: corridaDe(r.event_id)?.event_date ?? null,
        nome: r.nome ?? null,
        email: r.email,
        telefone: r.telefone ?? null,
        distancia: r.distancia ?? null,
        pendente: r.inscricao === 'pendente' || r.status === 'criado',
      }));
    const erros = resultados.filter((r) => r.status === 'erro');
    const semEmail = resultados.filter((r) => r.status !== 'erro' && !r.enviado);
    const criadas = [...new Set(resultados.filter((r) => r.distancia_criada).map((r) => `${nomeCorrida(r.event_id)}: ${r.distancia_criada}`))];
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Importar corredores" />
        <Card animated={false} style={{ borderColor: colors.success }}>
          <Text style={[font.h3, { color: colors.text, marginBottom: 6 }]}>{t('Importação concluída')}</Text>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('{n} associados à corrida', { n: criados.length + jaTinham.length })}</Text>
          {jaNaCorrida.length ? <Muted>{t('{n} já estavam nesta corrida: dados atualizados, sem e-mail repetido.', { n: jaNaCorrida.length })}</Muted> : null}
          <Muted>{t('{n} e-mails de boas-vindas enviados.', { n: resultados.filter((r) => r.status !== 'erro' && r.enviado).length })}</Muted>
          {criados.length ? <Muted>{t('{n} logins novos: o e-mail de boas-vindas leva o acesso e a senha provisória.', { n: criados.length })}</Muted> : null}
          {jaTinham.length ? <Muted>{t('{n} já tinham login: receberam o e-mail de boas-vindas e continuam com a senha deles.', { n: jaTinham.length })}</Muted> : null}
          {criadas.length ? <Muted>{t('Distâncias criadas pela coluna KM: {d}', { d: criadas.join(' · ') })}</Muted> : null}
          {comAtualizacao.length ? <Muted>{t('{n} cadastros atualizados com dados novos da planilha.', { n: comAtualizacao.length })}</Muted> : null}
          {erros.length ? <Muted style={{ color: colors.danger }}>{t('{n} com erro (veja abaixo).', { n: erros.length })}</Muted> : null}
          <Muted style={{ fontSize: 10, marginTop: 8 }}>No primeiro login o app pede para a pessoa criar a própria senha. A corrida já aparece para ela.</Muted>
        </Card>

        {paraWhats.length ? (
          <GradientButton title={t('Enviar boas-vindas pelo WhatsApp ({n})', { n: paraWhats.length })} icon="logo-whatsapp" variant="ghost" onPress={() => setWhats(true)} style={{ marginBottom: 12 }} />
        ) : null}
        <BoasVindasWhatsApp visible={whats} pessoas={paraWhats} onClose={() => setWhats(false)} />

        {comAtualizacao.length ? (
          <Card animated={false}>
            <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 4 }}>{t('Já estavam na base')}</Text>
            {comAtualizacao.map((r) => (
              <View key={`${r.email}${r.event_id}`} style={{ paddingVertical: 4 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{r.nome || r.email}</Text>
                <Muted style={{ fontSize: 10 }}>{t('Atualizado: {c}', { c: (r.atualizados ?? []).map((a) => t(a)).join(', ') })}</Muted>
              </View>
            ))}
          </Card>
        ) : null}

        {semEmail.filter((r) => r.status !== 'ja_na_corrida').length ? (
          <Card animated={false} style={{ borderColor: colors.warning }}>
            <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 4 }}>{t('E-mail não enviado')}</Text>
            <Muted style={{ fontSize: 10, marginBottom: 8 }}>O acesso foi criado, mas o e-mail falhou. Passe a senha provisória para a pessoa.</Muted>
            {semEmail.filter((r) => r.status !== 'ja_na_corrida').map((r) => (
              <View key={`${r.email}${r.event_id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{r.email}</Text>
                  <Muted style={{ fontSize: 10 }}>{r.senha ? `${t('Senha provisória')}: ${r.senha}` : r.erro}</Muted>
                </View>
                {r.senha ? (
                  <Pressable hitSlop={8} onPress={() => Clipboard.setStringAsync(`${r.email}\n${r.senha}`)} accessibilityLabel={t('Copiar')}>
                    <Ionicons name="copy-outline" size={20} color={colors.primary} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}

        {erros.length ? (
          <Card animated={false} style={{ borderColor: colors.danger }}>
            <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 4 }}>{t('Não importados')}</Text>
            {erros.map((r, i) => (
              <View key={`${r.email}${i}`} style={{ paddingVertical: 5 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{r.email || '—'}</Text>
                <Muted style={{ fontSize: 10 }}>{[nomeCorrida(r.event_id), t(r.erro ?? '')].filter(Boolean).join(' · ')}</Muted>
              </View>
            ))}
          </Card>
        ) : null}

        <GradientButton title="Importar outra planilha" icon="cloud-upload-outline" onPress={() => setResultados(null)} />
      </Screen>
    );
  }

  // ------------------------------------------------ prévia
  if (linhas) {
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Conferir importação" />
        <Muted style={{ marginTop: -8, marginBottom: 12 }}>
          {[arquivo, t('{n} corredores', { n: linhas.length }), problemas.size ? t('{n} para corrigir', { n: problemas.size }) : ''].filter(Boolean).join(' · ')}
        </Muted>
        {linhas.map((l) => {
          const problema = problemas.get(l.chave);
          const ds = distanciasDe(l.eventId);
          const corrida = corridas.find((c) => c.id === l.eventId);
          return (
            <Card key={l.chave} animated={false} style={problema ? { borderColor: colors.warning } : undefined}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{l.nome || '—'}</Text>
                  <Muted style={{ fontSize: 10 }} numberOfLines={1}>{[l.email, l.telefone, l.instagram && `@${l.instagram.replace(/^@+/, '')}`].filter(Boolean).join(' · ')}</Muted>
                </View>
                <Pressable hitSlop={8} onPress={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))} accessibilityLabel={t('Remover')}>
                  <Ionicons name="close-circle" size={22} color={colors.textDim} />
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {naBase && EMAIL_RE.test(l.email) ? (
                  !naBase.has(l.email) ? (
                    <Badge label={t('Novo: cria o acesso')} color={colors.success} />
                  ) : l.eventId && naBase.get(l.email)!.has(l.eventId) ? (
                    <Badge label={t('Já está nesta corrida: só atualiza')} color={colors.warning} />
                  ) : (
                    <Badge label={t('Já cadastrado: entra na corrida')} color={colors.cyan} />
                  )
                ) : null}
                {corrida ? <Badge label={corrida.name} color={colors.primary} /> : null}
                {ds.length === 1 && l.distanceId ? <Badge label={ds[0].label} color={colors.cyan} /> : null}
                {corrida && !l.distanceId && l.kmNovo ? <Badge label={t('{d} · distância nova', { d: rotuloKm(l.kmNovo) })} color={colors.success} /> : null}
              </View>
              {/* corrida que a planilha não casou: escolhe entre as corridas que você gerencia */}
              {!corrida ? (
                <View style={{ marginTop: 8 }}>
                  {l.corridaTexto ? <Muted style={{ fontSize: 10, marginBottom: 6 }}>{t('Na planilha: "{c}"', { c: l.corridaTexto })}</Muted> : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {corridas.map((c) => (
                      <Chip key={c.id} label={c.name} onPress={() => escolherCorrida(l, c.id)} />
                    ))}
                  </View>
                </View>
              ) : null}
              {/* distância: só as cadastradas nesta corrida */}
              {corrida && (ds.length > 1 || (ds.length && l.kmNovo)) ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                  {ds.map((d) => (
                    <Chip key={d.id} label={d.label} active={l.distanceId === d.id} onPress={() => mudar(l.chave, { distanceId: d.id })} />
                  ))}
                  {l.kmNovo ? <Chip label={t('Criar {d}', { d: rotuloKm(l.kmNovo) })} active={!l.distanceId} onPress={() => mudar(l.chave, { distanceId: null })} /> : null}
                </View>
              ) : null}
              {problema ? <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700', marginTop: 6 }}>{t(problema)}</Text> : null}
            </Card>
          );
        })}
        <GradientButton
          title={importando || t('Importar {n} corredores', { n: validas.length })}
          icon="cloud-upload-outline"
          loading={!!importando}
          disabled={!validas.length || !!importando}
          onPress={() =>
            Alert.alert(
              t('Importar {n} corredores?', { n: validas.length }),
              t('Quem é novo ganha o acesso (e-mail e senha provisória por e-mail) e entra na corrida. Quem já está na base tem os dados atualizados, entra na corrida e recebe as boas-vindas. Quem já estava na corrida só tem os dados atualizados.') +
                (problemas.size ? `\n\n${t('{n} linhas com pendência ficam de fora.', { n: problemas.size })}` : ''),
              [
                { text: t('Cancelar'), style: 'cancel' },
                { text: t('Importar'), onPress: importar },
              ],
            )
          }
        />
        <Pressable onPress={() => setLinhas(null)} style={{ alignSelf: 'center', padding: 14 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('Escolher outra planilha')}</Text>
        </Pressable>
      </Screen>
    );
  }

  // ------------------------------------------------ escolher a planilha
  const padrao = corridas.find((c) => c.id === corridaPadrao);

  /** Baixa a planilha modelo (.xlsx), já com a corrida escolhida na linha de exemplo. */
  async function baixarModelo() {
    try {
      const bytes = gerarModeloXlsx({ corrida: padrao?.name, km: padrao ? Number(distanciasDe(padrao.id)[0]?.distance_km) || undefined : undefined });
      const nome = 'modelo-importar-corredores.xlsx';
      const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }));
        const a = document.createElement('a');
        a.href = url;
        a.download = nome;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return;
      }
      const file = new File(Paths.cache, nome);
      if (file.exists) file.delete();
      file.create();
      file.write(bytes);
      await Sharing.shareAsync(file.uri, { mimeType: tipo, dialogTitle: t('Modelo da planilha'), UTI: 'org.openxmlformats.spreadsheetml.sheet' });
    } catch (e) {
      Alert.alert(t('Não deu para gerar o modelo'), e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Screen bottomInset={false}>
      <BackHeader title="Importar corredores" />
      <Muted style={{ marginTop: -8, marginBottom: 14 }}>
        Cada corredor da planilha ganha um login com senha provisória, fica associado à corrida e recebe um e-mail com o acesso. No primeiro login o app pede para criar a própria senha.
      </Muted>

      <Card animated={false}>
        <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 6 }}>{t('Colunas da planilha')}</Text>
        <Text style={{ color: colors.text, fontSize: 12 }}>
          <Text style={{ fontWeight: '800' }}>{t('Obrigatórias:')}</Text> {t('Nome · E-mail · Corrida')}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
          <Text style={{ fontWeight: '800' }}>{t('Opcionais:')}</Text> {t('Telefone · Instagram · KM')}
        </Text>
        <Muted style={{ fontSize: 10, marginTop: 6 }}>
          A 1ª linha é o cabeçalho. As opcionais podem ficar em branco ou nem existir na planilha. A corrida é pelo nome, igual ao cadastrado no app. Na coluna KM vai a distância em que a pessoa se inscreveu (ex.: 5, 10, 21): se a corrida já tem esses km, o corredor é vinculado a ela; se não tem, a importação cria essa distância na corrida e vincula o corredor.
        </Muted>
        {padrao ? <Muted style={{ fontSize: 10, marginTop: 6 }}>{t('Linhas sem corrida entram em: {c}', { c: padrao.name })}</Muted> : null}
        <GradientButton title="Baixar modelo da planilha (.xlsx)" icon="download-outline" variant="ghost" onPress={baixarModelo} style={{ marginTop: 12 }} />
        <Pressable onPress={() => Clipboard.setStringAsync(MODELO_CSV).then(() => Alert.alert(t('Modelo copiado'), t('Cole numa planilha nova (Excel ou Google Planilhas) e preencha uma linha por corredor.')))} style={{ marginTop: 10 }}>
          <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('Copiar modelo da planilha')}</Text>
        </Pressable>
      </Card>

      <GradientButton title={lendo ? 'Lendo a planilha…' : 'Escolher planilha (.xlsx ou .csv)'} icon="document-attach-outline" loading={lendo} disabled={lendo} onPress={escolherArquivo} style={{ marginBottom: 14 }} />

      <Card animated={false}>
        <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 6 }}>{t('Ou cole as linhas da planilha')}</Text>
        <Muted style={{ fontSize: 10, marginBottom: 8 }}>Selecione as células no Excel ou no Google Planilhas (com o cabeçalho), copie e cole aqui.</Muted>
        <TextInput
          value={colado}
          onChangeText={setColado}
          multiline
          placeholder={'Nome\tE-mail\tTelefone\tInstagram\tCorrida'}
          placeholderTextColor={colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ minHeight: 120, maxHeight: 260, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgElevated, color: colors.text, padding: 10, fontSize: 12, textAlignVertical: 'top' }}
        />
        <GradientButton small title="Conferir" icon="checkmark" disabled={!colado.trim()} onPress={() => { setArquivo(''); montar(lerTexto(colado)); }} style={{ marginTop: 10 }} />
      </Card>

      {corridas.some((c) => c.dias_desativar_importados != null) ? (
        <Muted style={{ fontSize: 10, marginTop: 4 }}>
          Corredores importados são desativados automaticamente depois da corrida, no prazo configurado em Personalizar corrida.
        </Muted>
      ) : null}
    </Screen>
  );
}
