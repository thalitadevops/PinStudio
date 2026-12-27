# Arquitetura e desenvolvimento

[Início](../README.md) · [Manual](USO.md) · [Histórico](../CHANGELOG.md)

## Componentes

```mermaid
flowchart TD
    P["Pinterest • Pin escolhido"] --> Q["Extensão Chrome • fila"]
    Q -->|MP4 autorizado| S["Servidor Python • 127.0.0.1:8765"]
    Q -->|IDs do lote| E["Editor React"]
    E <-->|API local| S
    E --> L["localStorage • projetos"]
    S --> F["FFprobe e FFmpeg"]
    F --> D["data • originais, prévias e MP4"]
```

| Caminho | Responsabilidade |
| --- | --- |
| [backend/studio.py](../backend/studio.py) | Servidor HTTP da biblioteca padrão Python, autenticação, armazenamento, validação, execução de FFmpeg e tarefas de exportação. |
| [frontend/src/main.jsx](../frontend/src/main.jsx) | Biblioteca, projetos, timeline, reprodução e envio da montagem. |
| [frontend/src/Rhythm.jsx](../frontend/src/Rhythm.jsx) e [ritmo.mjs](../frontend/src/ritmo.mjs) | Recepção do lote, análise da trilha e geração de cortes. |
| [frontend/src/project.mjs](../frontend/src/project.mjs) | Validação dos projetos salvos na chave local pinstudio-v02-projects. |
| [extension/worker.js](../extension/worker.js) e [select.js](../extension/select.js) | Seleção, fila na sessão do Chrome e associação da aba ao editor. |
| [extension/core.js](../extension/core.js) e [queue.js](../extension/queue.js) | Validação de URLs, identificação de MP4, pareamento e upload. |
| [extension/editor.js](../extension/editor.js) | Integração do botão do editor e entrega dos IDs importados. |

## Fluxo e segurança

1. O servidor escuta somente em 127.0.0.1. Em cada execução gera credenciais separadas para a interface e a extensão. Verifica Host, Origin e contexto da solicitação conforme a rota.
2. Ao importar, a fila solicita permissões temporárias e procura a página do editor. Se necessário, abre a página local. A função issueTicket roda no contexto isolado da extensão e verifica a origem e o caminho antes de solicitar uma autorização.
3. A autorização vale por 30 segundos, serve uma vez e está vinculada ao ID da extensão. Uma nova emissão substitui a anterior. A fila troca a autorização pela sessão de importação. O token da interface fica na aba local. O servidor aceita uma origem de extensão por execução.
4. A fila consulta cada Pin em aba temporária. A URL de mídia precisa usar HTTPS no domínio pinimg.com ou em subdomínio válido. O download não envia cookies e recusa redirecionamentos. A fila tenta liberar as permissões ao terminar.
5. O servidor verifica os arquivos com FFprobe, preserva os originais, deduplica por SHA-256 e prepara prévias. A interface recebe IDs de mídia e também atualiza a biblioteca periodicamente.

O isolamento pressupõe um computador e um perfil de navegador confiáveis. Evite expor a porta na rede, registrar cabeçalhos de autenticação ou compartilhar o diretório de dados.

## API local

As rotas autenticadas usam o cabeçalho `X-PinStudio-Token`. A sessão da extensão só autoriza a importação de vídeo.

| Método e rota | Resultado |
| --- | --- |
| GET /api/session | Sessão da interface em contexto de mesma origem. |
| POST /api/pair-ticket | A interface informa X-PinStudio-Extension e recebe uma autorização descartável. |
| POST /api/pair | A extensão envia a autorização e recebe a sessão de importação. |
| GET /api/assets | Lista de mídias da biblioteca. |
| POST /api/import?kind=video ou audio | Corpo binário e nome codificado em X-Filename. Retorna metadados da mídia. |
| POST /api/render | Projeto em JSON. Retorna HTTP 202 e job_id. |
| GET /api/jobs/{id} | Progresso, erro ou resultado da exportação. |
| GET /media/{id} | Prévia de áudio ou vídeo, com suporte a Range. |
| GET /preview-output/{id}.mp4 e /output/{id}.mp4 | Reprodução e download do resultado. |

O projeto enviado contém `clips` com `asset_id`, `start_ms` e `end_ms`, além de `format`, `soundtrack`, `original_audio` e `music_volume` de 0 a 100. Os formatos aceitos são vertical, vertical720, horizontal e square.

## Ritmo e renderização

A Web Audio API decodifica a trilha a 8 kHz. O detector mede energia RMS em janelas de 10 ms e compara máximos locais com uma média móvel. Prioriza até 79 picos respeitando o intervalo escolhido. É uma estimativa de intensidade, sem garantia de identificar cada batida. A prévia usa a posição da música como relógio.

O backend arredonda a duração acumulada para quadros a 30 fps. Renderiza os trechos, concatena vídeo e monta áudio PCM estéreo a 48 kHz. Quando o som original está desativado, os trechos recebem silêncio antes da mixagem com a trilha. A saída é MP4 com H.264 e AAC.

| Limite | Valor |
| --- | --- |
| Arquivo importado | 250 MiB e até 30 minutos |
| Montagem e música para análise automática | Até 10 minutos |
| Projeto | Até 80 cortes, mínimo de 100 ms por corte |
| Armazenamento gerenciado | 12 GiB com reserva de 512 MiB livres no disco |
| Processamento | Uma importação ou renderização por vez |

O diretório de dados contém sources (originais), assets (metadados e prévias), temp (processamento) e exports (MP4 finais). Para isolar testes manuais, defina PINSTUDIO_DATA no processo e execute diretamente o backend. Iniciar.cmd define seu próprio diretório data.

## Ambiente de desenvolvimento

Siga a [instalação](../README.md#primeira-instalação-no-windows) para instalar dependências. O servidor Python entrega a compilação em frontend/dist. Após editar React, execute na raiz

```powershell
npm.cmd --prefix frontend run build
```

Atualize a aba do editor. Alterações Python exigem reiniciar o servidor. Alterações da extensão exigem recarregá-la no Chrome e reabrir a fila.

## Verificação antes de publicar

Execute na raiz com FFmpeg e FFprobe no PATH.

```powershell
py -3.14 -I -X utf8 -m unittest discover -s tests -v
node --test tests/*.test.cjs tests/*.test.mjs
npm.cmd --prefix frontend audit
npm.cmd --prefix frontend run build
node tests/browser-rhythm.mjs
```

- Python testa importação, preservação de arquivos, limites, pareamento, isolamento, exportação, duração e áudio com mídia sintética.
- Node testa URLs, associação ao Pin, projetos, picos e fluxo de importação com APIs simuladas.
- O teste de navegador requer Chrome em seu caminho padrão no Windows. Usa perfil temporário, servidor em loopback e dados de demonstração para conferir a timeline e o silenciamento.
- Para validar a extensão real, use um Pin próprio ou autorizado. Teste com a aba do editor aberta e fechada, confira se o vídeo correto aparece na biblioteca, reproduza o resultado e verifique a pasta exports. A simulação não comprova compatibilidade com o site ao vivo.

Antes de enviar alterações, confira `git status --short` e `git diff --cached`. Mantenha mídias, diagnósticos, tokens e binários fora do Git.
