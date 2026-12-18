import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

// GIFs (mp4 com gifPlayback) guardados localmente na pasta "imagens" do bot.
// Não depende de internet nem de site externo.
// Fonte dos GIFs: repositório bre4d777/anime-gifs (GitHub).

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const IMAGENS_DIR = path.resolve(__dirname, '../../../../imagens')

// comando do bot -> pasta dentro de "imagens".
// Comandos que não estão aqui usam a pasta com o próprio nome (ex.: imagens/gay, imagens/chute).
const ACTIONS = {
  tapa: 'slap', tapar: 'slap',
  soco: 'punch', socar: 'punch',
  beijo: 'kiss', beijar: 'kiss', beijob: 'kiss', beijarb: 'kiss',
  abraco: 'hug', abracar: 'hug',
  cafune: 'pat', morder: 'bite', mordida: 'bite',
  lamber: 'lick', lambida: 'lick',
  // comandos de conteúdo adulto: só uma reação neutra (sem conteúdo sexual)
  sexo: 'blush', goza: 'shy', gozar: 'shy', mamar: 'blush', mamada: 'blush'
}

// Retorna um Buffer mp4 aleatório da pasta do comando, ou null se não houver.
export async function getAnimeGif(command) {
  if (!/^[a-z0-9]+$/i.test(String(command))) return null
  const folder = ACTIONS[command] || String(command).toLowerCase()
  try {
    const dir = path.join(IMAGENS_DIR, folder)
    const files = (await fs.readdir(dir)).filter(f => f.toLowerCase().endsWith('.mp4'))
    if (!files.length) return null
    const pick = files[Math.floor(Math.random() * files.length)]
    return await fs.readFile(path.join(dir, pick))
  } catch (e) {
    console.error(`[animegif] ${command} falhou:`, e?.message)
    return null
  }
}

export const ANIME_GIF_COMMANDS = Object.keys(ACTIONS)
