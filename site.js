window.RodaCerta = {
  async connect() {
    const response = await fetch('/api/config', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || 'Não foi possível carregar a configuração.');
    if (!window.supabase?.createClient) throw new Error('A biblioteca de conexão não carregou. Atualize a página.');
    window.RodaCerta.aiEnabled = Boolean(config.aiEnabled);
    window.RodaCerta.socialLinks = {
      instagram: config.socialLinks?.instagram || '',
      youtube: config.socialLinks?.youtube || '',
      whatsappNumber: config.socialLinks?.whatsappNumber || '5511991803261'
    };
    return window.supabase.createClient(config.supabaseUrl, config.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: window.sessionStorage
      }
    });
  },
  publicPhoto(client, path) {
    if (!path) return null;
    return client.storage.from('wheel-photos').getPublicUrl(path).data.publicUrl;
  },
  whatsappUrl(text, number = window.RodaCerta.socialLinks?.whatsappNumber) {
    const phone = String(number || '5511991803261').replace(/\D/g, '');
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  },
  escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));
  }
};
