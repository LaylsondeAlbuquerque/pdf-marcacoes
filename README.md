# PDF Marcacoes

Marque trechos em cinco cores no leitor de PDF do Obsidian e reúna as citações em uma nota Markdown ao lado de cada livro. A nota acompanha a ordem de leitura e inclui um link para a página de cada trecho.

## Como usar

1. Abra um PDF com texto selecionável. No computador, selecione o trecho e escolha uma cor na barra flutuante ou pelo botão direito. No celular, pressione uma palavra, ajuste as alças e toque na cor.
2. A primeira marcação cria a nota **Nome do livro — Marcações.md** na pasta do PDF. Use **Abrir nota** para consultá-la. Escreva seus comentários na seção **Minhas anotações**. O plugin atualiza o bloco **Trechos marcados**.
3. Para trocar a cor ou excluir uma marcação, clique com o botão direito sobre o trecho no computador ou dê um toque curto no celular. Em **Marcações salvas** também é possível remover um trecho ou recuperar a nota.

No computador, **Automático** aplica a cor atual ao selecionar texto. O número de página do link corresponde à página do arquivo PDF. Digitalizações precisam de uma camada de texto, como a produzida por OCR.

Os botões do leitor usam ícones. Passe o mouse sobre eles para ver o nome da ação. Na faixa da seleção, os ícones após as cinco cores são **Copiar**, **Seção** e **Traduzir**. Em telas estreitas, deslize a faixa para acessar as ações.

## Seções do fichamento

Selecione um trecho e abra **Seção** com o mouse ou por toque. Escolha o destino no seletor. Use **Nova seção** para criar um grupo principal ou escolha um grupo e use **Nova subseção**. **Renomear**, **Subir** e **Descer** atuam sobre a seção selecionada. As subseções acompanham a seção principal quando ela muda de posição. Toque em **Concluir** e escolha a cor. O leitor lembra o último destino escolhido para esse PDF.

Para mover uma citação já marcada, clique nela com o botão direito (toque curto no celular) e escolha **Alterar seção**. Na janela **Mover marcação**, os ícones abaixo do seletor permitem criar seções e subseções, renomear, reordenar e excluir o grupo selecionado. Essas ações atualizam os grupos imediatamente. Confirme no botão **Salvar** para atribuir a citação ao destino escolhido. No rodapé da mesma janela, **Excluir esta marcação** remove apenas a citação em edição do PDF e do fichamento. O painel **Marcações salvas** também permite mover cada citação pelo seletor ao lado dela. **Sem seção** deixa a citação fora dos grupos nomeados.

Ao clicar na lixeira de uma subseção, escolha entre excluir apenas aquela subseção e excluir a seção principal com todas as subseções. O diálogo mostra as marcações afetadas pela escolha antes da confirmação. A decisão inclui as subseções e pode mover as citações para outra seção, mantê-las em **Sem seção** no início dos trechos ou excluí-las do PDF e do fichamento. Ao remover a última marcação e a última seção, o fichamento automático vazio vai para a lixeira do cofre. Notas com comentários pessoais fora do bloco automático ou propriedades adicionais são preservadas.

No mesmo menu de edição, **Editar tags** aceita tags separadas por espaço ou vírgula, inclusive tags aninhadas como `#teologia/ética`. Limpe o campo e salve para remover as tags. Elas aparecem junto à citação tanto no painel como na nota Markdown.

O fichamento usa `#` para seções e `##` para subseções, na ordem escolhida. As citações seguem a ordem do PDF dentro de cada grupo. Ao abrir ou atualizar o fichamento pelo plugin, as quebras simples das linhas do PDF são unidas em parágrafos. Linhas em branco continuam separando parágrafos.

## Armazenamento e sincronização

O plugin desenha as cores sobre as páginas do leitor. As posições e os trechos ficam em arquivos JSON na pasta `Sistema/Marcações de PDF/Dados` dentro do cofre. Para ler as marcações em outro aparelho, sincronize o PDF, a nota, essa pasta de dados e os arquivos do plugin. Ao mover ou renomear o PDF, faça isso pelo Obsidian para que o plugin possa atualizar os caminhos.

## Tradução e privacidade

**A tradução automática de palavras vem ligada na primeira instalação.** Ao selecionar uma palavra no PDF, mesmo que você pretenda apenas marcá-la, o plugin pode enviá-la a `translate.googleapis.com` para exibir a tradução em português. Ao tocar em **Traduzir**, o plugin consulta o Google com o texto da seleção, que pode ser uma palavra ou uma frase. As traduções recentes ficam em memória durante a sessão.

Para consultar o Google somente quando você tocar em **Traduzir**, desative **Traduzir palavras ao selecionar** nas configurações do **PDF Marcacoes** antes de começar a leitura. Marcar trechos, copiá-los e consultar as notas funciona offline.

**No Android**, o Google pode limitar a consulta dentro do leitor já na primeira palavra. Se aparecer **Consulta no leitor em pausa**, toque em **Abrir no Google Tradutor** para consultar imediatamente o texto selecionado em `translate.google.com`. O tempo indicado na mensagem é a pausa do plugin antes de permitir outra tentativa no leitor. As marcações e a nota do PDF continuam disponíveis durante a pausa.

## Instalação manual

Na seção **Releases** do repositório, baixe os três anexos da mesma versão, `main.js`, `manifest.json` e `styles.css`. Coloque-os na pasta `.obsidian/plugins/pdf-marcacoes/` do cofre e habilite **PDF Marcacoes** em **Plugins da comunidade**.

## Desenvolvimento

As mudanças em desenvolvimento mantêm o número da versão atual. Atualize o manifesto e crie uma tag apenas quando a próxima versão estiver finalizada para publicação.

Execute `node --test test.js` para testar e `node build.js` para gerar os três arquivos de distribuição em `dist/`. Depois do build, abra `runtime-touch-test.html` no Chromium para executar o teste de interação. O código do leitor está em `main.js` e a lógica de notas e posições em `core.js`.

## Licença

Copyright © 2026 Laylson. Distribuído sob a GNU General Public License, versão 3 (GPL-3.0-only). Consulte o arquivo [LICENSE](LICENSE).
