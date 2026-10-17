# MSM Engenharia e Consultoria — Guia de Publicação

Este guia leva você do zero ao site no ar, **gratuitamente**, usando **GitHub + Vercel**.
Tempo estimado: **20 a 30 minutos**.

---

## Índice

1. [Organizar os arquivos no computador](#passo-1--organizar-os-arquivos-no-computador)
2. [Criar o projeto no Firebase](#passo-2--criar-o-projeto-no-firebase)
3. [Enviar os arquivos para o GitHub](#passo-3--enviar-os-arquivos-para-o-github)
4. [Publicar na Vercel](#passo-4--publicar-na-vercel)
5. [Testar antes de divulgar](#passo-5--testar-antes-de-divulgar)
6. [Domínio próprio (opcional)](#passo-6--opcional-domínio-próprio)
7. [Solução de problemas](#solução-de-problemas)

---

## PASSO 1 — Organizar os arquivos no computador

Crie uma pasta chamada `msm-site` com **exatamente** esta estrutura:

```
msm-site/
├── index.html
├── politica-privacidade.html
├── css/
│   └── style.css
├── js/
│   ├── main.js
│   ├── firebase.js
│   └── firebase-config.js
├── assets/
│   ├── logo.png
│   ├── favicon.png
│   ├── hero.png
│   └── marcio.png        (opcional — sua foto)
├── firestore.rules
├── vercel.json
├── .gitignore
└── README.md
```

**Regras de ouro:**

- São apenas **3 pastas**: `css`, `js` e `assets`. Todo o resto é arquivo solto.
- A ordem dos arquivos na tela **não importa** — o site os encontra pelo nome e pela pasta.
- Os nomes devem ser **exatamente** esses, em **minúsculas** e **sem acentos**:
  `assets/logo.png`, `assets/hero.png`, `css/style.css`, `js/main.js`...
- Ative no Windows: **Exibir > Extensões de nomes de arquivos** — assim você evita criar `style.css.txt` sem perceber.

### Resumo visual de quem é pasta e quem é arquivo

| Nome | Tipo |
|---|---|
| `msm-site` | 📁 pasta principal |
| `index.html` | 📄 arquivo |
| `politica-privacidade.html` | 📄 arquivo |
| `css` | 📁 pasta → dentro dela `style.css` |
| `js` | 📁 pasta → dentro dela 3 arquivos `.js` |
| `assets` | 📁 pasta → dentro dela as imagens `.png` |
| `firestore.rules` | 📄 arquivo |
| `vercel.json` | 📄 arquivo |
| `.gitignore` | 📄 arquivo (oculto no Windows) |
| `README.md` | 📄 arquivo |

---

## PASSO 2 — Criar o projeto no Firebase

> A página já funciona sem isso, mas os contatos **só são salvos** depois deste passo.
> Faça antes de divulgar o link ao público.

### 2.1 Criar o projeto
1. Acesse <https://console.firebase.google.com> e faça login com sua conta Google.
2. Clique em **Criar um projeto** → nomeie `msm-engenharia` → **Continuar**.
3. Pode **desativar** o Google Analytics → **Criar projeto**.

### 2.2 Ativar o Firestore Database
1. Menu lateral esquerdo → **Compilação** → **Firestore Database**.
2. Clique em **Criar banco de dados**.
3. Escolha **Iniciar no modo de teste**.
4. Região: `southamerica-east1 (São Paulo)` → **Ativar**.

### 2.3 Registrar o app Web e copiar as chaves
1. Clique na **engrenagem** ⚙️ (canto superior esquerdo) → **Configurações do projeto**.
2. Role a página até **Seus aplicativos** → clique no ícone **`</>`** (Web).
3. Apelido: `site-msm` → **Registrar app**.
4. O Firebase mostra um bloco `firebaseConfig`. **Copie os valores** e cole no arquivo `js/firebase-config.js`:

```js
export const firebaseConfig = {
  apiKey: "AIzaSy...",                          // sua chave real
  authDomain: "msm-engenharia.firebaseapp.com",
  projectId: "msm-engenharia",
  storageBucket: "msm-engenharia.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:a1b2c3d4e5f6"
};
```

### 2.4 Publicar as regras de segurança (OBRIGATÓRIO)
1. No Firestore Database, clique na aba **Regras**.
2. **Apague todo o conteúdo** que estiver lá.
3. Cole o conteúdo do arquivo `firestore.rules` (que está na sua pasta `msm-site`).
4. Clique em **Publicar**.

> Isso garante que visitantes só consigam **enviar** contatos — ninguém lê, altera ou apaga dados pela internet.

### 2.5 Ver os contatos recebidos
1. **Firestore Database** → aba **Dados**.
2. Abra a coleção **`contatos`**.
3. Cada envio aparece como um documento com `status: "novo"`. Você pode editar para `lido`, `respondido` etc.

### (Opcional) Receber aviso por e-mail — EmailJS gratuito
1. Crie conta em <https://www.emailjs.com> (plano *Free*: 200 e-mails/mês).
2. **Email Services** → conecte seu Gmail → copie o **Service ID**.
3. **Email Templates** → crie um modelo usando as variáveis:
   `{{from_name}}`, `{{from_email}}`, `{{phone}}`, `{{company}}`, `{{service}}`, `{{message}}`
   → copie o **Template ID**.
4. **Account > General** → copie a **Public Key**.
5. Cole os três valores em `js/firebase-config.js`, na seção `emailConfig`:

```js
export const emailConfig = {
  serviceId: "service_xxxxxxx",
  templateId: "template_xxxxxxx",
  publicKey: "aBcDeFgHiJkLmNoPqR"
};
```

---

## PASSO 3 — Enviar os arquivos para o GitHub

1. Crie uma conta em <https://github.com/new> (gratuita).
2. Preencha:
   - **Repository name:** `msm-engenharia`
   - **Public** (público — necessário para o plano gratuito da Vercel)
   - Marque **Add a README file** (opcional)
3. Clique em **Create repository**.
4. Na página do repositório, clique em **Add file** → **Upload files**.
5. Arraste **todos os arquivos e as 3 pastas** (`css`, `js`, `assets`) de dentro da pasta `msm-site`.
   > Dica: abra a pasta `msm-site`, selecione tudo com `Ctrl+A` e arraste para a janela do navegador.
6. Role até o fim e clique em **Commit changes**.
7. Confira se a lista de arquivos do repositório mostra `index.html`, a pasta `css`, a pasta `js` e a pasta `assets`.

---

## PASSO 4 — Publicar na Vercel

1. Acesse <https://vercel.com> e clique em **Sign Up** → **Continue with GitHub** (autorize o acesso).
2. No painel, clique em **Add New...** → **Project**.
3. Em **Import Git Repository**, localize `msm-engenharia` e clique em **Import**.
4. Na tela de configuração, altere apenas:
   - **Framework Preset:** selecione **Other**
   - **Root Directory:** `./` (deixe como está)
5. Clique em **Deploy** e aguarde cerca de 1 minuto.
6. Ao terminar, aparece a tela de parabéns com o endereço do site, algo como:

```
https://msm-engenharia.vercel.app
```

7. Clique em **Continue to Dashboard** → depois em **Visit** para abrir o site.

> ✅ Pronto! Esse endereço já pode ser divulgado.
> Sempre que você alterar um arquivo no GitHub, o site é atualizado automaticamente.

---

## PASSO 5 — Testar antes de divulgar

Abra o link da Vercel (no computador **e** no celular) e confira:

- [ ] O emblema MSM aparece no topo e no rodapé
- [ ] A foto da máquina (NR-12) aparece na primeira seção
- [ ] O menu funciona no celular (botão ☰)
- [ ] O botão verde do WhatsApp abre a conversa
- [ ] O botão "Solicitar orçamento" leva até o formulário
- [ ] **Teste o formulário**: preencha todos os campos e envie
- [ ] Confira no Firebase (**Firestore > Dados > contatos**) se a mensagem chegou
- [ ] O link "Política de Privacidade" abre a página corretamente
- [ ] Role até o fim e veja o rodapé com contato e Instagram

---

## PASSO 6 — (Opcional) Domínio próprio

1. Compre um domínio (ex.: `msmengenharia.com.br`) no Registro.br ou outro serviço.
2. Na Vercel, abra o projeto → **Settings** → **Domains**.
3. Digite o domínio → **Add**.
4. A Vercel mostra dois servidores DNS (ex.: `ns1.vercel-dns.com`).
5. Configure esses DNS no painel do registrador do domínio.
6. Em algumas horas o site responde pelo domínio próprio.
   O endereço `.vercel.app` continua funcionando normalmente.

---

## Solução de problemas

| Sintoma | Causa provável | Solução |
|---|---|---|
| Página em branco ou "404" | Faltou subir alguma pasta/arquivo | Confira se `css/`, `js/` e `assets/` estão no GitHub |
| Logo aparece como círculo azul | `assets/logo.png` não subiu ou nome diferente | Envie com o nome exato `logo.png` (minúsculo) |
| Foto do topo é a imagem genérica | `assets/hero.png` não subiu | Envie como `hero.png` |
| Foto do especialista não aparece | `assets/marcio.png` não subiu | Envie como `marcio.png` (ou mantenha o placeholder "MM") |
| Formulário envia mas não salva | Firebase não configurado | Revise o Passo 2.3 |
| Erro "Missing or insufficient permissions" | Regras do Firestore não publicadas | Revise o Passo 2.4 |
| Estilos não carregam (página "sem cor") | `style.css` não subiu ou está fora da pasta `css` | Confira o caminho `css/style.css` |
| Ícones aparecem como quadrados | Conexão instável com a internet | Recarregue a página (Ctrl+F5) |

---

## Comandos alternativos (linha de comando)

Se preferir publicar sem usar o site da Vercel (requer Node.js instalado):

```bash
# Instalar a CLI da Vercel
npm i -g vercel

# Entrar na conta
vercel login

# Publicar (execute dentro da pasta msm-site)
vercel --prod
```

---

## Lembretes finais

- A **apiKey** do Firebase é pública por design — ela apenas identifica o projeto. A segurança vem das **regras do Firestore** (Passo 2.4).
- Não há custo de servidor: a Vercel hospeda arquivos estáticos gratuitamente.
- Guarde bem o acesso do GitHub e do Firebase — são as contas que controlam o site.

Boa publicação! 🚀
