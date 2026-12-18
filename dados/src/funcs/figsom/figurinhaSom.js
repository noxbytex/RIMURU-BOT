// figsom: figurinha com som para bots de WhatsApp feitos com o Baileys
// Feito para o Opala (Project Gems) por Ruan Amaral, 2026. Licença ISC (veja LICENSE).
//
// A figurinha com som é uma figurinha comum com um áudio dentro (novidade do WhatsApp, nov/2026).
// O Baileys ainda não conhece esse tipo (campo 134 da mensagem, "audioStickerMessage"), então
// esse pedaço é montado à mão e encaixado na hora em que o Baileys codifica a mensagem.
// Formato: Message.audioStickerMessage(134) → FutureProofMessage.message(1)
//          → Message.stickerMessage(26) → StickerMessage.audioMessage(26)
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import ffmpeg from 'fluent-ffmpeg';
import { proto, prepareWAMessageMedia, generateMessageIDV2, jidNormalizedUser, getMediaKeys } from 'baileys';

// Limite do WhatsApp para o som da figurinha
export const LIMITE_SEGUNDOS = 10;
// Limite de tamanho de uma figurinha
const TAMANHO_MAXIMO = 990000;

const tmp = (ext) => path.join(os.tmpdir(), `figsom_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`);

function varint(n) {
  const bytes = [];
  while (n > 127) {
    bytes.push((n & 127) | 128);
    n >>>= 7;
  }
  bytes.push(n);
  return Buffer.from(bytes);
}

// Campo de protobuf do tipo "bytes" (tipo 2): etiqueta + tamanho + dados
function campo(numero, dados) {
  return Buffer.concat([varint((numero << 3) | 2), varint(dados.length), dados]);
}

// Quando a mensagem traz __figSom, o Baileys codifica o resto normalmente e o campo 134 vai no fim.
// O stickerMessage fica no objeto só para o Baileys marcar o envio como mídia do tipo figurinha.
let codificadorInstalado = false;
function instalarCodificador() {
  if (codificadorInstalado) return;
  codificadorInstalado = true;
  const original = proto.Message.encode;
  proto.Message.encode = function (m, w) {
    if (!m || !m.__figSom) return original.call(this, m, w);
    const { __figSom, stickerMessage, ...resto } = m;
    w = original.call(this, resto, w);
    return w.uint32((134 << 3) | 2).bytes(__figSom);
  };
}

// streamingSidecar do áudio: um HMAC-SHA256 truncado em 10 bytes para cada bloco de 64 KiB do arquivo cifrado,
// encadeado com os 16 bytes anteriores (o IV, no primeiro bloco). Refaz a cifragem com a mesma mediaKey do upload
// e confere o hash antes de confiar no resultado. (Formato descoberto por coelhobugado/whatsapp-figurinhas-com-som, MIT.)
async function criarSidecar(ogg, mediaKey, fileEncSha256) {
  const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(mediaKey), 'audio');
  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const cifrado = Buffer.concat([cipher.update(ogg), cipher.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(cifrado).digest().subarray(0, 10);
  const hash = crypto.createHash('sha256').update(cifrado).update(mac).digest();
  if (!hash.equals(Buffer.from(fileEncSha256))) throw new Error('O áudio cifrado não confere com o enviado ao servidor.');
  const partes = [];
  for (let ini = 0; ini < cifrado.length; ini += 65536) {
    const anterior = ini === 0 ? iv : cifrado.subarray(ini - 16, ini);
    const bloco = cifrado.subarray(ini, ini + 65536);
    partes.push(crypto.createHmac('sha256', macKey).update(anterior).update(bloco).digest().subarray(0, 10));
  }
  return Buffer.concat(partes);
}

function sondar(arquivo) {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(arquivo, (err, dados) => resolve(err ? null : dados));
  });
}

function rodar(entrada, saida, montar) {
  return new Promise((resolve, reject) => {
    montar(ffmpeg(entrada, { timeout: 60 }))
      .on('error', err => reject(err))
      .on('end', () => resolve())
      .save(saida);
  });
}

// Imagem ou vídeo → figurinha WebP 512x512 (vídeo: até 8 s, 15 quadros por segundo)
async function paraWebp(buffer, ehVideo) {
  const entrada = tmp(ehVideo ? 'mp4' : 'img');
  await fs.writeFile(entrada, buffer);
  try {
    const filtro = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba' + (ehVideo ? ',fps=15' : '');
    let qualidade = ehVideo ? 50 : 80;
    for (;;) {
      const saida = tmp('webp');
      await rodar(entrada, saida, f => f
        .outputOptions(['-vf', filtro, '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(qualidade),
          ...(ehVideo ? ['-loop', '0', '-an', '-t', '8'] : ['-frames:v', '1'])])
        .format('webp'));
      const webp = await fs.readFile(saida);
      await fs.unlink(saida).catch(() => {});
      if (webp.length <= TAMANHO_MAXIMO || qualidade <= 15) return webp;
      qualidade = Math.max(15, qualidade - 15);
    }
  } finally {
    await fs.unlink(entrada).catch(() => {});
  }
}

