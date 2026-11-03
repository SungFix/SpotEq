## 13.9.0 — conexão automática e autorização única por captura

- Reconhecimento automático do Spotify Web mesmo com outras abas abertas.
- Indicador de conexão na extensão (1× → OK → EQ); primeira autorização respeita o gesto exigido pelo Brave.
- Ao receber autorização, a captura fica pronta sem ligar o equalizador; Ativar/Desativar alternam efeitos sem recriar o stream.
- Prioriza a aba capturada quando há várias abas do Spotify; orientações mais claras quando a conexão não existe.
- Preservados o player, os controles de volume, a biblioteca e o equalizador.

# Histórico de versões

## 13.8.0 — Volume único e visualizador corrigido

- Player e equalizador usam a mesma porcentagem entre 0 e 300%, com sincronização durante o arraste do player.
- Acima de 100%, o player mostra barra vermelha cheia e o valor real.
- Abaixo de 100%, o Spotify controla o volume; acima disso, o processamento aplica somente o ganho extra, sem atenuação dupla.
- O espectro desligado agora mostra um aviso discreto, sem barras paradas.
