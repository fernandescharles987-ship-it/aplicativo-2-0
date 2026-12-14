# Aplicativo 2.0 — Finanças Pessoais

Projeto novo, construído do zero e à parte do site publicado
(charlesfernandes.online). Corre **localmente (localhost)** e tem uma
**morada de teste** (https://fernandescharles987-ship-it.github.io/aplicativo-2-0/,
GitHub Pages, branch `gh-pages`) para veres no iPhone como está a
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
- Efeito de espera em todas as transições: splash ao abrir,
  spinner «A entrar…»/«A criar conta…»/«A guardar…»/«A sair…»
  nos botões, ecrã «A preparar a tua conta…» ao passar do login
  para dentro e véu de espera ao guardar/sair — nunca página
  branca vazia enquanto processa.
- **Início de sessão real ligado** ao Supabase novo do 2.0
  (projeto `financas-2-0`, chave publishable pública no código,
  variáveis `VITE_` opcionais para trocar): criar conta (nome,
  email, palavra-passe, Termos), entrar, recuperar palavra-passe,
  sessão persistente e sair. Erros em pt-PT.
- **Página única de primeiros dados** na primeira entrada:
  foto de perfil (escolher do telemóvel, pré-visualização
  circular, reduzida), nome, data de nascimento e género.
  Só aparece uma vez (`perfil_completo`); depois vai direto à
  página em branco. Grava na tabela `profiles` do Supabase novo
  (SQL em `supabase/schema.sql`, RLS por utilizador); enquanto o
  SQL não for executado no painel, guarda só no dispositivo e
  sincroniza na entrada seguinte à execução.
- Depois do perfil: **página em branco com botão de menu**
  (hambúrguer no canto superior esquerdo). O menu lateral
  deslizante mostra foto, nome e email da conta e só os itens que
  já existem: «Início» (ativo), «Definições» (em breve, sem
  página) e «Sair» no fundo. Estamos a criar do zero — ainda não
  há secções; sem sessão volta ao login.
- Google: botão ligado via Supabase OAuth, mas o fornecedor
  ainda não está configurado no painel do projeto novo.

## Próximos passos

1. Configurar no painel Supabase: Google OAuth, Site URL e
   Redirect URLs (morada de teste + localhost:5174); decidir
   confirmação de email (ativa de momento).
2. Construir o programa a partir da página em branco, passo a passo.
3. Quando estiver pronto, decidir se substitui o site principal.
