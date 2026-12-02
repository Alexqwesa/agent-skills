# The LaTeX manual

Template: `assets/manual_template_ru.tex` (pdfLaTeX, T2A, babel russian, PT fonts via `paratype`). Copy it to
`manual/<AppName>_Manual_RU.tex` and fill it in. For Vietnamese use the same structure with `\usepackage[T5]{fontenc}`
+ `\usepackage[vietnamese]{babel}` (or XeLaTeX + a Unicode font), and pictures from `manual/vi/`.

## Macros

| Macro | Use |
| --- | --- |
| `\screen{Caption}{ru/NN-name.png}{Note under the picture}` | Picture + caption + small framed note. Missing file → grey placeholder box with the caption and path, so the PDF builds before the shots exist. |
| `\important{Text}` | Framed "Важно." box for consequences and irreversible actions. |
| `\ui{Label}` | A UI label exactly as the app shows it (bold). Copy labels from the localization source (`aloc('EN|VI|RU')`, `.arb`, `l10n`), not from memory. |
| `\path{a → b → c}` | A menu/navigation path. |

## Example outline for an external worker manual

1. Title page: system name, audience, author/organization/e-mail, city and year; optional logo with opacity.
2. Table of contents.
3. Purpose and terms (bulleted definitions of the domain words the UI uses).
4. Quick start: 6-10 numbered steps from opening the site to the main result.
5. One section per task, subsections per step; the screenshot right after the step it shows; `\important` for
   what the reader can break or must not skip.
6. Roles and permissions (who can do what) — mirrors the refusals the server e2e tests prove.
7. Troubleshooting (symptom → what to do) and support contacts (take them from the app's config, e.g. the help
   text).

Style: second person plural, imperative ("Нажмите", "Выберите"), short paragraphs, bold UI labels, no internal
terms (endpoint, provider) unless the reader sees them.

## Build

```bash
cd manual
"$LOCALAPPDATA/Programs/MiKTeX/miktex/bin/x64/pdflatex.exe" -interaction=nonstopmode -halt-on-error Manual_RU.tex
"$LOCALAPPDATA/Programs/MiKTeX/miktex/bin/x64/pdflatex.exe" -interaction=nonstopmode -halt-on-error Manual_RU.tex
cp Manual_RU.pdf manual.pdf
```

MiKTeX may install missing packages on first run (`paratype`, `mdframed`, `tocloft`…); allow it
(`initexmf --set-config-value [MPM]AutoInstall=1`) or run once interactively. Keep `.aux/.log/.toc/.out` out of git.

Verify: `grep -c "Place for screenshot\|Место для снимка" Manual_RU.log` should not find placeholders the manual
needs; look at a few pages rendered to PNG (MiKTeX has no pdftoppm by default; open the PDF in the browser pane or use
`pdftoppm`/`mutool` if installed).
