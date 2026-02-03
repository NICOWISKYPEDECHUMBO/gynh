// Parser robusto para o seu caos de texto.
// Regras pedidas:
// - 1º número = GUIA, 2º número = REMESSA
// - Aceita colagem com múltiplas linhas OU uma linha só
// - Aceita colunas separadas por TAB (ex.: colado de planilha)
// - Se o nome misturar com procedimento, tenta separar por grupo (mesma guia+remessa) e por dicas.

const STATUS_EMOJIS = ['⚪', '🟡', '🟢', '🔴']

export function normalizeRaw(text) {
  return (text || '')
    .replace(/\u00A0/g, ' ')
    .trim()
}

function parseMoneyBR(value) {
  const s = String(value || '').replace(/[^\d.,]/g, '')
  if (!s) return 0
  // "10,93" or "1.234,56"
  const n = s.replace(/\./g, '').replace(',', '.')
  const f = Number(n)
  return Number.isFinite(f) ? f : 0
}

function extractStatus(str) {
  const s = String(str || '').trim()
  if (!s) return { statusEmoji: '⚪', statusLabel: 'sem status', cleaned: '' }

  let idx = -1
  let emoji = null
  for (const e of STATUS_EMOJIS) {
    const i = s.indexOf(e)
    if (i !== -1 && (idx === -1 || i < idx)) {
      idx = i
      emoji = e
    }
  }
  if (idx === -1) {
    return { statusEmoji: '⚪', statusLabel: 'sem status', cleaned: s }
  }

  const before = s.slice(0, idx).trim()
  let after = s.slice(idx + emoji.length).trim()

  // "(sem status)" ou "Em Auditoria"
  let label = 'sem status'
  const paren = after.match(/^\(\s*([^)]+?)\s*\)/)
  if (paren) {
    label = paren[1].trim()
    after = after.slice(paren[0].length).trim()
  } else if (after) {
    // pega até o fim
    label = after.trim()
    after = ''
  }

  return { statusEmoji: emoji, statusLabel: label || 'sem status', cleaned: before.trim() }
}

function extractDocumentoSituacao(meta) {
  const m = String(meta || '')
  const docMatch = m.match(/Documento:\s*(\d+)/i)
  const documento = docMatch ? docMatch[1] : ''
  let afterDoc = ''
  if (docMatch) {
    afterDoc = m.slice(docMatch.index + docMatch[0].length).trim()
  } else {
    // às vezes não vem documento, então usa o meta inteiro
    afterDoc = m.trim()
  }

  const st = extractStatus(afterDoc)
  const situacao = (st.cleaned || '').replace(/\s+/g, ' ').trim()

  return {
    documento: documento || '',
    situacao: situacao || '',
    statusEmoji: st.statusEmoji,
    statusLabel: st.statusLabel,
  }
}

function isNumericId(s, minLen) {
  const t = String(s || '').trim()
  return new RegExp(`^\\d{${minLen || 1},}$`).test(t)
}

function parseTabDelimited(rawText) {
  if (!rawText.includes('\t')) return null

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const rows = []
  const rejected = []

  for (const line of lines) {
    const cols = line.split(/\t+/).map(c => c.trim())
    if (cols.length < 4) {
      rejected.push(line)
      continue
    }

    const guia = cols[0]
    const remessa = cols[1]
    if (!isNumericId(guia, 6) || !isNumericId(remessa, 4)) {
      // provavelmente cabeçalho
      rejected.push(line)
      continue
    }

    // Formato esperado (mais comum):
    // guia | remessa | beneficiário | procedimento | R$ valor | convênio | meta... | status...
    let beneficiario = cols[2] || ''
    let procedimento = cols[3] || ''

    let valorStr = ''
    let convenio = ''
    let meta = ''

    if (cols.length >= 6) {
      valorStr = cols[4] || ''
      convenio = cols[5] || ''
      meta = cols.slice(6).join(' ').trim()
    } else {
      // caso raro: veio sem valor/convênio em colunas separadas
      const rest = cols.slice(4).join(' ')
      meta = rest
    }

    const valor = parseMoneyBR(valorStr)
    const extra = extractDocumentoSituacao(meta)

    rows.push({
      guia,
      remessa,
      beneficiario: beneficiario.trim(),
      procedimento: procedimento.trim(),
      valor,
      convenio: convenio.trim(),
      documento: extra.documento || guia,
      situacao: extra.situacao,
      statusEmoji: extra.statusEmoji,
      statusLabel: extra.statusLabel,
      raw: line,
      _benefProc: `${beneficiario} ${procedimento}`.trim(), // só para fallback
    })
  }

  return { rows, leftovers: rejected.join('\n') }
}

