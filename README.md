# PinStudio

Editor local para Windows com montagem automática de vídeos nos picos da música. O projeto usa React, Python, FFmpeg e uma extensão Chrome Manifest V3. É possível editar arquivos locais sem a extensão.

## Instalação

Use Python 3.14 com o inicializador py, Node.js 24 com npm e [FFmpeg e FFprobe](https://ffmpeg.org/download.html) no PATH com libx264 e AAC. Na raiz do projeto, abra o PowerShell e execute

```powershell
cd frontend
npm.cmd ci --ignore-scripts
npm.cmd audit
npm.cmd run build
cd ..
.\Iniciar.cmd
```

Mantenha o terminal aberto. Acesse [o editor local](http://127.0.0.1:8765/) no Chrome. Para encerrar, espere a exportação terminar e pressione Ctrl+C. Nas próximas vezes, basta executar Iniciar.cmd.

## Importar do Pinterest

1. No Chrome, abra `chrome://extensions/`, ative o modo do desenvolvedor e use **Carregar sem compactação** na pasta **extension**.
2. Após uma atualização, reinicie o servidor, recarregue a extensão, feche filas antigas e atualize a aba do editor.
3. Escolha uma música e clique em **Abrir Pinterest**. Na extensão, ative a seleção nessa aba e clique nos Pins desejados.
4. Clique em **Concluir e abrir fila**, confira a lista e confirme que tem autorização para baixar e editar o conteúdo. Clique em **Importar selecionados** e aprove as permissões temporárias.
5. Deixe o editor aberto no mesmo perfil do Chrome. O pareamento acontece automaticamente, sem copiar códigos. Se a conexão falhar, atualize a aba do editor e tente novamente.

A extensão procura MP4 público diretamente associado ao Pin. Arquivos protegidos, streams HLS/DASH, resultados ambíguos e links expirados podem falhar. O layout do Pinterest pode mudar. Use somente conteúdo próprio ou autorizado.

## Montagem

Com a timeline vazia, a música e os vídeos disponíveis iniciam a montagem. A detecção usa variações de intensidade e intervalo mínimo de 0,5, 1 ou 2 segundos. Para refazer uma montagem existente, use **Sincronizar montagem**. A sincronização desativa o áudio original. Marque **Manter áudio original** para misturá-lo à música.

Revise os cortes na prévia, ajuste a ordem e selecione o formato. Clique em **Exportar MP4** e depois em **Salvar vídeo MP4**. A prévia pode diferir do arquivo final. Limites de 80 cortes, 10 minutos de montagem e 250 MB por importação. Clipes curtos podem ser reutilizados.

## Dados e segurança

Os projetos ficam no armazenamento local do navegador. Os arquivos importados e exportações ficam em data/ no computador. Faça backup antes de limpar esses dados. O servidor escuta apenas em 127.0.0.1. A aba local autenticada emite uma autorização de uso único por 30 segundos, vinculada ao ID da extensão. A sessão resultante só permite importar vídeo. Reiniciar o servidor invalida as credenciais. Não instale extensões não confiáveis com acesso ao editor.

## Testes

Com FFmpeg e FFprobe disponíveis no PATH, execute na raiz

```powershell
py -3.14 -I -X utf8 -m unittest discover -s tests -v
node --test tests/*.test.cjs tests/*.test.mjs
```

O teste opcional `node tests/browser-rhythm.mjs` usa Chrome instalado no caminho padrão do Windows e um perfil temporário separado.
