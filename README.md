# PDF Marcacoes

[Português](#instalação) · [English](#installation) · [Contribuir / Contributing](CONTRIBUTING.md)

Marque trechos em cinco cores no leitor de PDF do Obsidian e reúna as citações em uma nota Markdown ao lado de cada livro. A nota acompanha a ordem das páginas ou a ordem que você escolher e inclui um link para a página de cada trecho.

**A tradução automática vem ligada.** Ao selecionar uma palavra, o leitor pode enviá-la ao Google para tradução. Veja [Tradução e privacidade](#tradução-e-privacidade) para ajustar essa preferência.

## Instalação

Em **Configurações → Plugins da comunidade**, procure [PDF Marcacoes](https://community.obsidian.md/plugins/pdf-marcacoes), instale e ative o plugin. Para instalar pelos arquivos de uma versão específica, siga a [instalação manual](#instalação-manual).

## Novidades da versão 3.0.1

- Ao iniciar, o leitor procura marcações e escrita à mão diretamente nas pastas de dados do plugin, reduzindo o trabalho em cofres grandes.
- A barra de ferramentas e a seleção de texto usam estilos compatíveis com mais versões do leitor. O painel volta ao tamanho normal ao fechar as seções ou mudar a seleção.
- A tradução automática de palavras continua ligada por padrão e respeita a preferência salva.
- O [guia de contribuição](CONTRIBUTING.md) explica como conferir a procedência dos arquivos distribuídos pelo GitHub.

## Recursos da versão 3.0.0

- Escreva sobre as páginas com mouse, caneta ou toque. O modo leve e a prévia para telas E Ink ajudam na escrita em dispositivos móveis.
- Adicione várias tags a uma citação ou ao PDF inteiro. O leitor sugere tags já usadas no cofre.
- Arraste uma citação pelos seis pontos em **Marcações salvas** para mudar a ordem no fichamento ou transferi-la entre seções e subseções.

As tags de arquivo são gravadas nos metadados dos PDFs compatíveis. A escrita à mão fica separada, dentro do cofre. O [guia de tradução e privacidade](#tradução-e-privacidade) explica quando uma seleção é enviada ao Google.

## Como usar

1. Abra um PDF com texto selecionável. No computador, selecione o trecho e escolha uma cor na barra flutuante ou pelo botão direito. No celular, pressione uma palavra, ajuste as alças e toque na cor.
2. A primeira marcação cria a nota **Nome do livro — Marcações.md** na pasta do PDF. Use **Abrir nota** para consultá-la. Escreva seus comentários na seção **Minhas anotações**. O plugin atualiza o bloco **Trechos marcados**.
3. Para trocar a cor ou excluir uma marcação, clique com o botão direito sobre o trecho no computador ou dê um toque curto no celular. Em **Marcações salvas** também é possível remover um trecho ou recuperar a nota.

No computador, **Automático** aplica a cor atual ao selecionar texto. O número de página do link corresponde à página do arquivo PDF. Digitalizações precisam de uma camada de texto, como a produzida por OCR.

Os botões do leitor usam ícones. Passe o mouse sobre eles para ver o nome da ação. Na faixa da seleção, os ícones após as cinco cores são **Copiar**, **Seção** e **Traduzir**. Em telas estreitas, deslize a faixa para acessar as ações.

## Tags do PDF

Abra o PDF e toque no ícone de etiqueta **Tags do PDF** na barra do leitor, ou use o comando **Editar tags do PDF atual**. Escolha sugestões do cofre ou digite várias tags, por exemplo `#grego #assunto/sintaxe`. Toque no **×** para retirar uma tag e em **Salvar** para confirmar. Funciona também com digitalizações sem OCR. A edição vale só para o arquivo e dispensa a criação de marcações e fichamentos.

As tags aparecem na aba **Tags** do **Painel do Cofre**. Em PDFs protegidos, assinados ou com metadados inacessíveis, o plugin registra as tags em `Sistema/Marcações de PDF/Tags dos PDFs.json` e preserva o PDF original.

## Escrita à mão

Toque no ícone de pena **Escrever à mão** para desenhar com o mouse, a mesa digitalizadora ou a caneta do tablet. A espessura responde à pressão quando o dispositivo envia essa informação. Escolha **Caneta** ou **Marca-texto à mão livre** e toque na paleta para ajustar cor e espessura. A borracha remove o traço inteiro. Use as setas para desfazer e refazer.

Por padrão, o dedo desliza a página. Ative **Escrever com o dedo** para desenhar por toque ou com uma caneta que o aparelho reconhece como dedo. Toque em **Concluir escrita** para voltar à seleção de texto.

Em **Escrever à mão → Cor e espessura**, o **Modo leve neste dispositivo** mostra só os novos segmentos enquanto a caneta se move. Vem ativo no Android. Em leitores de tinta eletrônica, experimente **Prévia para tela E Ink** para exibir o traço em pequenos segmentos vetoriais. Cada aparelho guarda sua preferência. Ao levantar a caneta, os dois modos usam os mesmos pontos e níveis de pressão para salvar o traço.

Com o modo leve ativo, **Antecipação da caneta** estima a posição da ponta durante a escrita. Comece com **Moderada**. Se a tinta ainda ficar atrás da ponta, experimente **Maior**. Use **Desligada** se preferir ver só o movimento registrado. A estimativa desaparece quando a caneta para e fica fora do traço salvo.

Cada página com escrita usa um arquivo na pasta `Sistema/Marcações de PDF/Escrita`. Sincronize essa pasta, o PDF e o plugin para visualizar os traços nos outros aparelhos. A escrita é exibida pelo PDF Marcações sobre a página e fica fora do PDF original e do fichamento.

## Seções do fichamento

Selecione um trecho e abra **Seção** com o mouse ou por toque. Escolha o destino no seletor. Use **Nova seção** para criar um grupo principal ou escolha um grupo e use **Nova subseção**. **Renomear**, **Subir** e **Descer** atuam sobre a seção selecionada. As subseções acompanham a seção principal quando ela muda de posição. Toque em **Concluir** e escolha a cor. O leitor lembra o último destino escolhido para esse PDF.

Para mover uma citação já marcada, clique nela com o botão direito (toque curto no celular) e escolha **Alterar seção**. Na janela **Mover marcação**, os ícones abaixo do seletor permitem criar seções e subseções, renomear, reordenar e excluir o grupo selecionado. Essas ações atualizam os grupos imediatamente. Confirme no botão **Salvar** para atribuir a citação ao destino escolhido. No rodapé da mesma janela, **Excluir esta marcação** remove apenas a citação em edição do PDF e do fichamento. O painel **Marcações salvas** também permite mover cada citação pelo seletor ao lado dela. **Sem seção** deixa a citação fora dos grupos nomeados.

Ao clicar na lixeira de uma subseção, escolha entre excluir apenas aquela subseção e excluir a seção principal com todas as subseções. O diálogo mostra as marcações afetadas pela escolha antes da confirmação. A decisão inclui as subseções e pode mover as citações para outra seção, mantê-las em **Sem seção** no início dos trechos ou excluí-las do PDF e do fichamento. Ao remover a última marcação e a última seção, o fichamento automático vazio vai para a lixeira do cofre. Notas com comentários pessoais fora do bloco automático ou propriedades adicionais são preservadas.

No mesmo menu de edição, **Editar tags** sugere tags das notas do cofre e de outras marcações conforme você digita. Toque ou clique numa sugestão para adicioná-la, ou use as setas e **Enter**. Para criar uma tag, digite o nome e pressione **Enter** ou **+**. Você pode colar várias tags separadas por espaço, vírgula ou ponto e vírgula. Cada tag ganha um botão de remoção. Use **Salvar** para aplicar as mudanças à citação no painel e no fichamento.

As tags das marcações também são gravadas nos metadados do PDF, junto às palavras-chave existentes. Uma tag permanece no PDF enquanto estiver em pelo menos uma de suas marcações, a menos que você a retire em **Tags do PDF**. Isso preserva a tag da citação e do fichamento. Use **Atualizar tags do PDF atual** na paleta de comandos para gravar as tags de marcações anteriores. Ao abrir um PDF copiado de outro cofre, o leitor importa as tags que já foram gravadas no arquivo. PDFs protegidos ou assinados preservam as tags no fichamento e exibem um aviso sobre a gravação no arquivo.

As tags importadas de índices ficam no PDF mesmo depois que as tags das marcações mudam.

### Reordenar citações

Em **Marcações salvas**, arraste pelos seis pontos ao lado da cor. A linha indica onde a citação vai entrar. Solte sobre o título de uma seção ou subseção para colocá-la no início desse grupo, inclusive quando estiver vazio. Use **Sem seção** para deixar o trecho acima dos grupos. Aproxime a alça da borda superior ou inferior para rolar a lista. Use Esc para cancelar. Pelo teclado, foque a alça e use ↑ ou ↓.

Ao soltar, o fichamento é atualizado automaticamente. Novos trechos entram no fim dos grupos que você ordenou manualmente. Use **Restaurar ordem das páginas** no cabeçalho do grupo para voltar à ordenação automática. Se não houver seções, o ícone fica ao lado da contagem de marcações.

O fichamento usa `#` para seções e `##` para subseções, na ordem escolhida. Ao abrir ou atualizar o fichamento pelo plugin, as quebras simples das linhas do PDF são unidas em parágrafos. Linhas em branco continuam separando parágrafos.

## Armazenamento e sincronização

O plugin desenha as cores sobre as páginas do leitor. As posições e os trechos ficam em arquivos JSON na pasta `Sistema/Marcações de PDF/Dados` dentro do cofre. Para ler as marcações em outro aparelho, sincronize o PDF, a nota, essa pasta de dados e os arquivos do plugin. Ao mover ou renomear o PDF, faça isso pelo Obsidian para que o plugin possa atualizar os caminhos.

Para incluir a escrita à mão e as tags de PDFs protegidos, sincronize toda a pasta `Sistema/Marcações de PDF`, incluindo os arquivos JSON.

## Tradução e privacidade

**A tradução automática de palavras vem ligada na primeira instalação.** Ao selecionar uma palavra no PDF, mesmo que você pretenda apenas marcá-la, o plugin pode enviá-la a `translate.googleapis.com` para exibir a tradução em português. Ao tocar em **Traduzir**, o plugin consulta o Google com o texto da seleção, que pode ser uma palavra ou uma frase. As traduções recentes ficam em memória durante a sessão.

Para consultar o Google somente quando você tocar em **Traduzir**, desative **Traduzir palavras ao selecionar** nas configurações do **PDF Marcacoes** antes de começar a leitura. Marcar trechos, copiá-los e consultar as notas funciona offline.

O Google recebe o texto consultado. O PDF permanece no cofre durante a tradução. Para sugerir tags, o plugin consulta os metadados das notas Markdown e as tags das marcações localmente. **Copiar** grava o trecho selecionado na área de transferência. O plugin não lê o que você já havia copiado.

**No Android**, o Google pode limitar a consulta dentro do leitor já na primeira palavra. Se aparecer **Consulta no leitor em pausa**, toque em **Abrir no Google Tradutor** para consultar imediatamente o texto selecionado em `translate.google.com`. O tempo indicado na mensagem é a pausa do plugin antes de permitir outra tentativa no leitor. As marcações e a nota do PDF continuam disponíveis durante a pausa.

## Instalação manual

Em [Releases](https://github.com/LaylsondeAlbuquerque/pdf-marcacoes/releases), baixe os três anexos da mesma versão, `main.js`, `manifest.json` e `styles.css`. Coloque-os na pasta `.obsidian/plugins/pdf-marcacoes/` do cofre e habilite **PDF Marcacoes** em **Plugins da comunidade**. Ao atualizar, preserve o arquivo de preferências `data.json`.

## Desenvolvimento

Veja o [guia de contribuição](CONTRIBUTING.md) para relatar problemas, testar mudanças e conferir a procedência dos arquivos de distribuição.

As mudanças em desenvolvimento mantêm o número da versão atual. Atualize o manifesto e crie uma tag apenas quando a próxima versão estiver finalizada para publicação.

Execute `node --test test.js` para testar e `node build.js` para gerar os três arquivos de distribuição em `dist/`. Depois do build, abra `runtime-touch-test.html` no Chromium para executar o teste de interação. O código do leitor está em `main.js` e a lógica de notas e posições em `core.js`.

## Licença

Copyright © 2026 Laylson. Distribuído sob a GNU General Public License, versão 3 (GPL-3.0-only). Consulte o arquivo [LICENSE](LICENSE).

A distribuição inclui [@cantoo/pdf-lib 2.11.1](https://github.com/cantoo-scribe/pdf-lib), sob a [licença MIT](vendor/pdf-lib.LICENSE.md), para atualizar os metadados dos PDFs localmente.

---

## Installation

PDF Marcacoes adds five highlight colors, handwriting and linked Markdown notes to Obsidian’s PDF reader. The interface is in Portuguese. **Automatic word translation is on by default.** Selecting a word can send it to Google. See [Translation and privacy](#translation-and-privacy) before reading sensitive material.

1. In **Settings → Community plugins**, browse for [PDF Marcacoes](https://community.obsidian.md/plugins/pdf-marcacoes).
2. Select **Install**, then **Enable**. Open a PDF in the vault.

For manual installation, download `main.js`, `manifest.json` and `styles.css` from the same [release](https://github.com/LaylsondeAlbuquerque/pdf-marcacoes/releases). Put them in `.obsidian/plugins/pdf-marcacoes/` in your vault and enable the plugin. Keep your existing `data.json` when updating.

## Usage

1. **Highlight** a selection by choosing a color. On mobile, long-press a word and adjust the handles first. On desktop, **Automático** applies the current highlight color on selection. Scanned pages need a text layer for text selection.
2. **Open your notes** with **Abrir nota**. The first highlight creates a file named `Book — Marcações.md` beside the PDF. Add personal comments under **Minhas anotações**, outside the generated **Trechos marcados** block. Page links use the PDF page number.
3. **Edit a highlight** by right-clicking it on desktop or tapping it on mobile. Change its color, choose **Editar tags**, move it to another section or delete it.
4. **Organize quotes** with **Seção**. Create sections and subsections, then drag the six-dot handle in **Marcações salvas** to reorder quotes or move them between groups. Use ↑ or ↓ with the handle focused, or Esc to cancel a drag. **Restaurar ordem das páginas** restores page order.
5. **Tag a whole PDF** using **Tags do PDF**. This works on scans without creating a note. File tags and highlight tags can update PDF keywords locally. For protected or signed files, file tags are stored in the vault catalog.
6. **Write or draw** with **Escrever à mão** using a mouse or pen. Enable **Escrever com o dedo** for touch drawing. Use **Cor e espessura** to adjust the pen, light mode and E Ink preview. **Concluir escrita** returns to text selection.

### Storage and sync

Highlights and ink appear as overlays in the reader. Sync the PDF, its Markdown note, the plugin and the entire `Sistema/Marcações de PDF` folder, including JSON files. The folder contains highlights in `Dados`, handwriting in `Escrita` and the tag catalog in `Tags dos PDFs.json`. Move or rename PDFs through Obsidian to keep paths up to date.

### Translation and privacy

Automatic lookup sends a selected word to `translate.googleapis.com` for translation into Portuguese, even when you only intend to highlight it. Disable **Traduzir palavras ao selecionar** in plugin settings for manual lookup only. **Traduzir** sends the selected text, up to 1,200 characters. The PDF itself stays local during translation. Recent translations are cached in memory.

On Android, Google may limit requests even on the first lookup. During a pause, **Abrir no Google Tradutor** opens the selected text at `translate.google.com`. Highlighting, copying and note access work offline.

Tag suggestions use local Markdown metadata and highlight tags. **Copiar** writes the selection to the clipboard. The plugin does not read the clipboard.

### Development and license

See [Contributing](CONTRIBUTING.md#contributing) for tests and release verification. The plugin is licensed under [GPL-3.0-only](LICENSE) and includes [@cantoo/pdf-lib 2.11.1](https://github.com/cantoo-scribe/pdf-lib) under the [MIT license](vendor/pdf-lib.LICENSE.md).