const PROCEDURE_HINTS = new Set([
  'CLINICO', 'CLÍNICO', 'HEMOGRAMA', 'CREATININA', 'UREIA', 'URÉIA', 'GLICOSE',
  'CONSULTA', 'RETORNO', 'DOSAGEM', 'PESQUISA', 'CONTAGEM', 'FRAÇÕES', 'FRACOES',
  'ERITROGRAMA', 'LEUCOGRAMA', 'PLAQUETAS', 'ELETROCARDIOGRAMA', 'ECG', 'RX',
  'ULTRASSOM', 'TOMOGRAFIA', 'RESSONANCIA', 'RESSONÂNCIA', 'RAIO', 'RAIOS',
  'HEMOGRAMA', 'HEMOGRAMA', 'CLÍNICA', 'CLINICA'
])

function tokenize(s) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

function longestCommonPrefix(arrays) {
  if (!arrays.length) return []
  let prefix = arrays[0]
  for (let i = 1; i < arrays.length; i++) {
    const a = arrays[i]
    let j = 0
    while (j < prefix.length && j < a.length && prefix[j] === a[j]) j++
    prefix = prefix.slice(0, j)
    if (prefix.length === 0) break
  }
  return prefix
}

function guessSplitOneLine(benefProc) {
  const tokens = tokenize(benefProc)
  if (tokens.length <= 1) return { beneficiario: benefProc, procedimento: '' }

  // 1) corte por dica (palavra típica de procedimento)
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i]
    const norm = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    if (PROCEDURE_HINTS.has(t) || PROCEDURE_HINTS.has(norm)) {
      return {
        beneficiario: tokens.slice(0, i).join(' '),
        procedimento: tokens.slice(i).join(' ')
      }
    }
  }

  // 2) primeiro token com dígito ou pontuação forte costuma iniciar procedimento
  for (let i = 2; i < tokens.length; i++) {
    const t = tokens[i]
    if (/[0-9()\/-]/.test(t)) {
      return {
        beneficiario: tokens.slice(0, i).join(' '),
        procedimento: tokens.slice(i).join(' ')
      }
    }
  }

  // 3) fallback: assume nome até 4 palavras (porque a vida não dá garantias)
  const cut = Math.min(4, Math.max(2, tokens.length - 1))
  return {
    beneficiario: tokens.slice(0, cut).join(' '),
    procedimento: tokens.slice(cut).join(' ')
  }
}

