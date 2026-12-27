# PinStudio

Monte vídeos no Windows com cortes nos picos da música. Importe arquivos do computador ou selecione vídeos autorizados no Pinterest pela extensão do Chrome. A edição e a exportação acontecem no computador.

[Manual ilustrado](docs/USO.md) · [Solução de problemas](docs/USO.md#solução-de-problemas) · [Arquitetura e desenvolvimento](docs/DESENVOLVIMENTO.md) · [Histórico](CHANGELOG.md)

## Executável para Windows

Abra `PinStudio.exe` na pasta do projeto. Ele inicia o editor em http://127.0.0.1:8765/ e abre o navegador padrão. Deixe a janela do servidor aberta enquanto edita. Para encerrar, pressione Ctrl+C nela.

O executável inclui a interface e o Python. Mantenha FFmpeg e FFprobe no PATH ou coloque os dois executáveis em `bin` ao lado do PinStudio. A biblioteca e as exportações ficam em `data`, ao lado do programa. Os projetos ficam no armazenamento local do navegador.

Para gerar o executável a partir do código, use Windows com Python 3.12 e Node.js com npm. No PowerShell, na raiz do repositório, execute primeiro `python -m pip install pyinstaller==6.22.3` e depois `.\Build-Windows.ps1`. O resultado é `PinStudio.exe`.

![Editor com quatro cortes, trilha de demonstração e áudio original desativado](docs/imagens/editor.png)

## Já instalou?

Abra **Iniciar.cmd**, mantenha o terminal aberto e acesse [o editor local](http://127.0.0.1:8765/) no Chrome. Importe os vídeos e escolha uma música. Confira a montagem, clique em **Exportar MP4** e espere aparecer **Resultado exportado**.

**Onde fica o vídeo?** O servidor grava o MP4 em `data/exports/` na pasta do projeto. **Salvar vídeo MP4** baixa outra cópia para a pasta escolhida no navegador.

## Primeira instalação no Windows

1. Baixe o projeto em **Code → Download ZIP** e extraia o arquivo. Ou clone o repositório com Git.
2. Instale [Python 3.14](https://www.python.org/downloads/windows/) com o comando `py`, [Node.js 24](https://nodejs.org/) com npm e [FFmpeg e FFprobe](https://ffmpeg.org/download.html) no PATH. O FFmpeg precisa incluir libx264 e AAC.
3. Na pasta que contém **Iniciar.cmd**, abra o PowerShell e execute os comandos abaixo. Se uma etapa falhar, resolva o erro antes de continuar.

```powershell
py -3.14 --version
node --version
npm.cmd --version
ffmpeg -version
ffprobe -version
cd frontend
npm.cmd ci --ignore-scripts
npm.cmd audit
npm.cmd run build
cd ..
.\Iniciar.cmd
```

4. Abra [http://127.0.0.1:8765/](http://127.0.0.1:8765/). Use esse endereço exato. O servidor valida o endereço recebido.
5. Para importar do Pinterest, siga a [instalação da extensão](docs/USO.md#extensão-do-chrome). Para editar arquivos locais, basta o editor.

## Atualização para a extensão 0.2.2

Espere a exportação terminar, feche as filas antigas e faça backup dos [dados do projeto](docs/USO.md#backup). Atualize o código, repita a instalação das dependências e a compilação se o frontend mudou. Reinicie o servidor. Em `chrome://extensions/`, recarregue o PinStudio e atualize a página do editor com **Ctrl + F5**. Confira a versão **0.2.2** no Chrome.

A conexão é automática. Não é preciso copiar tokens. Use apenas mídia que você tenha autorização para baixar e editar. A extensão trabalha com MP4 público identificado na página do Pin. A disponibilidade depende do formato e da página do Pinterest.
