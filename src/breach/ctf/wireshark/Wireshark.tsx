import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react'
import { fromBase64, hex, latin1 } from '../core/encoding'
import { compileFilter, filterForField, suggestFields } from './filter'
import type { FieldNode, Packet } from './packet'
import { toPcap } from './pcap'
import './wireshark.css'

interface Props {
  packets: Packet[]
  fileName: string
  epoch: number
}

type Dialog = { kind: 'follow'; stream: number } | { kind: 'bytes'; node: FieldNode; packet: Packet } | { kind: 'conversations' } | { kind: 'hierarchy' } | null
type SortKey = 'no' | 'time' | 'src' | 'dst' | 'protocol' | 'length' | 'info'

const ROW_H = 20

/** Clé de nœud stable dans l'arbre (chemin d'indices). */
const nodeKey = (path: number[]) => path.join('.')

function findDeepest(nodes: FieldNode[], offset: number, path: number[] = []): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.len > 0 && offset >= n.start && offset < n.start + n.len) {
      const deeper = n.children ? findDeepest(n.children, offset, [...path, i]) : null
      return deeper ?? [...path, i]
    }
  }
  return null
}
const nodeAt = (nodes: FieldNode[], path: number[]) => path.reduce<FieldNode | undefined>((n, i, k) => (k === 0 ? nodes[i] : n?.children?.[i]), undefined)

