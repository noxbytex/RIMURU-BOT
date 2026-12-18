import { execFile } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import crypto from 'crypto'

// Extrai o áudio de um vídeo (Buffer) e devolve um Buffer ogg/opus (nota de voz).
// Retorna null se o vídeo não tiver áudio.
export async function extractAudio(videoBuffer) {
  const id = crypto.randomBytes(6).toString('hex')
  const inFile = path.join(os.tmpdir(), `nazuna-sa-${id}.mp4`)
  const outFile = path.join(os.tmpdir(), `nazuna-sa-${id}.ogg`)
  try {
    await fs.writeFile(inFile, videoBuffer)
    await new Promise((resolve, reject) => {
      execFile('ffmpeg', [
        '-y', '-t', '10', '-i', inFile,
        '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', '48000',
        // first_pts=0: o Ogg precisa começar no instante zero. Se o som do vídeo começa
        // deslocado, o WhatsApp pode recusar tocar ("Não foi possível reproduzir o som").
        '-af', 'aresample=async=1:first_pts=0,afade=t=in:d=0.02',
        '-c:a', 'libopus', '-b:a', '64k', '-application', 'audio',
        '-map_metadata', '-1', '-f', 'ogg', outFile
      ], { timeout: 60000 }, (err, _so, stderr) => {
        if (err) return reject(new Error(String(stderr || err.message).trim()))
        resolve()
      })
    })
    const buf = await fs.readFile(outFile)
    return buf.length > 100 ? buf : null
  } catch (e) {
    if (/Stream map|does not contain any stream|matches no streams/i.test(e.message)) return null
    throw new Error(String(e.message).trim().split('\n').slice(-2).join(' | '))
  } finally {
    fs.rm(inFile, { force: true }).catch(() => {})
    fs.rm(outFile, { force: true }).catch(() => {})
  }
}
