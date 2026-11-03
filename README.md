# SpotEq — Pulse EQ

Extensão gratuita e independente para **Brave** e navegadores baseados em Chromium que permite controlar o **Spotify Web** por um player flutuante e personalizar seu áudio com equalizador.

> **Versão:** 13.8.0 (beta). Projeto independente, não afiliado, patrocinado ou aprovado pelo Spotify nem pelo Brave.

## Recursos

- Player flutuante com capa, título, artista, play/pausa, anterior/próxima, tempo e volume sincronizado com o equalizador.
- Equalizador de 10 bandas, Bass Boost, agudos, pré-amplificador, balanço e limitador.
- Painéis expansíveis com rolagem invisível, tema grafite e perfis personalizáveis.
- Biblioteca, itens recentes e busca por músicas, álbuns e playlists disponibilizados no Spotify Web.
- Controles Play nos resultados, conforme compatibilidade da interface do Spotify.
- Fechamento automático da interface ao trocar de aba, sem interromper o áudio equalizado.
- Processamento de áudio local. Após uma autorização inicial na aba Spotify, é possível alternar efeitos ligados/desligados sem pedir nova captura enquanto a conexão persistir.

## Instalação gratuita no Brave

1. Clique em **Code → Download ZIP** no GitHub e extraia o arquivo.
2. Abra `brave://extensions` no navegador.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta extraída `SpotEq-main`, onde está o arquivo `manifest.json`.
6. Abra `https://open.spotify.com/`, reproduza uma música e clique no ícone da extensão na aba do Spotify para preparar a captura.
7. Depois, use o player flutuante e abra o equalizador pelo botão correspondente.

Para atualizar sem perder os perfis locais, substitua os arquivos da pasta instalada e clique em **Recarregar** em `brave://extensions`. Se instalar outra cópia em vez de atualizar, as preferências podem ficar separadas.

## Volume compartilhado

Player e equalizador apresentam a mesma porcentagem. A opção **Volume geral** é compartilhada pelos dois. De **0 a 100%**, o ajuste controla o volume do Spotify Web, evitando atenuação dupla. De **101 a 300%**, o Spotify fica em 100% e o ganho adicional só é aplicado quando a captura e o equalizador estão ativos. Nesse caso, o controle do player fica **vermelho**, com trilho cheio e porcentagem real; pelo player só é possível diminuir até 100%, e para aumentar novamente é necessário usar o equalizador. Volume acima de 100% pode provocar distorção ou dano auditivo.

O visualizador de espectro mostra um aviso discreto enquanto o processamento está desligado, em vez de barras paradas.

## Como funciona o áudio

A captura de áudio usa `chrome.tabCapture` com um documento offscreen e processamento Web Audio. Por segurança, **o Brave exige a primeira invocação na aba do Spotify**. Enquanto a captura estiver preparada, **Desativar** deixa o áudio passar sem efeitos e **Ativar** reaplica a equalização. **Desconectar** encerra a captura; fechar a aba do Spotify ou reiniciar a extensão pode exigir uma nova autorização.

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