// Nome do pacote e autor que aparecem ao tocar na figurinha (opcional: precisa do node-webpmux)
async function escreverExif(webp, pacote, autor) {
  if (!pacote && !autor) return webp;
  try {
    const { default: webpmux } = await import('node-webpmux');
    const img = new webpmux.Image();
    await img.load(webp);
    const json = Buffer.from(JSON.stringify({ 'sticker-pack-id': `figsom-${Date.now()}`, 'sticker-pack-name': pacote || '', 'sticker-pack-publisher': autor || '', emojis: [] }));
    const cabecalho = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    const exif = Buffer.concat([cabecalho, json]);
    exif.writeUIntLE(json.length, 14, 4);
    img.exif = exif;
    return await img.save(null);
  } catch {
    return webp;
  }
}

// Qualquer áudio (ou vídeo com som) → ogg opus mono com no máximo 10 segundos.
// Se o arquivo não tiver som, dá o erro 'SEM_SOM'.
async function paraOpus(buffer) {
  const entrada = tmp('bin');
  const saida = tmp('ogg');
  await fs.writeFile(entrada, buffer);
  try {
    const info = await sondar(entrada);
    if (info && !info.streams?.some(st => st.codec_type === 'audio')) throw new Error('SEM_SOM');
    const durTotal = Math.min(LIMITE_SEGUNDOS, Number(info?.format?.duration) || LIMITE_SEGUNDOS);
    const fadeOut = Math.max(0, durTotal - 0.12).toFixed(3);
    await rodar(entrada, saida, f => f
      .noVideo()
      .audioChannels(1)
      .audioFrequency(48000)
      // first_pts=0: o Ogg precisa começar no instante zero. Se o som do vídeo começa deslocado, o WhatsApp pode
      // recusar tocar ("Não foi possível reproduzir o som da figurinha"). O filtro completa o começo com silêncio.
      .audioFilters(`aresample=async=1:first_pts=0,afade=t=in:d=0.02,afade=t=out:st=${fadeOut}:d=0.12`)
      .audioCodec('libopus')
      .audioBitrate('64k')
      .outputOptions(['-map', '0:a:0', '-sn', '-dn', '-application', 'audio', '-map_metadata', '-1'])
      .duration(LIMITE_SEGUNDOS)
      .format('ogg'));
    const ogg = await fs.readFile(saida);
    if (!ogg.length) throw new Error('Áudio vazio');
    const duracao = Number((await sondar(saida))?.format?.duration) || 0;
    const segundos = Math.max(1, Math.min(LIMITE_SEGUNDOS, Math.round(duracao)));
    return { ogg, segundos };
  } finally {
    await fs.unlink(entrada).catch(() => {});
    await fs.unlink(saida).catch(() => {});
  }
}

/**
 * Envia uma figurinha com som.
 * @param sock   o socket do Baileys (o que o makeWASocket devolve)
 * @param jid    a conversa (grupo ou pessoa)
 * @param midia  Buffer da imagem, do vídeo ou de uma figurinha WebP pronta
 * @param tipo   'image', 'video' ou 'sticker' (figurinha pronta, usada como está)
 * @param audio  Buffer do áudio (qualquer formato que o ffmpeg leia; vídeo com som também serve)
 * @param pacote / autor  textos da figurinha (opcional)
 * @param quoted mensagem a responder (opcional)
 */
export async function enviarFigurinhaSom(sock, jid, { midia, tipo = 'image', audio, pacote = '', autor = '' }, { quoted } = {}) {
  instalarCodificador();

  let webp = midia;
  if (tipo !== 'sticker') webp = await escreverExif(await paraWebp(midia, tipo === 'video'), pacote, autor);
  const animada = tipo === 'video' || (tipo === 'sticker' && webp.includes('ANIM'));
  const { ogg, segundos } = await paraOpus(audio);

  const upload = sock.waUploadToServer;
  const { stickerMessage } = await prepareWAMessageMedia({ sticker: webp, ...(animada ? { isAnimated: true, width: 512, height: 512 } : {}) }, { upload });
  const { audioMessage } = await prepareWAMessageMedia({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds: segundos }, { upload });

  if (animada) stickerMessage.isAnimated = true;
  try {
    audioMessage.streamingSidecar = await criarSidecar(ogg, audioMessage.mediaKey, audioMessage.fileEncSha256);
  } catch (e) {
    console.warn('[figsom] não consegui criar o streamingSidecar do áudio:', e?.message);
  }
  if (quoted?.key) {
    stickerMessage.contextInfo = {
      stanzaId: quoted.key.id,
      participant: quoted.key.fromMe ? jidNormalizedUser(sock.user?.id) : jidNormalizedUser(quoted.key.participant || quoted.key.remoteJid),
      quotedMessage: quoted.message
    };
  }

  const figurinha = Buffer.concat([
    Buffer.from(proto.Message.StickerMessage.encode(stickerMessage).finish()),
    campo(26, Buffer.from(proto.Message.AudioMessage.encode(audioMessage).finish()))
  ]);
  const futureProof = campo(1, campo(26, figurinha));

  const messageId = generateMessageIDV2(sock.user?.id);
  await sock.relayMessage(jid, { stickerMessage, __figSom: futureProof }, { messageId });
  return { messageId, segundos };
}
