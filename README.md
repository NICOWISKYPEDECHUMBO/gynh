# Remessa → Tabela → PDF (Vite + React)

Este app pega um texto bruto (linhas com **Guia** e **Remessa**), monta uma tabela e exporta **PDF** com as colunas **🔍** e **💳** em cada linha.

## Regra do parse
- **1º número = GUIA**
- **2º número = REMESSA**

## Rodar local
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
npm run preview
```

## Deploy na Vercel (jeito simples)
1. Suba esta pasta para um repositório no GitHub.
2. Na Vercel: **Add New → Project → Import Git Repository** e selecione o repo.
3. Framework: Vite (auto). Build: `npm run build`. Output: `dist`.

### Nota sobre o erro `gitSource ... repoId`
Esse erro **não é do Vite**.
Ele aparece quando você tenta criar deploy **via API / payload** (ou algum fluxo que usa `gitSource`) sem informar o ID numérico do repositório (`repoId`).
Se você estiver usando o painel normal (Import do Git), esse erro não deveria aparecer.


- Aceita colagem de uma linha só com TAB (colado de planilha).
