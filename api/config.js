export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido.' });

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return res.status(503).json({ error: 'O projeto ainda não foi configurado.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    supabaseUrl,
    publishableKey,
    aiEnabled: Boolean(process.env.OPENAI_API_KEY),
    socialLinks: {
      instagram: process.env.INSTAGRAM_URL || '',
      youtube: process.env.YOUTUBE_URL || '',
      whatsappNumber: (process.env.WHATSAPP_NUMBER || '5511991803261').replace(/\D/g, '')
    }
  });
}
