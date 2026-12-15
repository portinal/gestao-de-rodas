const json = (res, status, body) => res.status(status).json(body);

function storageUrl(base, path) {
  return `${base}/storage/v1/object/public/wheel-photos/${path.split('/').map(encodeURIComponent).join('/')}`;
}

async function adminForToken(base, anonKey, serviceKey, token) {
  const userResponse = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` }
  });
  if (!userResponse.ok) return null;
  const user = await userResponse.json();
  const adminResponse = await fetch(
    `${base}/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(user.id)}`,
    { headers: { apikey: serviceKey } }
  );
  if (!adminResponse.ok) throw new Error('Não foi possível validar o acesso da equipe.');
  const admins = await adminResponse.json();
  return admins.length ? user : null;
}

async function registerAndCheckDailyLimit(base, serviceKey, userId) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const url = new URL(`${base}/rest/v1/ai_match_requests`);
  url.searchParams.set('select', 'id');
  url.searchParams.set('user_id', `eq.${userId}`);
  url.searchParams.set('created_at', `gte.${start.toISOString()}`);

  const countResponse = await fetch(url, {
    method: 'HEAD',
    headers: {
      apikey: serviceKey,
      Prefer: 'count=exact'
    }
  });
  if (!countResponse.ok) throw new Error('Não foi possível verificar o limite diário da IA.');
  const currentCount = Number((countResponse.headers.get('content-range') || '/0').split('/').pop());
  const dailyLimit = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 20);
  if (currentCount >= dailyLimit) return false;

  const insertResponse = await fetch(`${base}/rest/v1/ai_match_requests`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ user_id: userId })
  });
  if (!insertResponse.ok) throw new Error('Não foi possível registrar esta análise.');
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });

  const base = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!base || !publishableKey || !serviceKey || !openAiKey) {
    return json(res, 503, { error: 'A análise por IA ainda não foi configurada.' });
  }

  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json(res, 401, { error: 'Entre com o acesso da equipe para analisar a foto.' });

  try {
    const user = await adminForToken(base, publishableKey, serviceKey, token);
    if (!user) return json(res, 403, { error: 'Esta função está disponível apenas para a equipe.' });

    const image = req.body?.imageData;
    if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
      return json(res, 400, { error: 'Envie uma foto JPG, PNG ou WebP.' });
    }
    if (image.length > 4_000_000) return json(res, 413, { error: 'A foto ficou grande demais. Tente uma imagem menor.' });

    const allowed = await registerAndCheckDailyLimit(base, serviceKey, user.id);
    if (!allowed) return json(res, 429, { error: 'O limite diário de análises por IA foi atingido. Use a busca manual ou tente amanhã.' });

    const filters = req.body?.filters || {};
    const stockResponse = await fetch(
      `${base}/rest/v1/wheels?select=id,name,brand_id,condition,pcd,pcd2,rim,width,offset,photo_path,brand:brands(name)&quantity=gt.0&photo_path=not.is.null&order=created_at.desc&limit=500`,
      { headers: { apikey: serviceKey } }
    );
    if (!stockResponse.ok) throw new Error('Não foi possível carregar as rodas disponíveis.');
    const inventory = await stockResponse.json();
    const query = String(filters.query || '').trim().toLocaleLowerCase('pt-BR');
    const wheels = inventory.filter(wheel => {
      const searchable = `${wheel.name} ${wheel.brand?.name || ''} ${wheel.pcd} ${wheel.pcd2 || ''} ${wheel.rim} ${wheel.width} ${wheel.offset} ${wheel.condition || ''}`.toLocaleLowerCase('pt-BR');
      return (!query || searchable.includes(query)) &&
        (!filters.brandId || wheel.brand_id === filters.brandId) &&
        (!filters.condition || wheel.condition === filters.condition) &&
        (!filters.pcd || wheel.pcd === filters.pcd || wheel.pcd2 === filters.pcd) &&
        (!filters.rim || wheel.rim === filters.rim) &&
        (!filters.width || wheel.width === filters.width) &&
        (!filters.offset || wheel.offset === filters.offset);
    }).slice(0,24);
    if (!wheels.length) return json(res, 200, { matches: [], message: 'Ainda não há fotos de rodas no estoque para comparar.' });

    const candidateText = wheels.map((wheel, index) =>
      `${index + 1}. id=${wheel.id}; marca=${wheel.brand?.name || 'não informada'}; nome=${wheel.name}; condição=${wheel.condition || 'não informada'}; furação=${wheel.pcd}${wheel.pcd2 ? ` e ${wheel.pcd2}` : ''}; aro=${wheel.rim}; tala=${wheel.width}; offset=${wheel.offset}`
    ).join('\n');
    const content = [
      {
        type: 'input_text',
        text: `Compare a foto de referência com as fotos das rodas do estoque que vêm depois dela. Use desenho dos raios, formato da face, cubo central e detalhes visuais; o nome e as medidas são apenas pistas. Devolva no máximo três opções, ordenadas por semelhança visual. Só use IDs desta lista e não invente identificadores. Se nenhuma parecer semelhante, devolva uma lista vazia. Não confirme venda nem altere estoque. Lista de candidatas:\n${candidateText}`
      },
      { type: 'input_image', image_url: image, detail: 'auto' },
      ...wheels.flatMap(wheel => [
        { type: 'input_text', text: `Foto candidata; ID ${wheel.id}; ${wheel.name}; ${wheel.pcd}${wheel.pcd2 ? ` e ${wheel.pcd2}` : ''}; aro ${wheel.rim}; tala ${wheel.width}; ET ${wheel.offset}.` },
        { type: 'input_image', image_url: storageUrl(base, wheel.photo_path), detail: 'auto' }
      ])
    ];

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        matches: {
          type: 'array',
          maxItems: 3,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string' },
              reason: { type: 'string' }
            },
            required: ['id', 'reason']
          }
        }
      },
      required: ['matches']
    };

    const aiResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openAiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_VISION_MODEL || 'gpt-5.4-mini',
        store: false,
        max_output_tokens: 600,
        input: [{ role: 'user', content }],
        text: { format: { type: 'json_schema', name: 'wheel_matches', strict: true, schema } }
      })
    });
    const result = await aiResponse.json();
    if (!aiResponse.ok) {
      console.error('OpenAI vision request failed:', result.error?.type || aiResponse.status);
      return json(res, 502, { error: 'A análise por IA falhou. Tente novamente ou use a busca manual.' });
    }
    const outputText = result.output?.flatMap(item => item.content || []).find(item => item.type === 'output_text')?.text;
    if (!outputText) throw new Error('A IA não retornou uma resposta reconhecível.');

    const parsed = JSON.parse(outputText);
    const allowedIds = new Set(wheels.map(wheel => wheel.id));
    const matches = (parsed.matches || [])
      .filter(match => allowedIds.has(match.id))
      .map(match => {
        const wheel = wheels.find(item => item.id === match.id);
        return {
          id: wheel.id,
          name: wheel.name,
          brand: wheel.brand?.name || '',
          pcd: wheel.pcd,
          pcd2: wheel.pcd2,
          condition: wheel.condition,
          rim: wheel.rim,
          width: wheel.width,
          offset: wheel.offset,
          photoUrl: storageUrl(base, wheel.photo_path),
          reason: String(match.reason || '').slice(0, 180)
        };
      });
    return json(res, 200, { matches, compared: wheels.length });
  } catch (error) {
    console.error('Wheel identification failed:', error.message);
    return json(res, 500, { error: 'Não foi possível analisar a foto agora. Tente novamente.' });
  }
}
