import { execFile } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import yts from 'yt-search'

// Não depende mais de API paga (vexapi): busca via yt-search, download via yt-dlp local.
// Requisitos no Termux: yt-dlp e ffmpeg instalados.

const MAX_SIZE = '100M'
const TIMEOUT_MS = 5 * 60 * 1000

function isYouTubeUrl(str) {
  return /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(String(str).trim())
}

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    execFile('yt-dlp', args, { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        if (err.code === 'ENOENT') {
          return reject(new Error('yt-dlp não está instalado. Rode: pkg install yt-dlp ffmpeg'))
        }
        const lines = String(stderr || err.message).trim().split('\n')
        const last = lines.filter(l => l.includes('ERROR')).pop() || lines.pop()
        return reject(new Error(last.replace(/^ERROR:\s*/, '').slice(0, 200)))
      }
      resolve(stdout)
    })
  })
}

// Tentativas em ordem. O YouTube bloqueia (403) quando o yt-dlp não consegue resolver o desafio de JavaScript,
// e por padrão o yt-dlp só liga o Deno. Por isso ligamos o Node explicitamente (--js-runtimes node).
// Se ainda assim vier 403, tentamos outros "clientes" do YouTube.
const TENTATIVAS = [
  [],
  ['--extractor-args', 'youtube:player_client=mweb'],
  ['--extractor-args', 'youtube:player_client=android_vr'],
  ['--extractor-args', 'youtube:player_client=tv']
]
const ERRO_BLOQUEIO = /403|forbidden|sign in to confirm|not a bot|po token|player response|requested format is not available/i
const DICA_ATUALIZAR = 'O YouTube bloqueou o download (erro 403). Atualize o yt-dlp no Termux: pip install -U "yt-dlp[default]"'

async function download(url, kind, quality) {
  if (!isYouTubeUrl(url)) throw new Error('Link do YouTube inválido')

  const id = crypto.randomBytes(6).toString('hex')
  const base = path.join(os.tmpdir(), `nazuna-yt-${id}`)
  const outFile = `${base}.${kind === 'mp3' ? 'mp3' : 'mp4'}`

  const common = [
    '--no-playlist',
    '--no-warnings',
    '--max-filesize', MAX_SIZE,
    '--print-json',
    '--no-simulate',
    '-o', `${base}.%(ext)s`
  ]

  const args = kind === 'mp3'
    ? [
        ...common,
        '-f', 'bestaudio/best',
        '-x', '--audio-format', 'mp3',
        '--audio-quality', `${quality || 128}K`
      ]
    : [
        ...common,
        '-f', `bv*[height<=${quality || 360}][vcodec^=avc1]+ba[acodec^=mp4a]/b[height<=${quality || 360}][ext=mp4]/b[height<=${quality || 360}]`,
        '--merge-output-format', 'mp4'
      ]

  try {
    let stdout = null
    let ultimoErro = null
    let usaJs = true // yt-dlp antigo não conhece --js-runtimes: nesse caso tentamos sem

    for (const extra of TENTATIVAS) {
      for (let volta = 0; volta < 2; volta++) {
        try {
          const jsArgs = usaJs ? ['--js-runtimes', 'node'] : []
          stdout = await runYtDlp([...args, ...jsArgs, ...extra, url.trim()])
          ultimoErro = null
          break
        } catch (err) {
          ultimoErro = err
          if (usaJs && /no such option|unrecognized arguments|js-runtimes/i.test(err.message) && !/403|forbidden/i.test(err.message)) {
            usaJs = false // repete a mesma tentativa sem a opção
            continue
          }
          break
        }
      }
      if (!ultimoErro) break
      if (!ERRO_BLOQUEIO.test(ultimoErro.message)) throw ultimoErro // outro erro (vídeo privado, etc.): não adianta insistir
    }
    if (ultimoErro) {
      if (/403|forbidden/i.test(ultimoErro.message)) throw new Error(DICA_ATUALIZAR)
      throw ultimoErro
    }

    let info = {}
    try { info = JSON.parse(stdout.trim().split('\n').pop()) } catch {}

    const buffer = await fs.readFile(outFile)
    return { buffer, title: info.title, thumbnail: info.thumbnail }
  } finally {
    // limpa qualquer arquivo temporário deste download
    try {
      const dir = os.tmpdir()
      const files = await fs.readdir(dir)
      await Promise.all(
        files.filter(f => f.startsWith(`nazuna-yt-${id}`)).map(f => fs.rm(path.join(dir, f), { force: true }))
      )
    } catch {}
  }
}

function safeName(title, fallback, ext) {
  const clean = String(title || fallback).replace(/[^\w\s-]/gi, '').trim().slice(0, 80) || fallback
  return `${clean}.${ext}`
}

async function search(query) {
  try {
    const res = await yts(String(query))
    const video = res?.videos?.[0]
    if (!video) return { ok: false, msg: 'Nenhum vídeo encontrado' }

    return {
      ok: true,
      data: {
        videoId: video.videoId,
        url: video.url,
        title: video.title,
        description: video.description || '',
        thumbnail: video.thumbnail || video.image,
        seconds: video.seconds,
        timestamp: video.timestamp,
        views: video.views,
        ago: video.ago,
        // o index.js usa videoInfo.data.author.name
        author: { name: video.author?.name || 'Desconhecido' }
      }
    }
  } catch (err) {
    return { ok: false, msg: err.message }
  }
}

async function mp3(url, quality = 128) {
  try {
    const r = await download(url, 'mp3', quality)
    return {
      ok: true,
      buffer: r.buffer,
      title: r.title || 'YouTube Audio',
      thumbnail: r.thumbnail || '',
      filename: safeName(r.title, 'audio', 'mp3')
    }
  } catch (err) {
    return { ok: false, msg: err.message }
  }
}

async function mp4(url, quality = 360) {
  try {
    const r = await download(url, 'mp4', quality)
    return {
      ok: true,
      buffer: r.buffer,
      title: r.title || 'YouTube Video',
      thumbnail: r.thumbnail || '',
      filename: safeName(r.title, 'video', 'mp4')
    }
  } catch (err) {
    return { ok: false, msg: err.message }
  }
}

export { search, mp3, mp4 }
export const ytmp3 = mp3
export const ytmp4 = mp4
