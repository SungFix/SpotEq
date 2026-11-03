# SpotEq — Pulse EQ

Extensão gratuita e independente para **Brave** e navegadores baseados em Chromium que permite controlar o **Spotify Web** por um player flutuante e personalizar seu áudio com equalizador.

> **Versão:** 13.9.0 (beta). Projeto independente, não afiliado, patrocinado ou aprovado pelo Spotify nem pelo Brave.

## Recursos

- Player flutuante com capa, título, artista, play/pausa, anterior/próxima, tempo e volume sincronizado com o equalizador.
- Equalizador de 10 bandas, Bass Boost, agudos, pré-amplificador, balanço e limitador.
- Painéis expansíveis com rolagem invisível, tema grafite e perfis personalizáveis.
- Biblioteca, itens recentes e busca por músicas, álbuns e playlists disponibilizados no Spotify Web.
- Controles Play nos resultados, conforme compatibilidade da interface do Spotify.
- Fechamento automático da interface ao trocar de aba, sem interromper o áudio equalizado.
- Processamento de áudio local. Detecta automaticamente o Spotify e mostra o estado da conexão. Um clique no ícone da extensão **na aba Spotify** prepara a captura sem ligar os efeitos; depois é possível alterná-los em qualquer aba enquanto a conexão persistir.

## Instalação gratuita no Brave

1. Clique em **Code → Download ZIP** no GitHub e extraia o arquivo.
2. Abra `brave://extensions` no navegador.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta extraída `SpotEq-main`, onde está o arquivo `manifest.json`.
6. Deixe uma aba `https://open.spotify.com/` aberta e reproduzindo. A SpotEq a detecta automaticamente, sem pedir senha ou login extra.
7. **Uma vez por conexão:** estando na aba do Spotify, clique no ícone da extensão. O navegador autoriza a captura dessa aba e a SpotEq mantém a conexão preparada, **sem ativar os efeitos**.
8. Volte a qualquer site comum e abra a SpotEq pelo ícone. Pressione **ATIVAR** somente quando desejar. **DESATIVAR** deixa o áudio original passar sem encerrar a captura.
9. Se iniciar pelo painel em outra aba e ainda não houver autorização, use **IR AO SPOTIFY**, clique uma vez no ícone da extensão nessa aba e retorne. A partir daí, não precisa repetir enquanto a captura permanecer ativa.

Para atualizar sem perder os perfis locais, substitua os arquivos da pasta instalada e clique em **Recarregar** em `brave://extensions`. Se instalar outra cópia em vez de atualizar, as preferências podem ficar separadas.

## Volume compartilhado

Player e equalizador apresentam a mesma porcentagem. A opção **Volume geral** é compartilhada pelos dois. De **0 a 100%**, o ajuste controla o volume do Spotify Web, evitando atenuação dupla. De **101 a 300%**, o Spotify fica em 100% e o ganho adicional só é aplicado quando a captura e o equalizador estão ativos. Nesse caso, o controle do player fica **vermelho**, com trilho cheio e porcentagem real; pelo player só é possível diminuir até 100%, e para aumentar novamente é necessário usar o equalizador. Volume acima de 100% pode provocar distorção ou dano auditivo.

O visualizador de espectro mostra um aviso discreto enquanto o processamento está desligado, em vez de barras paradas.

## Como funciona o áudio

A captura de áudio usa `chrome.tabCapture` com um documento offscreen e processamento Web Audio. Por segurança, **o Brave exige um clique no ícone da extensão na aba do Spotify antes da primeira captura**. A extensão não tenta contornar essa proteção. Enquanto a captura estiver preparada, **Desativar** deixa o áudio passar sem efeitos e **Ativar** reaplica a equalização. **Desconectar** encerra a captura; fechar a aba do Spotify ou reiniciar a extensão pode exigir uma nova autorização.

**Privacidade:** o processamento acontece no navegador. Preferências, perfis e histórico local ficam em `chrome.storage.local`; não há servidor próprio, coleta de senhas ou tokens privados do Spotify. Consulte [PRIVACIDADE.md](PRIVACIDADE.md).

## Limitações e testes

- O projeto usa controles e elementos do site `open.spotify.com`, **não é uma integração oficial com a API do Spotify**. Mudanças no site podem afetar busca, biblioteca e reprodução.
- Os resultados de busca e a biblioteca refletem itens que a interface do Spotify Web disponibiliza; não garantem todo o catálogo ou histórico da conta.
- Há testes automatizados com Spotify simulado; a versão ainda precisa ser validada em sessões reais do Brave/Spotify antes de ser considerada estável.
- Elevar muito o volume e os graves pode provocar distorção e risco auditivo.

## Código e contribuição

O código está disponível neste repositório. Ainda não foi definida uma licença de redistribuição/modificação. Se você quiser contribuir, abra uma issue para relatar bugs e sugestões.

---

**SpotEq** é o nome do repositório; o nome exibido pela extensão é **Pulse EQ**.

## SpotEq 13.9 — conexão preparada

- Indicador no ícone do Spotify: `1×` para preparar a conexão, `OK` para conexão pronta sem efeitos e `EQ` para efeitos ligados.
- Identifica automaticamente a aba do Spotify e prioriza a aba cuja captura está ativa, mesmo com várias abas abertas.
- Mostra a orientação de primeira conexão no painel, sem precisar descobrir o erro clicando em Ativar.
- A captura permanece preparada após desativar os efeitos; uma nova autorização é necessária se a conexão terminar, se a aba for fechada ou se a extensão reiniciar.
