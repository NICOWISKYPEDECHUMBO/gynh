import React, { useEffect, useMemo, useRef, useState } from 'react'
import { formatMoneyBR, parseRows, normalizeRaw } from './parser.js'

const LS_KEY = 'remessa_pdf_export_v2'

function safeJsonParse(s, fallback) {
  try { return JSON.parse(s) } catch { return fallback }
}

export default function App() {
  const [raw, setRaw] = useState('')
  const [rows, setRows] = useState([])
  const [leftovers, setLeftovers] = useState('')
  const [selected, setSelected] = useState(null)
  const [toast, setToast] = useState('')
  const printRef = useRef(null)

  useEffect(() => {
    const saved = safeJsonParse(localStorage.getItem(LS_KEY), null)
    if (saved?.raw) setRaw(saved.raw)
    if (Array.isArray(saved?.rows)) setRows(saved.rows)
    if (typeof saved?.leftovers === 'string') setLeftovers(saved.leftovers)
  }, [])

  useEffect(() => {
    localStorage.setItem(LS_KEY, JSON.stringify({ raw, rows, leftovers }))
  }, [raw, rows, leftovers])

  const meta = useMemo(() => {
    const guias = new Set(rows.map(r => r.guia).filter(Boolean))
    const remessas = new Set(rows.map(r => r.remessa).filter(Boolean))
    const convenios = new Set(rows.map(r => r.convenio).filter(Boolean))
    const total = rows.reduce((acc, r) => acc + (Number(r.valor) || 0), 0)

    const guia = guias.size === 1 ? Array.from(guias)[0] : (guias.size ? 'Várias' : '')
    const remessa = remessas.size === 1 ? Array.from(remessas)[0] : (remessas.size ? 'Várias' : '')
    const convenio = convenios.size === 1 ? Array.from(convenios)[0] : (convenios.size ? 'Vários' : '')

    return {
      guia,
      remessa,
      convenio,
      total,
      count: rows.length,
      multi: { guias: guias.size, remessas: remessas.size, convenios: convenios.size },
    }
  }, [rows])

  function showToast(msg) {
    setToast(msg)
    window.clearTimeout(showToast._t)
    showToast._t = window.setTimeout(() => setToast(''), 2200)
  }

  function handleParse() {
    const cleaned = normalizeRaw(raw)
    const { rows: parsed, leftovers: lf } = parseRows(cleaned)
    setLeftovers(lf)
    if (parsed.length) {
      setRows(prev => [...prev, ...parsed])
      setRaw('')
      showToast(`Adicionado: ${parsed.length} linha(s). Total agora: ${rows.length + parsed.length}.`)
    } else {
      showToast('Não consegui reconhecer nenhuma linha nesse formato.')
    }
  }

  function handleClear() {
    setRaw('')
    setRows([])
    setLeftovers('')
    setSelected(null)
    localStorage.removeItem(LS_KEY)
    showToast('Limpo. Voltamos ao caos organizado.')
  }

  async function exportPDF() {
    if (!rows.length) {
      showToast('Sem linhas para exportar.')
      return
    }

    // html2pdf.js renderiza como "print" (captura emojis melhor que PDF-texto puro).
    const el = printRef.current
    if (!el) return

    const html2pdfModule = await import('html2pdf.js')
    const html2pdf = html2pdfModule.default || html2pdfModule

    const fileName = meta.multi?.remessas > 1 || meta.multi?.guias > 1
      ? `remessas_multiplas_${new Date().toISOString().slice(0,10)}.pdf`
      : `remessa_${meta.remessa || 'sem_remessa'}_guia_${meta.guia || 'sem_guia'}.pdf`

    const opt = {
      margin:       [18, 18, 18, 18],
      filename:     fileName,
      image:        { type: 'jpeg', quality: 0.95 },
      html2canvas:  { scale: 2, useCORS: true },
      jsPDF:        { unit: 'pt', format: 'a4', orientation: 'portrait' },
      pagebreak:    { mode: ['css', 'legacy'] },
    }

    showToast('Gerando PDF… (sim, isso é literalmente o trabalho que você me pediu).')
    await html2pdf().set(opt).from(el).save()
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="title">Remessa → Tabela → PDF</div>
          <div className="subtitle">
            Cole o texto bruto e clique em <b>Adicionar abaixo</b>. Cada colada vira mais linhas no final da tabela.
          </div>
        </div>
        <div className="headerRight">
          <button className="btn" onClick={handleParse}>Adicionar abaixo</button>
          <button className="btn btnPrimary" onClick={exportPDF}>Exportar PDF</button>
          <button className="btn btnGhost" onClick={handleClear}>Limpar</button>
        </div>
      </header>

      <section className="panel">
        <div className="panelTitle">Entrada (colar aqui e adicionar)</div>
        <textarea
          className="textarea"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="Cole aqui… Ex: 2376434097 3752442 NOME PROCEDIMENTO R$ 10,93 GEAP Remessa: Lote: Documento: 237... Guia pronta para cobrança ⚪ (sem status)"
        />
        <div className="hint">
          Regra respeitada: o <b>1º número</b> vira <b>Guia</b> e o <b>2º número</b> vira <b>Remessa</b>.
          As colunas 🔍 e 💳 aparecem em <i>todas</i> as linhas no PDF.
          Dica: depois de adicionar, a caixa de texto limpa sozinha (pra você colar de novo sem esforço).
        </div>
      </section>

      <section className="panel">
        <div className="panelTitle">Resumo</div>
        <div className="metaGrid">
          <div className="metaCard">
            <div className="metaLabel">Guia</div>
            <div className="metaValue">{meta.guia || '—'}</div>
          </div>
          <div className="metaCard">
            <div className="metaLabel">Remessa</div>
            <div className="metaValue">{meta.remessa || '—'}</div>
          </div>
          <div className="metaCard">
            <div className="metaLabel">Convênio</div>
            <div className="metaValue">{meta.convenio || '—'}</div>
          </div>
          <div className="metaCard">
            <div className="metaLabel">Total</div>
            <div className="metaValue">{formatMoneyBR(meta.total || 0)}</div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panelTitle">Tabela</div>

        {!rows.length ? (
          <div className="empty">
            Nada parseado ainda. Cole os dados e clica em “Adicionar abaixo”.
          </div>
        ) : (
          <div className="tableWrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="iconCol">🔍</th>
                  <th className="iconCol">💳</th>
                  <th>Guia</th>
                  <th>Remessa</th>
                  <th>Beneficiário</th>
                  <th>Procedimento</th>
                  <th className="moneyCol">Valor</th>
                  <th>Convênio</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    <td className="iconCol">
                      <button className="iconBtn" title="Ver detalhes" onClick={() => setSelected(r)}>🔍</button>
                    </td>
                    <td className="iconCol">
                      <span className="iconBadge" title="Débito">💳</span>
                    </td>
                    <td className="mono">{r.guia}</td>
                    <td className="mono">{r.remessa}</td>
                    <td className="caps">{r.beneficiario}</td>
                    <td className="proc">{r.procedimento}</td>
                    <td className="moneyCol">{formatMoneyBR(r.valor)}</td>
                    <td className="mono">{r.convenio}</td>
                    <td className="status">{r.statusEmoji} ({r.statusLabel})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!!leftovers && rows.length === 0 && (
          <div className="leftovers">
            <div className="leftTitle">Texto não reconhecido (debug)</div>
            <div className="leftText">{leftovers}</div>
          </div>
        )}
      </section>

      {/* “PRINT AREA”: é isso que vira PDF. */}
      <div className="printArea" ref={printRef}>
        <div className="printHeader">
          <div className="printTitle">RELATÓRIO DE REMESSA</div>
          <div className="printMeta">
            <div><b>Guia:</b> {meta.guia || '—'}</div>
            <div><b>Remessa:</b> {meta.remessa || '—'}</div>
            <div><b>Convênio:</b> {meta.convenio || '—'}</div>
            <div><b>Total:</b> {formatMoneyBR(meta.total || 0)}</div>
            <div><b>Gerado em:</b> {new Date().toLocaleString('pt-BR')}</div>
          </div>
        </div>

        <table className="printTable">
          <thead>
            <tr>
              <th>🔍</th>
              <th>💳</th>
              <th>Guia</th>
              <th>Remessa</th>
              <th>Beneficiário</th>
              <th>Procedimento</th>
              <th>Valor</th>
              <th>Convênio</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td>🔍</td>
                <td>💳</td>
                <td>{r.guia}</td>
                <td>{r.remessa}</td>
                <td>{r.beneficiario}</td>
                <td>{r.procedimento}</td>
                <td>{formatMoneyBR(r.valor)}</td>
                <td>{r.convenio}</td>
                <td>{r.statusEmoji} ({r.statusLabel})</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="printFooter">
          <div>Observação: colunas 🔍 e 💳 são marcadores fixos por linha, como você pediu.</div>
        </div>
      </div>

      {selected && (
        <div className="modalOverlay" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modalTitle">Detalhes da linha</div>
            <div className="modalGrid">
              <div><span className="k">Guia:</span> <span className="v mono">{selected.guia}</span></div>
              <div><span className="k">Remessa:</span> <span className="v mono">{selected.remessa}</span></div>
              <div><span className="k">Beneficiário:</span> <span className="v">{selected.beneficiario}</span></div>
              <div><span className="k">Procedimento:</span> <span className="v">{selected.procedimento}</span></div>
              <div><span className="k">Valor:</span> <span className="v">{formatMoneyBR(selected.valor)}</span></div>
              <div><span className="k">Convênio:</span> <span className="v mono">{selected.convenio}</span></div>
              <div><span className="k">Documento:</span> <span className="v mono">{selected.documento}</span></div>
              <div><span className="k">Situação:</span> <span className="v">{selected.situacao}</span></div>
              <div><span className="k">Status:</span> <span className="v">{selected.statusEmoji} ({selected.statusLabel})</span></div>
            </div>
            <div className="modalActions">
              <button className="btn btnPrimary" onClick={() => setSelected(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
