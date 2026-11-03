# Privacidade — SpotEq / Pulse EQ

- **Áudio:** o Spotify Web é capturado e processado localmente com as APIs do navegador (`tabCapture` e Web Audio). A extensão não envia o conteúdo de áudio a um servidor próprio.
- **Spotify:** a extensão interage com o conteúdo de `https://open.spotify.com/` para identificar música, capa, artista, duração, buscar elementos visíveis e enviar comandos de reprodução. Não utiliza credenciais ou tokens privados do Spotify.
- **Dados locais:** configurações do equalizador, perfis e alguns itens recentes detectados ficam salvos localmente no armazenamento da extensão (`chrome.storage.local`).
- **Permissões:** `tabs`, `activeTab`, `tabCapture`, `offscreen`, `storage`, `scripting`, `sidePanel` e acesso à página do Spotify são utilizadas para o funcionamento descrito no README.
- **Compartilhamento:** o código não implementa serviço próprio de telemetria ou compartilhamento de dados. Requisições normais do Spotify Web continuam sujeitas às políticas do próprio serviço.
- **Remoção:** desinstalar a extensão remove o armazenamento local associado, conforme o comportamento do navegador.

Projeto independente e não oficial. Esta descrição corresponde à versão 13.7.0 e deve ser revisada após mudanças relevantes.
