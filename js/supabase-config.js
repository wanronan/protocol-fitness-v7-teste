// Protocol Fitness V7.2 - conexão pública com Supabase
window.PF_SUPABASE_CONFIG = {
  url: 'https://uwyzzqnihzcalijbcqjs.supabase.co',
  publishableKey: 'sb_publishable_atE8xdrJ6YAp5w1S02gkKg_P6BC9VIW'
};

window.PF_SUPABASE = window.supabase.createClient(
  window.PF_SUPABASE_CONFIG.url,
  window.PF_SUPABASE_CONFIG.publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);
