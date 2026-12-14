import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { cancelarSaudades } from '@/lib/saudades';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { t } from '@/i18n';

interface AuthCtx {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  /** Administrador: organiza as corridas e gerencia todo o conteúdo */
  isAdmin: boolean;
  /** Administrador geral fixo (mapl11@hotmail.com) */
  isAdminGeral: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string, phone?: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  /** aviso para mostrar na tela de login (conta desativada, e-mail não confirmado...) */
  authNotice: string | null;
  clearAuthNotice: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

/** Motivo da falha no login, para a tela mostrar a mensagem no campo certo */
export type LoginErrorCode = 'credenciais' | 'nao_confirmado' | 'limite' | 'rede' | 'outro';

export class LoginError extends Error {
  code: LoginErrorCode;
  constructor(code: LoginErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function loginErrorCode(msg: string): LoginErrorCode {
  if (/invalid login|invalid credentials/i.test(msg)) return 'credenciais';
  if (/email not confirmed/i.test(msg)) return 'nao_confirmado';
  if (/rate limit|too many|security purposes/i.test(msg)) return 'limite';
  if (/network|fetch|timeout|failed to/i.test(msg)) return 'rede';
  return 'outro';
}

interface MinhaConta {
  situacao: 'ok' | 'desativado' | 'nao_confirmado' | 'removido';
  usuario: Profile;
  admin: boolean;
  admin_geral: boolean;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [admin, setAdmin] = useState({ isAdmin: false, isAdminGeral: false });
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  /** Liga/cria o cadastro em corre_usuarios e carrega o papel (controle de acesso) */
  const loadAccount = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setAdmin({ isAdmin: false, isAdminGeral: false });
      return;
    }
    const meta = s.user.user_metadata ?? {};
    const { data, error } = await supabase.rpc('corre_minha_conta', {
      p_full_name: (meta.full_name as string) ?? null,
      p_phone: (meta.phone as string) ?? null,
    });
    if (error || !data) {
      setProfile(null);
      return;
    }
    const conta = data as MinhaConta;
    // os avisos aparecem na tela de login (funciona também no desktop, onde não há Alert)
    if (conta.situacao === 'nao_confirmado') {
      setAuthNotice(t('Abra o link que enviamos para o seu e-mail para ativar a conta e depois entre de novo.'));
      await supabase.auth.signOut();
      return;
    }
    // removido do Corre+: não volta sozinho; só com um cadastro novo ou se um admin cadastrar de novo
    if (conta.situacao === 'removido') {
      setAuthNotice(t('Seu acesso ao Corre+ foi removido. Para voltar, peça para a organização da corrida cadastrar você de novo.'));
      await supabase.auth.signOut();
      return;
    }
    if (conta.situacao === 'desativado') {
      setAuthNotice(t('Seu acesso ao Corre+ foi desativado. Fale com a organização.'));
      await supabase.auth.signOut();
      return;
    }
    setProfile(conta.usuario);
    setAdmin({ isAdmin: conta.admin, isAdminGeral: conta.admin_geral });
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadAccount(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      // fora do callback do Supabase (evita travar o cliente de auth)
      setTimeout(() => loadAccount(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadAccount]);

  const value: AuthCtx = {
    session,
    profile,
    loading,
    isAdmin: admin.isAdmin,
    isAdminGeral: admin.isAdminGeral,
    refreshProfile: () => loadAccount(session),
    async signIn(email, password) {
      setAuthNotice(null);
      let error: { message: string } | null = null;
      try {
        ({ error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
      } catch (e) {
        error = { message: (e as Error).message || 'network' };
      }
      if (error) {
        const code = loginErrorCode(error.message);
        const msg = code === 'rede' ? t('Sem conexão com a internet. Confira sua rede e tente de novo.') : translateAuthError(error.message);
        throw new LoginError(code, msg);
      }
    },
    authNotice,
    clearAuthNotice: () => setAuthNotice(null),
    async signUp(email, password, fullName, phone) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        // o link do e-mail confirma a conta e abre o app na tela de confirmação
        // app: 'Corre+' marca o login como do Corre+ (o cadastro fica só em corre_usuarios)
        options: { data: { full_name: fullName, phone, app: 'Corre+' }, emailRedirectTo: CONFIRM_REDIRECT },
      });
      if (error) throw new Error(translateAuthError(error.message));
      // com a confirmação ligada, um e-mail que já tem conta volta sem identidades
      if (data.user && data.user.identities?.length === 0) throw new Error(translateAuthError('already registered'));
      ultimoReenvio = Date.now(); // o cadastro já enviou o primeiro e-mail
      return { needsConfirmation: !data.session };
    },
    async signOut() {
      // quem saiu da conta não recebe as mensagens de saudades
      await cancelarSaudades();
      await supabase.auth.signOut();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Endereço para onde o link de confirmação leva (precisa estar em Auth → URL Configuration → Redirect URLs) */
export const CONFIRM_REDIRECT = 'streetrunning://email-confirmado';

/** quando foi pedido o último reenvio (cada reenvio gera um link novo e anula os anteriores) */
let ultimoReenvio = 0;

/** Reenvia o e-mail de confirmação do cadastro (no máximo um a cada 60 s) */
export async function resendConfirmation(email: string) {
  const espera = Math.ceil((ultimoReenvio + 60_000 - Date.now()) / 1000);
  if (espera > 0) throw new Error(t('Já enviamos um e-mail agora há pouco. Use o último que chegou ou aguarde {s} s para pedir outro.', { s: espera }));
  ultimoReenvio = Date.now();
  const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: CONFIRM_REDIRECT } });
  // o servidor de e-mail às vezes demora e a resposta volta com erro de tempo, mas o e-mail sai
  if (error && /timeout|deadline|504|fetch/i.test(error.message)) return;
  if (error) throw new Error(translateAuthError(error.message));
}

function translateAuthError(msg: string) {
  if (/invalid login/i.test(msg)) return t('E-mail ou senha incorretos');
  if (/already registered/i.test(msg)) return t('Este e-mail já possui cadastro no Corre+. Use "Entrar" ou "Esqueci minha senha".');
  if (/password should be/i.test(msg)) return t('A senha deve ter pelo menos 8 caracteres');
  if (/email not confirmed/i.test(msg)) return t('Confirme seu e-mail antes de entrar. Abra o link que enviamos (veja também o spam).');
  if (/too many/i.test(msg)) return t('Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.');
  if (/rate limit|security purposes/i.test(msg)) return t('Aguarde um minuto antes de pedir outro e-mail.');
  return msg;
}
