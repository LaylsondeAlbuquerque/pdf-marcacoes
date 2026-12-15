# Como contribuir

[English](#contributing) · [Guia do plugin](README.md)

## Relatar um problema

Abra uma [issue](https://github.com/LaylsondeAlbuquerque/pdf-marcacoes/issues) com a versão do Obsidian e do plugin, o sistema, o tipo de entrada (mouse, toque ou caneta), os passos para reproduzir o problema e o que você esperava ver. Para problemas de escrita, informe se ativou o modo leve ou a prévia E Ink.

Use um cofre de teste e um PDF curto que você possa compartilhar. Remova dados pessoais, caminhos privados e trechos confidenciais das capturas. Para testar material sensível, desative **Traduzir palavras ao selecionar** antes de selecionar texto e evite a consulta manual.

## Testar mudanças

Com Node.js 22 ou mais recente, execute na raiz do projeto.

```sh
node --test test.js
node build.js
node --check dist/main.js
```

Abra `runtime-touch-test.html` no Chromium e aguarde **PASS**. Repita com `#light` e `#eink` no fim do endereço. O teste simula o leitor e a tradução. Para validar no Obsidian, copie os três arquivos de `dist/` para `.obsidian/plugins/pdf-marcacoes/` em um cofre de teste, habilite o plugin e reabra o PDF depois de marcar, reordenar e escrever.

Edite os arquivos-fonte. O build gera `dist/`. Inclua um teste para o comportamento alterado e descreva na solicitação de alteração quais dispositivos você testou. Preserve as preferências salvas, os comentários pessoais e a leitura dos dados anteriores.

## Publicação

Mantenha a versão durante o desenvolvimento. Após aprovação, atualize `manifest.json` e use uma tag idêntica à versão, sem prefixo. O fluxo de publicação testa, compila e solicita ao GitHub um atestado de procedência dos três arquivos antes de criar a release. Para conferir uma versão que já tenha atestado, execute o comando no fim deste guia para cada arquivo baixado. O fluxo não gera atestados retroativos.

## Contributing

Report [issues](https://github.com/LaylsondeAlbuquerque/pdf-marcacoes/issues) with Obsidian and plugin versions, OS, input device, reproduction steps, expected behavior and actual result. For handwriting, include light mode and E Ink settings. Use a shareable sample PDF and redact private content. Disable automatic translation and avoid manual lookup when testing sensitive material.

Run the three commands above with Node.js 22 or later. Open `runtime-touch-test.html` in Chromium and check for **PASS** with no fragment, `#light` and `#eink`. For a real reader check, copy the three files from `dist/` to `.obsidian/plugins/pdf-marcacoes/` in a test vault, enable the plugin, highlight, reorder and draw, then reopen the PDF.

Edit the source files and include a regression test. Describe the devices tested in your pull request. Preserve user settings, personal comments and existing records. Leave version changes to the maintainer when a release is approved.

### Verifying a release

For releases built with the attestation workflow, run this command with the GitHub CLI in the download directory. Repeat for `styles.css` and `manifest.json`. Older releases may lack attestations.

```sh
gh attestation verify main.js --repo LaylsondeAlbuquerque/pdf-marcacoes
```
