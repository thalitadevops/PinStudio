# Manual do PinStudio

[Instalação](../README.md) · [Extensão](#extensão-do-chrome) · [Exportação](#exportar-e-localizar-o-mp4) · [Ajuda](#solução-de-problemas)

As imagens mostram a interface com dados fictícios. Nenhum vídeo pessoal foi usado nas capturas.

## Primeira montagem com arquivos locais

1. Abra **Iniciar.cmd** e entre no [editor pelo Chrome](http://127.0.0.1:8765/). Mantenha o terminal aberto.
2. Clique em **＋ Projeto** para começar sem alterar uma montagem anterior. Dê um nome ao projeto no painel esquerdo.
3. Em **Biblioteca**, clique em **Importar vídeos**. Selecione um ou mais arquivos. Para o primeiro teste, experimente dois MP4 curtos.
4. Em **Cortes no ritmo**, escolha o intervalo e clique em **Importar música**. Use uma faixa com picos bem definidos. Para reutilizar um áudio já importado, escolha a faixa em **Trilha sonora**.
5. Com a timeline vazia, aguarde a análise automática. Se já houver cortes, clique em **Sincronizar montagem** e confira o pedido de substituição antes de confirmar.
6. Clique em **Prévia da montagem**. A trilha orienta a troca de cenas. Para ouvir apenas a música, deixe **Manter áudio original** desmarcado.

![À esquerda ficam a música e a biblioteca. À direita ficam o recorte e o formato. Na parte inferior ficam a timeline e o volume.](imagens/editor.png)

### Como escolher o ritmo

| Opção | Intervalo mínimo entre picos | Exemplo de uso |
| --- | ---: | --- |
| Rápido | 0,5 s | Sequências de ação |
| Normal | 1 s | Primeira montagem |
| Suave | 2 s | Cenas mais longas |

O intervalo orienta a escolha dos picos. Os cortes não ocorrem necessariamente em intervalos fixos. Um vídeo curto pode exigir uma troca adicional antes do próximo pico. A montagem alterna e reutiliza os vídeos para acompanhar a duração da música, até o limite de 80 trechos e 10 minutos.

**Escolha das fontes.** O lote integrado usa os vídeos recebidos da extensão. Ao sincronizar manualmente uma timeline com cortes, o editor usa os vídeos presentes nela. Com a timeline vazia, a sincronização pela biblioteca pode incluir mídias antigas. Para limitar a seleção, adicione os vídeos desejados à timeline antes de sincronizar. A sincronização gera novos intervalos a partir dos arquivos desses vídeos.

### Ajustar cortes à mão

Selecione um vídeo na biblioteca. Digite início e fim em segundos ou pause a prévia e clique em **Usar posição atual** no campo desejado. Clique em **Adicionar à timeline**. O trecho mínimo é de 0,1 segundo. Para alterar um trecho existente, clique no nome do corte e depois em **Salvar alterações**. Arraste os blocos ou use as setas para reordenar. O botão × remove o corte da timeline.

## Extensão do Chrome

1. Abra `chrome://extensions/` no perfil em que usa o editor. Ative **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
2. Selecione a pasta **extension** que contém o arquivo **manifest.json**. O seletor de pastas pode ocultar os arquivos. Clique em **Selecionar pasta**.
3. Fixe o PinStudio pelo menu de extensões. Atualize a página do editor com **Ctrl + F5**. Confira se aparece **Extensão detectada**.
4. Escolha a música e clique em **Abrir Pinterest**. Na nova aba, clique no ícone da extensão e em **Ativar seleção nesta aba**.
5. Clique nos cartões desejados. Um contorno roxo indica a seleção. Outro clique desmarca. Clique em **Concluir e abrir fila**.
6. Revise os Pins e remova os indesejados. Confirme que tem autorização e clique em **Importar selecionados**. Aceite as permissões temporárias necessárias para acessar a mídia.
7. Aguarde o status de cada item. A fila tenta abrir o editor se estiver fechado. Mantenha o servidor ligado e a aba original aberta para receber a montagem no mesmo projeto.

![Fila com dois Pins de exemplo, confirmação de autorização e botão Importar selecionados](imagens/fila.png)

O limite é de 50 Pins na fila. **Cancelar lote** interrompe as próximas etapas. Um envio que o servidor já recebeu pode terminar. A extensão não baixa HLS, DASH, vídeos protegidos ou mídia cuja associação ao Pin seja ambígua.

## Exportar e localizar o MP4

Escolha o formato à direita. Use **9:16** para vídeo vertical, **16:9** para horizontal ou **1:1** para quadrado. O editor preserva as proporções e pode preencher o espaço restante com barras pretas.

Clique em **Exportar MP4**. Aguarde o processamento e assista a **Resultado exportado** para conferir a sincronização e o volume finais.

| Arquivo | Onde encontrar |
| --- | --- |
| MP4 gerado pelo servidor | Na pasta que contém Iniciar.cmd, abra **data → exports**. Ordene por **Data de modificação**. O nome é um identificador automático. |
| Cópia do navegador | Clique em **Salvar vídeo MP4**. Use **Ctrl + J** no Chrome para localizar o download de `pinstudio.mp4`. |

Se você configurou `PINSTUDIO_DATA` ao iniciar diretamente o backend, a pasta **exports** fica nesse diretório. Para encerrar, espere o processamento terminar e pressione **Ctrl + C** no terminal.

## Backup

O editor salva até 30 projetos no armazenamento local do perfil do navegador, associado ao endereço do editor. Os vídeos são compartilhados pela biblioteca. Remover um projeto não apaga seus arquivos.

Antes de mudar de computador ou limpar o navegador, exporte as montagens que deseja conservar e copie a pasta **data** com o servidor parado. Essa cópia preserva mídia e exportações. Os cortes editáveis ficam no navegador e não são restaurados apenas copiando a pasta. Não envie dados pessoais para o repositório.

## Solução de problemas

| Sintoma | O que fazer |
| --- | --- |
| ERR_CONNECTION_REFUSED | Abra Iniciar.cmd e mantenha o terminal aberto. Confira o endereço 127.0.0.1 e a porta 8765. |
| O terminal pede a compilação da interface | Repita os comandos da [primeira instalação](../README.md#primeira-instalação-no-windows) na pasta correta. |
| A extensão não carrega | Extraia o ZIP e escolha a pasta extension. Confira se manifest.json está diretamente nela. |
| Modo direto ou clique sem resposta | Use o mesmo perfil do Chrome, recarregue a extensão, feche filas antigas e atualize o editor. |
| Servidor desatualizado ou conexão recusada | Confirme a versão 0.2.2 da extensão. Feche instâncias antigas, deixe apenas uma extensão ativa, reinicie o servidor e tente importar outra vez. |
| MP4 não localizado | Confira se é um Pin de vídeo público. Se tiver o arquivo autorizado no computador, use Importar vídeos. |
| Cortes ausentes ou som original audível | Verifique a trilha, tente um intervalo menor e clique em Sincronizar montagem. Confira a opção Manter áudio original e exporte de novo. |
| Armazenamento ou processamento ocupado | Aguarde a tarefa atual. Confira o espaço livre e faça backup antes de reorganizar arquivos. |

Ao relatar um erro, informe a versão, a etapa e a mensagem exibida. Oculte tokens, URLs assinadas e dados pessoais.
