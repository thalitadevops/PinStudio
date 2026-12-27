# Histórico de versões

As versões abaixo acompanham o manifesto da extensão. O frontend tem versão própria no package.json.

## 0.2.2

- A fila procura a aba do editor local e pode abri-la quando estiver fechada.
- O pareamento solicita uma autorização em contexto isolado, sem depender de um script previamente carregado na página.
- A fila informa quando a conexão foi estabelecida e diferencia falhas de conexão e de autorização.
- Testes simulam a abertura do editor e o caminho do clique até o upload.
- Adicionados [manual ilustrado](docs/USO.md) e [guia técnico](docs/DESENVOLVIMENTO.md).

## 0.2.1

- Primeiro envio ao repositório público. Pareamento automático por autorização temporária, sem copiar tokens.
- Montagem por picos da trilha, prévia guiada pela música e silenciamento automático do som original.
- Leitura de links descritivos e metadados de vídeo vinculados ao Pin selecionado.

## 0.2.0

- Base local do editor para Windows com biblioteca, projetos, recorte manual e exportação MP4.
- Seleção e fila de Pins em extensão Chrome. Pareamento manual por token temporário.