/** Réplique de l'interface de Wireshark (filtres d'affichage, 3 volets, outils d'analyse). */
export function Wireshark({ packets, fileName, epoch }: Props) {
  const [filterText, setFilterText] = useState('')
  const [applied, setApplied] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [selPath, setSelPath] = useState<number[] | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'no', dir: 1 })
  const [menu, setMenu] = useState<string | null>(null)
  const [ctx, setCtx] = useState<{ x: number; y: number; node: FieldNode | null; packet: Packet } | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [find, setFind] = useState({ mode: 'string' as 'filter' | 'string' | 'hex', text: '', status: '' })
  const [colorize, setColorize] = useState(true)
  const [suggest, setSuggest] = useState<string[]>([])
  const [scrollTop, setScrollTop] = useState(0)
  const [listH, setListH] = useState(300)
  const listRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const live = useMemo(() => compileFilter(filterText), [filterText])
  const compiled = useMemo(() => compileFilter(applied), [applied])
  const shown = useMemo(() => {
    const base = compiled.ok ? packets.filter(compiled.test) : packets
    const k = sort.key
    if (k === 'no') return sort.dir === 1 ? base : [...base].reverse()
    return [...base].sort((a, b) => {
      const va = k === 'length' ? a.bytes.length : a[k]
      const vb = k === 'length' ? b.bytes.length : b[k]
      return (va < vb ? -1 : va > vb ? 1 : a.no - b.no) * sort.dir
    })
  }, [packets, compiled, sort])
  const pkt = selected !== null ? packets[selected - 1] : null

  useEffect(() => {
    const el = listRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setListH(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const applyFilter = (f: string) => {
    setFilterText(f)
    setApplied(f)
    setSuggest([])
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }

  const selectPacket = (no: number, scroll = false) => {
    setSelected(no)
    setSelPath(null)
    if (scroll && listRef.current) {
      const idx = shown.findIndex((p) => p.no === no)
      if (idx >= 0) {
        const top = idx * ROW_H
        if (top < listRef.current.scrollTop || top > listRef.current.scrollTop + listRef.current.clientHeight - ROW_H * 2) listRef.current.scrollTop = Math.max(0, top - ROW_H * 3)
      }
    }
  }

  const onListKey = (e: RKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const idx = shown.findIndex((p) => p.no === selected)
    const next = shown[Math.min(shown.length - 1, Math.max(0, idx + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) selectPacket(next.no, true)
  }

  const toggle = (key: string) =>
    setExpanded((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })

  const runFind = () => {
    if (!find.text) return
    const startIdx = Math.max(0, shown.findIndex((p) => p.no === selected) + 1)
    const order = [...shown.slice(startIdx), ...shown.slice(0, startIdx)]
    let test: (p: Packet) => boolean
    if (find.mode === 'filter') {
      const c = compileFilter(find.text)
      if (!c.ok) {
        setFind({ ...find, status: c.error })
        return
      }
      test = c.test
    } else if (find.mode === 'hex') {
      const needle = find.text.replace(/[\s:]/g, '').toLowerCase()
      test = (p) => Array.from(p.bytes, (b) => hex(b)).join('').includes(needle)
    } else test = (p) => latin1(p.bytes).toLowerCase().includes(find.text.toLowerCase())
    const hit = order.find(test)
    if (hit) {
      selectPacket(hit.no, true)
      setFind({ ...find, status: `Trouvé : paquet ${hit.no}` })
    } else setFind({ ...find, status: 'Aucun paquet ne correspond.' })
  }

  const exportPcap = () => {
    const data = toPcap(packets, epoch)
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/vnd.tcpdump.pcap' }))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName.replace(/\.pcapng$/, '.pcap')
    a.click()
    URL.revokeObjectURL(url)
  }

  // Raccourcis façon Wireshark (dans l'outil uniquement)
  const onRootKey = (e: RKeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setFindOpen(true)
    }
    if (e.key === 'Escape' && (dialog || ctx || menu)) {
      e.stopPropagation()
      setDialog(null)
      setCtx(null)
      setMenu(null)
    }
  }

  const followStream = (p: Packet) => {
    if (p.stream !== undefined) {
      setDialog({ kind: 'follow', stream: p.stream })
      applyFilter(`tcp.stream == ${p.stream}`)
    }
  }

  const selNode = pkt && selPath ? nodeAt(pkt.tree, selPath) : undefined
  const hl = selNode && selNode.len > 0 ? { start: selNode.start, end: selNode.start + selNode.len } : null

  const menus: Record<string, { label: string; action: () => void; disabled?: boolean }[]> = {
    Fichier: [{ label: 'Exporter au format pcap…', action: exportPcap }],
    Éditer: [{ label: 'Trouver un paquet…  Ctrl+F', action: () => setFindOpen(true) }],
    Vue: [{ label: `${colorize ? '✓ ' : ''}Coloriser la liste des paquets`, action: () => setColorize((c) => !c) }],
    Analyser: [
      { label: 'Suivre › Flux TCP', action: () => pkt && followStream(pkt), disabled: pkt?.stream === undefined },
      { label: 'Appliquer comme filtre › Sélectionné', action: () => selNode?.abbrev && selNode.value !== undefined && applyFilter(filterForField(selNode.abbrev, selNode.value)), disabled: !selNode?.abbrev || selNode.value === undefined },
    ],
    Statistiques: [
      { label: 'Conversations', action: () => setDialog({ kind: 'conversations' }) },
      { label: 'Hiérarchie des protocoles', action: () => setDialog({ kind: 'hierarchy' }) },
    ],
  }

  // Liste virtualisée
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - 5)
  const last = Math.min(shown.length, Math.ceil((scrollTop + listH) / ROW_H) + 5)

  const renderTree = (nodes: FieldNode[], path: number[] = [], depth = 0): ReactNode[] =>
    nodes.flatMap((n, i) => {
      const p = [...path, i]
      const key = nodeKey(p)
      const open = expanded.has(key)
      const hasKids = !!n.children?.length
      const isSel = selPath && nodeKey(selPath) === key
      return [
        <div
          key={key}
          className={`ws-node ${isSel ? 'is-sel' : ''}`}
          style={{ paddingLeft: 6 + depth * 16 }}
          onClick={() => setSelPath(p)}
          onDoubleClick={() => hasKids && toggle(key)}
          onContextMenu={(e) => {
            e.preventDefault()
            setSelPath(p)
            const r = rootRef.current!.getBoundingClientRect()
            setCtx({ x: e.clientX - r.left, y: e.clientY - r.top, node: n, packet: pkt! })
          }}
        >
          <span
            className="ws-twisty"
            onClick={(e) => {
              e.stopPropagation()
              if (hasKids) toggle(key)
            }}
          >
            {hasKids ? (open ? '▾' : '▸') : ''}
          </span>
          {n.label}
        </div>,
        ...(open && n.children ? renderTree(n.children, p, depth + 1) : []),
      ]
    })

  const statusText = `Paquets : ${packets.length} · Affichés : ${shown.length} (${((shown.length / packets.length) * 100).toFixed(1)} %)`

  return (
    <div className="ws" ref={rootRef} onKeyDown={onRootKey} onClick={() => (setMenu(null), setCtx(null))}>
      <div className="ws-title">{fileName} — Wireshark</div>
      <nav className="ws-menubar">
        {Object.keys(menus).map((m) => (
          <div key={m} className="ws-menu">
            <button
              className={menu === m ? 'is-open' : ''}
              onClick={(e) => {
                e.stopPropagation()
                setMenu(menu === m ? null : m)
              }}
            >
              {m}
            </button>
            {menu === m && (
              <div className="ws-dropdown">
                {menus[m].map((it) => (
                  <button
                    key={it.label}
                    disabled={it.disabled}
                    onClick={() => {
                      it.action()
                      setMenu(null)
                    }}
                  >
                    {it.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="ws-toolbar">
        <button title="Trouver un paquet (Ctrl+F)" onClick={() => setFindOpen((o) => !o)}>
          Rechercher
        </button>
        <button title="Premier paquet" onClick={() => shown[0] && selectPacket(shown[0].no, true)}>
          |◀
        </button>
        <button title="Dernier paquet" onClick={() => shown.length && selectPacket(shown[shown.length - 1].no, true)}>
          ▶|
        </button>
        <button title="Suivre le flux TCP" disabled={pkt?.stream === undefined} onClick={() => pkt && followStream(pkt)}>
          Suivre le flux
        </button>
        <button title="Statistiques › Conversations" onClick={() => setDialog({ kind: 'conversations' })}>
          Conversations
        </button>
      </div>
      <form
        className="ws-filter"
        onSubmit={(e) => {
          e.preventDefault()
          if (live.ok) applyFilter(filterText)
        }}
      >
        <span className="ws-filter-label">Filtre</span>
        <div className="ws-filter-box">
          <input
            className={filterText ? (live.ok ? 'is-ok' : 'is-bad') : ''}
            value={filterText}
            spellCheck={false}
            autoComplete="off"
            placeholder="Appliquer un filtre d’affichage… <Ctrl-/>"
            aria-label="Filtre d’affichage"
            onChange={(e) => {
              setFilterText(e.target.value)
              setSuggest(suggestFields(e.target.value))
            }}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && suggest.length) {
                e.preventDefault()
                setFilterText(filterText.replace(/[A-Za-z0-9_.-]+$/, suggest[0]))
                setSuggest([])
              }
            }}
            onBlur={() => window.setTimeout(() => setSuggest([]), 150)}
          />
          {suggest.length > 0 && (
            <div className="ws-suggest">
              {suggest.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    setFilterText(filterText.replace(/[A-Za-z0-9_.-]+$/, s))
                    setSuggest([])
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="ws-clear" title="Effacer" onClick={() => applyFilter('')}>
          ×
        </button>
        <button type="submit" className="ws-apply" disabled={!live.ok} title="Appliquer">
          →
        </button>
      </form>
      {!live.ok && filterText && <div className="ws-filter-err">{live.error}</div>}
      {findOpen && (
        <form
          className="ws-find"
          onSubmit={(e) => {
            e.preventDefault()
            runFind()
          }}
        >
          <select value={find.mode} onChange={(e) => setFind({ ...find, mode: e.target.value as typeof find.mode, status: '' })} aria-label="Type de recherche">
            <option value="filter">Filtre d’affichage</option>
            <option value="string">Chaîne</option>
            <option value="hex">Valeur hexadécimale</option>
          </select>
          <input value={find.text} onChange={(e) => setFind({ ...find, text: e.target.value, status: '' })} spellCheck={false} aria-label="Rechercher" autoFocus />
          <button type="submit">Rechercher</button>
          <button type="button" onClick={() => setFindOpen(false)}>
            Annuler
          </button>
          <span className="ws-find-status">{find.status}</span>
        </form>
      )}

      <div className="ws-panes">
        <div className="ws-list-head">
          {(
            [
              ['no', 'N°'],
              ['time', 'Temps'],
              ['src', 'Source'],
              ['dst', 'Destination'],
              ['protocol', 'Protocole'],
              ['length', 'Longueur'],
              ['info', 'Info'],
            ] as [SortKey, string][]
          ).map(([k, l]) => (
            <button key={k} className={`c-${k}`} onClick={() => setSort({ key: k, dir: sort.key === k ? (-sort.dir as 1 | -1) : 1 })}>
              {l}
              {sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
            </button>
          ))}
        </div>
        <div className="ws-list" ref={listRef} tabIndex={0} onKeyDown={onListKey} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
          <div style={{ height: shown.length * ROW_H, position: 'relative' }}>
            {shown.slice(first, last).map((p, i) => (
              <div
                key={p.no}
                className={`ws-row ${colorize ? `col-${p.color}` : ''} ${p.no === selected ? 'is-sel' : ''}`}
                style={{ top: (first + i) * ROW_H }}
                onClick={() => selectPacket(p.no)}
                onDoubleClick={() => followStream(p)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  selectPacket(p.no)
                  const r = rootRef.current!.getBoundingClientRect()
                  setCtx({ x: e.clientX - r.left, y: e.clientY - r.top, node: null, packet: p })
                }}
              >
                <span className="c-no">{p.no}</span>
                <span className="c-time">{p.time.toFixed(6)}</span>
                <span className="c-src">{p.src}</span>
                <span className="c-dst">{p.dst}</span>
                <span className="c-protocol">{p.protocol}</span>
                <span className="c-length">{p.bytes.length}</span>
                <span className="c-info">{p.info}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="ws-details">{pkt ? renderTree(pkt.tree) : <p className="ws-empty">Sélectionnez un paquet.</p>}</div>
        <div className="ws-bytes">
          {pkt &&
            Array.from({ length: Math.ceil(pkt.bytes.length / 16) }, (_, r) => (
              <div key={r} className="ws-hexrow">
                <span className="ws-off">{hex(r * 16, 4)}</span>
                <span className="ws-hex">
                  {Array.from(pkt.bytes.slice(r * 16, r * 16 + 16), (b, j) => {
                    const off = r * 16 + j
                    const on = hl && off >= hl.start && off < hl.end
                    return (
                      <span key={j} className={on ? 'is-hl' : ''} onClick={() => setSelPath(findDeepest(pkt.tree.slice(1), off)?.map((x, k) => (k === 0 ? x + 1 : x)) ?? null)}>
                        {hex(b)}
                      </span>
                    )
                  })}
                </span>
                <span className="ws-ascii">
                  {Array.from(pkt.bytes.slice(r * 16, r * 16 + 16), (b, j) => {
                    const off = r * 16 + j
                    const on = hl && off >= hl.start && off < hl.end
                    return (
                      <span key={j} className={on ? 'is-hl' : ''}>
                        {b >= 32 && b < 127 ? String.fromCharCode(b) : '.'}
                      </span>
                    )
                  })}
                </span>
              </div>
            ))}
        </div>
      </div>
      <div className="ws-status">
        <span className="ws-dot" />
        <span>{fileName}</span>
        <span>{statusText}</span>
        <span>Profil : Default</span>
      </div>

      {ctx && (
        <div className="ws-ctx" style={{ left: ctx.x, top: ctx.y }} onClick={(e) => e.stopPropagation()}>
          {ctx.node?.abbrev && ctx.node.value !== undefined && (
            <>
              <button onClick={() => (applyFilter(filterForField(ctx.node!.abbrev!, ctx.node!.value!)), setCtx(null))}>Appliquer comme filtre › Sélectionné</button>
              <button onClick={() => (applyFilter(`!(${filterForField(ctx.node!.abbrev!, ctx.node!.value!)})`), setCtx(null))}>Appliquer comme filtre › Non sélectionné</button>
              <button onClick={() => (setFilterText(filterForField(ctx.node!.abbrev!, ctx.node!.value!)), setCtx(null))}>Préparer comme filtre</button>
              <button onClick={() => (void navigator.clipboard?.writeText(String(ctx.node!.value)), setCtx(null))}>Copier › Valeur</button>
            </>
          )}
          {ctx.node && ctx.node.len > 0 && <button onClick={() => (setDialog({ kind: 'bytes', node: ctx.node!, packet: ctx.packet }), setCtx(null))}>Afficher les octets du paquet…</button>}
          {ctx.packet.stream !== undefined && <button onClick={() => (followStream(ctx.packet), setCtx(null))}>Suivre › Flux TCP</button>}
          {!ctx.node && (
            <button onClick={() => (applyFilter(`ip.addr == ${ctx.packet.src}`), setCtx(null))} disabled={!ctx.packet.fields.has('ip')}>
              Conversation › ip.addr == {ctx.packet.src}
            </button>
          )}
        </div>
      )}

      {dialog && (
        <div className="ws-dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
          <DialogBody dialog={dialog} packets={packets} onFilter={(f) => applyFilter(f)} onClose={() => setDialog(null)} />
        </div>
      )}
    </div>
  )
}

function DialogBody({ dialog, packets, onFilter, onClose }: { dialog: NonNullable<Dialog>; packets: Packet[]; onFilter: (f: string) => void; onClose: () => void }) {
  const [decode, setDecode] = useState<'none' | 'base64'>('none')
  const [showAs, setShowAs] = useState<'ascii' | 'hex'>('ascii')
  const [selConv, setSelConv] = useState<number | null>(null)

  if (dialog.kind === 'follow') {
    const segs = packets.filter((p) => p.stream === dialog.stream && p.payload?.length)
    const tls = segs.some((p) => p.fields.has('tls'))
    return (
      <>
        <header>
          Suivre le flux TCP (tcp.stream eq {dialog.stream}){tls && ' — données chiffrées (TLS)'}
        </header>
        <div className="ws-follow">
          {segs.map((p) => (
            <pre key={p.no} className={p.fromClient ? 'is-client' : 'is-server'}>
              {latin1(p.payload!).replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '.')}
            </pre>
          ))}
        </div>
        <footer>
          <span className="ws-legend">
            <i className="is-client" /> client → serveur · <i className="is-server" /> serveur → client
          </span>
          <button onClick={onClose}>Fermer</button>
        </footer>
      </>
    )
  }

  if (dialog.kind === 'bytes') {
    const raw = dialog.packet.bytes.slice(dialog.node.start, dialog.node.start + dialog.node.len)
    let data: Uint8Array | null = raw
    if (decode === 'base64') data = fromBase64(latin1(raw))
    const text = !data ? 'Erreur : ces octets ne sont pas du Base64 valide.' : showAs === 'hex' ? Array.from(data, (b) => hex(b)).join(' ') : new TextDecoder('utf-8', { fatal: false }).decode(data).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '.')
    return (
      <>
        <header>Afficher les octets du paquet — {dialog.node.label.slice(0, 60)}</header>
        <div className="ws-bytes-opts">
          <label>
            Décoder en
            <select value={decode} onChange={(e) => setDecode(e.target.value as 'none' | 'base64')}>
              <option value="none">Aucun</option>
              <option value="base64">Base64</option>
            </select>
          </label>
          <label>
            Afficher en
            <select value={showAs} onChange={(e) => setShowAs(e.target.value as 'ascii' | 'hex')}>
              <option value="ascii">ASCII</option>
              <option value="hex">Vidage hexadécimal</option>
            </select>
          </label>
          <span>{data?.length ?? 0} octets</span>
        </div>
        <pre className="ws-bytes-out">{text}</pre>
        <footer>
          <button onClick={() => void navigator.clipboard?.writeText(text)}>Copier</button>
          <button onClick={onClose}>Fermer</button>
        </footer>
      </>
    )
  }

  if (dialog.kind === 'conversations') {
    const map = new Map<string, { a: string; b: string; packets: number; bytes: number; start: number; end: number }>()
    for (const p of packets) {
      if (!p.fields.has('ip')) continue
      const [a, b] = [p.src, p.dst].sort()
      const k = `${a}|${b}`
      const c = map.get(k) ?? { a, b, packets: 0, bytes: 0, start: p.time, end: p.time }
      c.packets++
      c.bytes += p.bytes.length
      c.end = p.time
      map.set(k, c)
    }
    const rows = [...map.values()].sort((x, y) => y.packets - x.packets)
    return (
      <>
        <header>Conversations IPv4 · {rows.length}</header>
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th>Adresse A</th>
                <th>Adresse B</th>
                <th>Paquets</th>
                <th>Octets</th>
                <th>Début (s)</th>
                <th>Durée (s)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={i} className={selConv === i ? 'is-sel' : ''} onClick={() => setSelConv(i)} onDoubleClick={() => onFilter(`ip.addr == ${c.a} && ip.addr == ${c.b}`)}>
                  <td>{c.a}</td>
                  <td>{c.b}</td>
                  <td>{c.packets}</td>
                  <td>{c.bytes}</td>
                  <td>{c.start.toFixed(3)}</td>
                  <td>{(c.end - c.start).toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer>
          <button disabled={selConv === null} onClick={() => selConv !== null && onFilter(`ip.addr == ${rows[selConv].a} && ip.addr == ${rows[selConv].b}`)}>
            Appliquer comme filtre
          </button>
          <button onClick={onClose}>Fermer</button>
        </footer>
      </>
    )
  }

  const counts = new Map<string, number>()
  for (const p of packets) for (const proto of String(p.fields.get('frame.protocols')?.[0] ?? '').split(':')) counts.set(proto, (counts.get(proto) ?? 0) + 1)
  return (
    <>
      <header>Hiérarchie des protocoles</header>
      <div className="ws-table-wrap">
        <table className="ws-table">
          <thead>
            <tr>
              <th>Protocole</th>
              <th>Paquets</th>
              <th>% des paquets</th>
            </tr>
          </thead>
          <tbody>
            {[...counts.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <tr key={k} onDoubleClick={() => onFilter(k)}>
                  <td>{k}</td>
                  <td>{v}</td>
                  <td>{((v / packets.length) * 100).toFixed(1)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <footer>
        <button onClick={onClose}>Fermer</button>
      </footer>
    </>
  )
}
