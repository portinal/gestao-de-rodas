# RodaCerta — preparação para publicar

> Este guia é para a versão de produção com banco e login, planejada para uma etapa futura. Para a demonstração gratuita escolhida agora, use [guia-demo-gratuito.md](guia-demo-gratuito.md) e [rodacerta-demo-gratuito.zip](rodacerta-demo-gratuito.zip).

## O que está preparado

- **Catálogo público** em `/`: filtros combináveis, preço de venda e foto ampliada ao tocar numa roda.
- **Gestão interna** em `/gestao.html`: login da equipe, cadastro com foto e preço, entradas, saídas, sugestões de identificação por IA e histórico com estorno.
- **Banco compartilhado**: o catálogo público recebe somente os dados destinados ao cliente. A quantidade exata, as entradas e o histórico ficam restritos à equipe autenticada.
- **Confirmação humana**: a IA sugere até três rodas entre as 24 mais recentes que tenham foto; ela não dá baixa sozinha.
- **Limite de uso**: a função da IA limita cada conta da equipe a 20 análises por dia por padrão. O valor pode ser ajustado com `AI_DAILY_LIMIT` na Vercel.

O código preparado está na pasta `live-site`. Ela contém as duas páginas, funções da Vercel, o esquema SQL do Supabase e os controles de autenticação. O arquivo `live-site/supabase/schema.sql` precisa ser executado no Supabase antes da primeira publicação.

## Prévia gratuita e custos de produção

Você escolheu uma prévia gratuita. Crie contas gratuitas na [Vercel](https://vercel.com/signup), no [Supabase](https://supabase.com/dashboard/sign-up) e, se ainda não tiver, no [GitHub](https://github.com/signup). A Vercel importa o código de um repositório GitHub. O endereço temporário será `*.vercel.app`; domínio próprio não é necessário. Deixe `OPENAI_API_KEY` sem configurar: a gestão mostra que a IA aguarda a chave, sem fazer chamadas cobradas. A assinatura ChatGPT não cobre a API.

Esta prévia é para avaliação interna: os termos da Vercel restringem o plano Hobby a uso pessoal e não comercial. O plano Supabase Free pode pausar projetos inativos depois de uma semana. Não use esse arranjo como site comercial permanente. [Termos do Vercel Hobby](https://vercel.com/legal/terms), [preços e comportamento do plano Supabase Free](https://supabase.com/pricing).

Para uma loja em funcionamento, estime **US$ 20/mês da Vercel Pro + a partir de US$ 25/mês do Supabase Pro**, cerca de **US$ 45/mês antes de impostos e uso da IA**. A página de preços da Vercel informa US$ 20/mês para Pro; o Supabase Pro custa a partir de US$ 25/mês. [Preços da Vercel](https://vercel.com/pricing), [preços do Supabase](https://supabase.com/pricing).

A API da OpenAI é cobrada separadamente da assinatura ChatGPT. O custo varia conforme as fotos e o modelo; imagens são contabilizadas como tokens de entrada. Consulte [cobrança da API separada do ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform), [preços atuais da API](https://developers.openai.com/api/docs/pricing) e [estimador de custo de imagens](https://developers.openai.com/api/docs/guides/image-cost-calculator).

## O que falta para ligar as contas

1. Criar uma conta Supabase e um projeto. No SQL Editor, executar `live-site/supabase/schema.sql`.
2. Criar o primeiro usuário da equipe em **Authentication → Users** e, no SQL Editor, autorizá-lo como administrador:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'EMAIL_DA_EQUIPE';
   ```

3. Manter o cadastro público de usuários desativado no Supabase. Só usuários adicionados pela loja devem entrar na gestão.
4. Criar a conta da API OpenAI e adicionar uma forma de pagamento. A assinatura ChatGPT não inclui uso da API. **Não envie chaves nem senhas neste chat.**
5. Criar um repositório **privado** no GitHub, enviar para ele o conteúdo de `rodacerta-live-site.zip` e importá-lo em **Vercel → Add New Project**. Use a raiz do repositório como diretório do projeto. Em seguida, adicione estas variáveis em **Project Settings → Environment Variables**. Para a prévia, configure primeiro só Supabase; adicione as variáveis OpenAI quando decidir ativar a IA:

   | Variável | Valor |
   |---|---|
   | `SUPABASE_URL` | URL do projeto Supabase |
   | `SUPABASE_PUBLISHABLE_KEY` | Chave publicável do Supabase |
   | `SUPABASE_SECRET_KEY` | Chave secreta do Supabase; somente na Vercel |
   | `OPENAI_API_KEY` | Chave da API OpenAI; somente na Vercel (opcional na prévia) |
   | `OPENAI_VISION_MODEL` | `gpt-5.4-mini` (opcional; só quando ativar a IA) |
   | `AI_DAILY_LIMIT` | `20` (opcional; só quando ativar a IA) |

6. Fazer uma publicação de prévia e confirmar o login, o cadastro com foto, o catálogo e a saída por foto. Depois, ativar a publicação principal. O endereço inicial será fornecido pela Vercel; domínio próprio é opcional.

As chaves `SUPABASE_SECRET_KEY` e `OPENAI_API_KEY` nunca devem ir para o navegador, para o GitHub ou para mensagens. A chave publicável do Supabase pode estar no navegador; as políticas do banco limitam o que ela pode ler.

## Preparação necessária das fotos

Para a identificação visual funcionar bem, cada roda do estoque precisa ter ao menos uma foto clara, de frente, com fundo simples. Fotos do cadastro são usadas como referência; a IA compara a foto de saída com as rodas que têm imagem e apresenta opções para a pessoa confirmar.
