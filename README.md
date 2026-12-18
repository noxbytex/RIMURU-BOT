# 🤖 RIMURU BOT

Bot de WhatsApp completo baseado em **Baileys**, com diversos recursos de diversão, administração, downloads, stickers, RPG e muito mais.

---

## 📱 Instalação no Termux

### 1. Preparar o Termux

```bash
pkg update -y && pkg upgrade -y
pkg install nodejs-lts git ffmpeg python wget unzip -y
termux-setup-storage
```

### 2. Baixar o bot

```bash
cd /sdcard
git clone https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
cd SEU-REPOSITORIO
```

> Substitua `SEU-USUARIO` e `SEU-REPOSITORIO` pelo seu usuário e nome do repositório.

### 3. Iniciar o bot

```bash
npm start
```

Na primeira execução o bot irá:
- Instalar as dependências automaticamente
- Pedir as configurações iniciais
- Perguntar se deseja conectar via **QR Code** ou **Código de Pareamento**

---

## 👑 Como se tornar Dono do Bot

1. Inicie o bot e envie o comando:
```
#lid
```

2. Abra o arquivo:
```
dados/src/config.json
```

3. Localize a linha:
```json
"lidowner": "278696501993618@lid"
```

4. Substitua pelo LID que o bot te enviou.

5. Salve o arquivo e reinicie o bot.

---

## ⚙️ Comandos Úteis

| Comando              | Função                          |
|----------------------|---------------------------------|
| `npm start`          | Inicia o bot                    |
| `npm run config`     | Reconfigura o bot               |
| `npm run config:install` | Reinstala as dependências   |

---

## 💡 Dicas

- Para deixar o bot rodando em segundo plano, use o **tmux**:
```bash
pkg install tmux -y
tmux
npm start
```
(Para sair sem fechar: `Ctrl + B` e depois `D`)

- Prefixo padrão: `#`  
  Para alterar, use: `#prefix !` (exemplo)

- Nome do bot nos menus: **『 𝐑𝐈𝐌𝐔𝐑𝐔 』**

---

## 📌 Observações

- Requer Node.js 20 ou superior
- Algumas funções avançadas (downloads, logos, etc) precisam de API Key da [Vex API](https://vexapi.com.br)

---

**RIMURU BOT**
