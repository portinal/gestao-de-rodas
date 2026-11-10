# Prévia gratuita do RodaCerta

Esta versão serve para apresentar o fluxo da loja. Ela tem duas páginas no mesmo site:

- `index.html`: catálogo do cliente, com filtros combináveis, preço e foto ampliada.
- `gestao.html`: área de demonstração da equipe, com entrada por foto e medidas, comparação visual para sugerir uma roda na saída e histórico com restauração.

## O que esta demonstração faz

- A comparação visual roda no navegador usando TensorFlow.js e MobileNet. Não exige uma chave de API nem faz chamadas à API da OpenAI. Na primeira análise, o navegador baixa o modelo pela internet.
- A comparação sugere até três rodas visualmente semelhantes. A equipe confere e toca em **Dar saída**; a ferramenta não faz a baixa sozinha. O modelo é genérico e não foi treinado especificamente para rodas, então pode errar.
- As duas páginas compartilham dados pelo armazenamento local do navegador. Para demonstrar uma entrada aparecendo no catálogo, use o mesmo aparelho, navegador e endereço do site. Os dados não são compartilhados entre aparelhos e não viram um banco online.
- Cadastre poucas rodas de demonstração com fotos nítidas. Esta prévia usa armazenamento do navegador, que tem limite.

## Antes de mostrar na loja

**Não coloque dados reais de estoque nesta prévia.** O cadastro e o histórico ficam no navegador e não têm backup nem autenticação de usuário.

A página de gestão está em `/gestao.html`. Ela não tem login dentro do protótipo. Antes de divulgar o link, proteja esse caminho com Cloudflare Access ou apresente a tela de gestão apenas no aparelho que você controla. Esconder o endereço no menu do catálogo não é proteção de acesso.

## Publicar usando GitHub + Cloudflare Pages

Você precisa de contas gratuitas no [GitHub](https://github.com/signup) e no [Cloudflare](https://dash.cloudflare.com/sign-up). O GitHub guarda os arquivos; o Cloudflare Pages publica o site e cria um endereço `*.pages.dev`. Não é preciso domínio próprio nem chave da API OpenAI para esta prévia. Não publique pelo GitHub Pages: as regras do GitHub não permitem usá-lo como hospedagem gratuita de um site direcionado a uma loja ou negócio ([limites do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).

1. Descompacte `rodacerta-demo-gratuito.zip`.
2. No GitHub, crie um repositório chamado `rodacerta-demo`. Suba os arquivos `index.html`, `gestao.html` e `README.md` diretamente na raiz do repositório, sem colocar tudo dentro de uma subpasta.
3. No Cloudflare, abra **Workers & Pages → Create application → Pages → Import an existing Git repository**, conecte o GitHub e escolha `rodacerta-demo`.
4. Configure a publicação estática: branch `main`, sem preset/framework, comando de build vazio e diretório de saída `.`. A raiz precisa conter `index.html`; ela será a página do catálogo.
5. Publique. O Cloudflare mostrará um endereço como `rodacerta-demo.pages.dev`. Teste nele o catálogo e `https://rodacerta-demo.pages.dev/gestao.html`.
6. **Proteja a gestão antes de compartilhar o site.** No projeto Pages, use **Settings → General → Enable access policy**. Para incluir o endereço de produção `*.pages.dev` (não só links de prévia), siga os passos da [instrução oficial do Cloudflare](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain). No Access do projeto, aplique a proteção especificamente ao hostname do site e ao caminho `/gestao.html`; crie uma regra **Allow** para o e-mail de quem vai operar a gestão (por exemplo, código de acesso enviado por e-mail). Deixe a raiz do catálogo pública. O Access permite políticas em caminhos específicos e aplica a regra mais específica ao caminho protegido; veja [caminhos de aplicações do Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/). Antes da apresentação, confira em janela anônima que o catálogo abre e que `/gestao.html` pede autenticação.

O Cloudflare Pages documenta até 500 publicações por mês no plano Free; este site estático não precisa de servidor ou serviço de IA pago. Consulte os [limites atuais do Pages](https://developers.cloudflare.com/pages/platform/limits/) antes de usar.

## Roteiro de apresentação

1. Abra o catálogo e filtre primeiro por furação, depois acrescente aro ou tala para mostrar que os filtros se combinam.
2. Toque em uma roda para ampliar a foto e exibir o preço.
3. Na página de gestão, cadastre uma roda de teste com uma foto nítida e as medidas.
4. Volte ao catálogo no mesmo navegador para mostrar a roda cadastrada.
5. Em **Saída por foto**, fotografe essa mesma roda, toque em **Comparar foto com o estoque**, confira a sugestão e então toque em **Dar saída**.
6. Abra o histórico e mostre a opção de restaurar a saída.

Esta versão demonstra o fluxo. Para operar a loja de verdade será necessário substituir o armazenamento local por banco compartilhado, manter a gestão protegida por autenticação no servidor e preparar o reconhecimento para as rodas da loja.
