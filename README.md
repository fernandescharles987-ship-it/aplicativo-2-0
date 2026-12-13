# Aplicativo 2.0 — Finanças Pessoais

Projeto novo, construído do zero e à parte do site publicado
(charlesfernandes.online). Corre **localmente (localhost)** e tem uma
**morada de teste** (teste.charlesfernandes.online, via GitHub
`aplicativo-2-0`, branch `deploy`) para veres no iPhone como está a
ficar. A morada de teste não é indexada (robots/noindex) e não
substitui o site principal.

Código escrito diretamente por nós (Vite + React + TypeScript),
exportável e teu.

## Como correr

```bash
cd ~/workspace/aplicativo-2.0
npm install   # só da primeira vez
npm run dev   # http://localhost:5174
```

Para compilar e pré-visualizar a versão de produção local:

```bash
npm run build
npm run preview   # http://localhost:4174
```

## Estado atual

- Página de login igual à publicada no site: ecrã escuro
  verde-azulado, ilustração própria (colinas, sol, pinheiros,
  moedas €, gráfico a subir), logótipo ao centro e botões
  «Continuar com o Google» / «Continuar com e-mail».
- Formulário de e-mail com Mostrar/Ocultar, Entrar, Criar conta
  e Esqueci-me da palavra-passe, com validação básica.
- Splash de carregamento (logótipo a pulsar) e spinner
  «A entrar…» nos botões — nunca tela branca.
- Login real preparado via Supabase, sem segredos no código:
  copia `.env.example` para `.env` e preenche a URL e a chave
  **publicável**. Sem isso, os botões mostram aviso honesto.

## Próximos passos

1. Ligar o `.env` ao Supabase (mesmo projeto ou novo, a decidir).
2. Área autenticada: Resumo, Contas, Transações, Cartões, Mais.
3. Quando estiver pronto, decidir se substitui o site principal.
