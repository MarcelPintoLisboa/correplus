import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';
import type { RaceEvent, Registration } from '@/lib/types';
import { colors } from '@/theme';

import { useAuth } from './AuthProvider';

const STORAGE_KEY = 'active-event-id';

interface EventCtx {
  registrations: Registration[];
  active: Registration | null;
  event: RaceEvent | null;
  accent: string;
  accent2: string;
  loading: boolean;
  /**
   * O corredor ainda não respondeu a anamnese da corrida ativa: as funcionalidades do corredor
   * ficam travadas até ele responder (o Início mostra a anamnese em destaque).
   */
  anamnesePendente: boolean;
  setActiveEventId: (id: string) => void;
  reload: () => Promise<void>;
}

const Ctx = createContext<EventCtx | null>(null);

/** Mantém as inscrições do usuário e a corrida "ativa" (tema do app segue a corrida) */
export function EventProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** corridas em que a pessoa já respondeu a anamnese (null = não deu para consultar: não trava nada) */
  const [comAnamnese, setComAnamnese] = useState<Set<string> | null>(null);

  const reload = useCallback(async () => {
    await Promise.resolve(); // evita setState síncrono dentro do effect
    if (!session) {
      setRegistrations([]);
      setLoading(false);
      return;
    }
    const [{ data }, liberadas, anamneses] = await Promise.all([
      supabase
        .from('corre_registrations')
        .select('*, event:corre_events(*), distance:corre_event_distances(*)')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false }),
      supabase.rpc('corre_minhas_corridas_liberadas'),
      supabase.from('corre_anamneses').select('event_id').eq('user_id', session.user.id),
    ]);
    setComAnamnese(anamneses.error ? null : new Set(((anamneses.data ?? []) as { event_id: string }[]).map((a) => a.event_id)));
    // só as corridas liberadas para o corredor (cadastro ativo, inscrito e corrida aberta):
    // as demais ficam fechadas para ele, inclusive a anamnese. Sem a migração 026, mostra todas.
    const ok = liberadas.error ? null : new Set((liberadas.data ?? []) as string[]);
    const regs = ((data ?? []) as Registration[]).filter((r) => r.event && (!ok || ok.has(r.event_id)));
    setRegistrations(regs);
    let stored: string | null = null;
    try {
      stored = await AsyncStorage.getItem(STORAGE_KEY);
    } catch {}
    const upcoming = [...regs].sort(
      (a, b) => new Date(a.event!.event_date).getTime() - new Date(b.event!.event_date).getTime(),
    );
    const next = upcoming.find((r) => new Date(r.event!.event_date) > new Date()) ?? upcoming[0];
    setActiveId(regs.some((r) => r.event_id === stored) ? stored : (next?.event_id ?? null));
    setLoading(false);
  }, [session]);

  useEffect(() => {
    // busca de dados quando a sessão muda: setState só ocorre após o await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  // a corrida fecha X horas após a largada: recarrega ao voltar para o app e no minuto exato do fechamento
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') reload();
    });
    return () => sub.remove();
  }, [reload]);
  useEffect(() => {
    const now = Date.now();
    const closes = registrations
      .map((r) => (r.event?.acesso_horas_apos ? new Date(r.event.event_date).getTime() + r.event.acesso_horas_apos * 3600_000 : NaN))
      .filter((t) => t > now);
    if (!closes.length) return;
    const wait = Math.min(Math.min(...closes) - now + 5_000, 2 ** 31 - 1);
    const timer = setTimeout(() => reload(), wait);
    return () => clearTimeout(timer);
  }, [registrations, reload]);

  const value = useMemo<EventCtx>(() => {
    const active = registrations.find((r) => r.event_id === activeId) ?? null;
    return {
      registrations,
      active,
      event: active?.event ?? null,
      // destaque do app sempre no verde Corre+ (as cores da corrida não mudam mais a interface)
      accent: colors.primary,
      accent2: colors.secondary,
      loading,
      anamnesePendente: !!active && !!comAnamnese && !comAnamnese.has(active.event_id),
      setActiveEventId: (id) => {
        setActiveId(id);
        AsyncStorage.setItem(STORAGE_KEY, id).catch(() => {});
      },
      reload,
    };
  }, [registrations, activeId, loading, comAnamnese, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useActiveEvent() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useActiveEvent must be used inside EventProvider');
  return ctx;
}

/**
 * Corredor sem nenhuma corrida liberada (ainda não foi associado pelo admin): só tem o Início
 * (boas-vindas), o registro de treino e a Evolução. Admin e organizadores veem tudo.
 */
export function useSemCorrida() {
  const { isAdmin } = useAuth();
  const { registrations, loading } = useActiveEvent();
  return !isAdmin && !loading && registrations.length === 0;
}