function finalizeBenefProc(rows) {
  // Se já veio separado (tab), respeita.
  // Se estiver misturado, usa grupo por guia+remessa para achar prefixo comum (nome).
  const groups = new Map()
  for (const r of rows) {
    const key = `${r.guia}|${r.remessa}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r)
  }

  for (const group of groups.values()) {
    // Quando procedimento já existe e beneficiário já existe (tab), mantém.
    const needsSplit = group.some(r => (!r.procedimento || !r.beneficiario) || (r._benefProc && !r._splitDone))
    if (!needsSplit) continue

    // usa _benefProc se existir
    const tokenArrays = group.map(r => tokenize(r._benefProc || `${r.beneficiario} ${r.procedimento}`))

    if (group.length >= 2) {
      let prefix = longestCommonPrefix(tokenArrays)
      // Se prefixo muito curto, melhor não forçar
      if (prefix.length >= 2) {
        for (let i = 0; i < group.length; i++) {
          const r = group[i]
          const all = tokenArrays[i]
          r.beneficiario = prefix.join(' ')
          r.procedimento = all.slice(prefix.length).join(' ').trim() || r.procedimento || ''
          r._splitDone = true
        }
        continue
      }
    }

    // grupo com 1 linha (ou prefixo fraco): heurística
    for (const r of group) {
      const bp = r._benefProc || `${r.beneficiario} ${r.procedimento}`
      const gs = guessSplitOneLine(bp)
      r.beneficiario = (r.beneficiario || gs.beneficiario).trim()
      r.procedimento = (r.procedimento || gs.procedimento).trim()
      r._splitDone = true
    }
  }

  // limpeza de campos internos
  for (const r of rows) {
    delete r._benefProc
    delete r._splitDone
  }

  return rows
}

function parseChunked(rawText) {
  const raw = normalizeRaw(rawText)
  if (!raw) return { rows: [], leftovers: '' }

  // Mantém uma versão com espaços normalizados para varrer, mas preserva os chunks
  const text = rawText.replace(/\u00A0/g, ' ')
  const starts = []
  const reStart = /\b(\d{6,})\s+(\d{4,})\b/g
  let m
  while ((m = reStart.exec(text)) !== null) {
    starts.push({ index: m.index, guia: m[1], remessa: m[2] })
  }
  if (!starts.length) return { rows: [], leftovers: raw }

  const rows = []
  const rejectedChunks = []

  for (let i = 0; i < starts.length; i++) {
    const s = starts[i]
    const end = i + 1 < starts.length ? starts[i + 1].index : text.length
    const chunk = text.slice(s.index, end).trim().replace(/\s+/g, ' ')
    const guia = s.guia
    const remessa = s.remessa

    // valor
    const moneyMatch = chunk.match(/R\$\s*([\d.]+,\d{2})/)
    if (!moneyMatch) {
      rejectedChunks.push(chunk)
      continue
    }
    const valor = parseMoneyBR(moneyMatch[1])

    // convênio = primeira palavra de letras após o valor
    const afterMoney = chunk.slice(chunk.indexOf(moneyMatch[0]) + moneyMatch[0].length).trim()
    const convMatch = afterMoney.match(/^([A-ZÇÃÁÉÍÓÚÊÔÕ]{2,})\b/)
    const convenio = convMatch ? convMatch[1] : ''

    // benefProc = entre remessa e "R$"
    // pega o trecho após os dois ids
    const afterIds = chunk.replace(new RegExp(`^${guia}\\s+${remessa}\\s+`), '')
    const moneyPos = afterIds.indexOf(moneyMatch[0])
    const benefProc = moneyPos !== -1 ? afterIds.slice(0, moneyPos).trim() : afterIds.trim()

    // meta = após convênio
    const meta = convenio ? afterMoney.replace(new RegExp(`^${convenio}\\s+`), '') : afterMoney
    const extra = extractDocumentoSituacao(meta)

    rows.push({
      guia,
      remessa,
      beneficiario: '',
      procedimento: '',
      valor,
      convenio,
      documento: extra.documento || guia,
      situacao: extra.situacao,
      statusEmoji: extra.statusEmoji,
      statusLabel: extra.statusLabel,
      raw: chunk,
      _benefProc: benefProc,
    })
  }

  return { rows: finalizeBenefProc(rows), leftovers: rejectedChunks.join('\n') }
}

export function parseRows(rawText) {
  const tab = parseTabDelimited(rawText)
  if (tab && tab.rows.length) {
    return { rows: finalizeBenefProc(tab.rows), leftovers: tab.leftovers || '' }
  }
  return parseChunked(rawText)
}

export function formatMoneyBR(n) {
  try {
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  } catch {
    return `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`
  }
}
