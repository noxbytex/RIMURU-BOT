// Textos das mensagens do comando de música (play / ytmp3 / play2).
// As bordas são curtas e os textos longos quebram em linhas, para caber na bolha do WhatsApp.

const TOPO = '╭〔 🎧 𝐑𝐈𝐌𝐔𝐑𝐔 𝐌𝐔𝐒𝐈𝐂 〕╮'
const BASE = '╰━━━━━━━━━━━━━━╯'

// Quebra um texto em linhas de até `max` caracteres, sem cortar palavras (palavras gigantes são partidas).
function quebrar(texto, max) {
  const linhas = []
  let atual = ''
  for (let palavra of String(texto ?? '').replace(/\s+/g, ' ').trim().split(' ')) {
    while (palavra.length > max) {
      if (atual) { linhas.push(atual); atual = '' }
      linhas.push(palavra.slice(0, max))
      palavra = palavra.slice(max)
    }
    if (!palavra) continue
    if (!atual) atual = palavra
    else if ((atual + ' ' + palavra).length <= max) atual += ' ' + palavra
    else { linhas.push(atual); atual = palavra }
  }
  if (atual) linhas.push(atual)
  return linhas.length ? linhas : ['-']
}

// Campo "ícone rótulo: valor". Se não couber numa linha, o valor vai embaixo, quebrado.
function campo(icone, rotulo, valor) {
  const txt = String(valor ?? '').replace(/\s+/g, ' ').trim() || '-'
  if (rotulo.length + txt.length <= 25) return [`┊  ${icone} ${rotulo}: ${txt}`]
  return [`┊  ${icone} ${rotulo}:`, ...quebrar(txt, 26).map(l => `┊     ${l}`)]
}

export function musicSearchMsg(query) {
  return [
    TOPO,
    '┊',
    '♫ Pesquisando no YouTube...',
    '┊',
    ...quebrar(query, 28).map((l, i) => (i === 0 ? `♪ ${l}` : `   ${l}`)),
    '┊',
    '◌ Aguarde um momento...',
    '┊',
    BASE
  ].join('\n')
}

export function musicFoundMsg(data, views) {
  const link = data.videoId ? `https://youtu.be/${data.videoId}` : data.url
  return [
    TOPO,
    '',
    '   ♫ *MÚSICA ENCONTRADA*',
    '',
    '┊',
    ...campo('📌', 'Título', data.title),
    ...campo('👤', 'Canal', data.author?.name || 'Desconhecido'),
    ...campo('⏱', 'Duração', data.timestamp),
    ...campo('👁', 'Visualizações', views),
    '┊',
    '┊  ↳ Link:',
    link,
    '┊',
    '┊  🎧 Baixando e processando...',
    '',
    BASE
  ].join('\n')
}
