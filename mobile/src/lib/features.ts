import Constants from 'expo-constants';

/**
 * Lembrete de kit pelo WhatsApp: pronto, mas desligado até terminar a configuração na Meta
 * (número, modelo lembrete_kit aprovado, token e segredos no Supabase — veja o README).
 * Para ligar: app.json → expo.extra.whatsappKitAtivo = true e gerar uma nova versão.
 */
export const whatsappKitAtivo = Constants.expoConfig?.extra?.whatsappKitAtivo === true;
