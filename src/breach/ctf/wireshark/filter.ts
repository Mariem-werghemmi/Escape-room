/**
 * Moteur de filtres d'affichage (sous-ensemble fidèle de la syntaxe Wireshark) :
 * lexer → parseur récursif → évaluation sur la table de champs d'un paquet.
 *
 *   ip.addr == 192.168.1.0/24 && !(dns or arp)
 *   http.request.method == "POST" and http.host contains "mnem"
 *   tcp.port in {80 443 8080}     frame contains "FRAG"     dns.qry.name matches "^[a-z0-9]{12}\."
 */
import { latin1 } from '../core/encoding'
import type { FieldValue, Packet } from './packet'

export type FieldType = 'proto' | 'ipv4' | 'uint' | 'string' | 'bool' | 'mac'

/** Champs connus (validation de la barre de filtre et autocomplétion). */
export const FIELDS: Record<string, FieldType> = {
  frame: 'proto', 'frame.number': 'uint', 'frame.len': 'uint', 'frame.time_relative': 'uint', 'frame.protocols': 'string',
  eth: 'proto', 'eth.src': 'mac', 'eth.dst': 'mac', 'eth.addr': 'mac', 'eth.type': 'uint',
  arp: 'proto', 'arp.opcode': 'uint', 'arp.src.proto_ipv4': 'ipv4', 'arp.dst.proto_ipv4': 'ipv4', 'arp.src.hw_mac': 'mac', 'arp.dst.hw_mac': 'mac',
  ip: 'proto', 'ip.src': 'ipv4', 'ip.dst': 'ipv4', 'ip.addr': 'ipv4', 'ip.ttl': 'uint', 'ip.proto': 'uint', 'ip.len': 'uint', 'ip.id': 'uint', 'ip.version': 'uint', 'ip.checksum': 'uint',
  icmp: 'proto', 'icmp.type': 'uint', 'icmp.seq': 'uint',
  tcp: 'proto', 'tcp.port': 'uint', 'tcp.srcport': 'uint', 'tcp.dstport': 'uint', 'tcp.stream': 'uint', 'tcp.len': 'uint', 'tcp.seq': 'uint', 'tcp.ack': 'uint',
  'tcp.flags': 'uint', 'tcp.flags.syn': 'bool', 'tcp.flags.ack': 'bool', 'tcp.flags.fin': 'bool', 'tcp.flags.reset': 'bool', 'tcp.flags.push': 'bool', 'tcp.window_size': 'uint',
  udp: 'proto', 'udp.port': 'uint', 'udp.srcport': 'uint', 'udp.dstport': 'uint', 'udp.length': 'uint',
  dns: 'proto', mdns: 'proto', 'dns.id': 'uint', 'dns.flags': 'uint', 'dns.flags.response': 'bool', 'dns.flags.rcode': 'uint', 'dns.qry.name': 'string', 'dns.qry.type': 'uint',
  'dns.a': 'ipv4', 'dns.txt': 'string', 'dns.resp.name': 'string', 'dns.count.answers': 'uint',
  tls: 'proto', 'tls.record.content_type': 'uint', 'tls.record.length': 'uint', 'tls.handshake.type': 'uint', 'tls.handshake.extensions_server_name': 'string', 'tls.app_data': 'uint',
  http: 'proto', 'http.request': 'bool', 'http.response': 'bool', 'http.request.method': 'string', 'http.request.uri': 'string', 'http.request.version': 'string',
  'http.response.code': 'uint', 'http.response.phrase': 'string', 'http.response.version': 'string', 'http.host': 'string', 'http.user_agent': 'string',
  'http.authorization': 'string', 'http.authbasic': 'string', 'http.cookie': 'string', 'http.set_cookie': 'string', 'http.content_type': 'string',
  'http.content_length': 'string', 'http.server': 'string', 'http.file_data': 'string',
  'urlencoded-form': 'proto', 'urlencoded-form.key': 'string', 'urlencoded-form.value': 'string',
  json: 'proto', 'json.value.string': 'string', 'data-text-lines': 'proto',
  ntp: 'proto', 'ntp.flags.mode': 'uint', ssdp: 'proto', dhcp: 'proto', 'dhcp.id': 'uint', 'dhcp.ip.your': 'ipv4', 'dhcp.hw.mac_addr': 'mac',
}

type Tok =
  | { t: 'lp' | 'rp' | 'lb' | 'rb' | 'comma' | 'and' | 'or' | 'not' | 'eof'; pos: number }
  | { t: 'op'; v: string; pos: number }
  | { t: 'word'; v: string; pos: number }
  | { t: 'str'; v: string; pos: number }

export class FilterError extends Error {
  constructor(
    message: string,
    public pos: number,
  ) {
    super(message)
  }
}

const OPS: Record<string, string> = { '==': '==', eq: '==', '!=': '!=', ne: '!=', '>': '>', gt: '>', '<': '<', lt: '<', '>=': '>=', ge: '>=', '<=': '<=', le: '<=', contains: 'contains', matches: 'matches', '~': 'matches' }

function lex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    const pos = i
    const single: Record<string, Tok['t']> = { '(': 'lp', ')': 'rp', '{': 'lb', '}': 'rb', ',': 'comma' }
    if (single[c]) {
      out.push({ t: single[c], pos } as Tok)
      i++
    } else if (src.startsWith('&&', i)) {
      out.push({ t: 'and', pos })
      i += 2
    } else if (src.startsWith('||', i)) {
      out.push({ t: 'or', pos })
      i += 2
    } else if (['==', '!=', '>=', '<='].some((o) => src.startsWith(o, i))) {
      out.push({ t: 'op', v: src.slice(i, i + 2), pos })
      i += 2
    } else if (c === '>' || c === '<' || c === '~') {
      out.push({ t: 'op', v: c, pos })
      i++
    } else if (c === '!') {
      out.push({ t: 'not', pos })
      i++
    }
    else if (c === '=') throw new FilterError('« = » n’est pas un opérateur : utilisez « == »', pos)
    else if (c === '"') {
      let j = i + 1
      let v = ''
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\' && j + 1 < src.length) {
          v += src[j + 1]
          j += 2
        } else v += src[j++]
      }
      if (j >= src.length) throw new FilterError('Chaîne non terminée (guillemet manquant)', pos)
      out.push({ t: 'str', v, pos })
      i = j + 1
    } else if (/[A-Za-z0-9_.:\-/]/.test(c)) {
      let j = i
      while (j < src.length && /[A-Za-z0-9_.:\-/]/.test(src[j])) j++
      const v = src.slice(i, j)
      const low = v.toLowerCase()
      if (low === 'and') out.push({ t: 'and', pos })
      else if (low === 'or') out.push({ t: 'or', pos })
      else if (low === 'not') out.push({ t: 'not', pos })
      else if (OPS[low] && /^[a-z]+$/.test(low)) out.push({ t: 'op', v: low, pos })
      else out.push({ t: 'word', v, pos })
      i = j
    } else throw new FilterError(`Caractère inattendu « ${c} »`, pos)
  }
  out.push({ t: 'eof', pos: src.length })
  return out
}

type Node =
  | { k: 'and' | 'or'; a: Node; b: Node }
  | { k: 'not'; a: Node }
  | { k: 'exists'; field: string }
  | { k: 'cmp'; field: string; op: string; value: string }
  | { k: 'in'; field: string; values: string[] }

function parse(src: string): Node {
  const toks = lex(src)
  let p = 0
  const peek = () => toks[p]
  const take = () => toks[p++]

  const field = (): string => {
    const t = take()
    if (t.t !== 'word') throw new FilterError('Champ ou protocole attendu', t.pos)
    if (!FIELDS[t.v]) throw new FilterError(`« ${t.v} » n’est ni un champ ni un protocole connu`, t.pos)
    return t.v
  }
  const value = (): string => {
    const t = take()
    if (t.t === 'word' || t.t === 'str') return t.v
    throw new FilterError('Valeur attendue', t.pos)
  }
  const primary = (): Node => {
    const t = peek()
    if (t.t === 'lp') {
      take()
      const n = or()
      if (take().t !== 'rp') throw new FilterError('Parenthèse fermante manquante', t.pos)
      return n
    }
    const f = field()
    const nx = peek()
    if (nx.t === 'op') {
      take()
      return { k: 'cmp', field: f, op: OPS[nx.v], value: value() }
    }
    if (nx.t === 'word' && nx.v.toLowerCase() === 'in') {
      take()
      if (take().t !== 'lb') throw new FilterError('« { » attendu après « in »', nx.pos)
      const values: string[] = []
      while (peek().t !== 'rb') {
        if (peek().t === 'comma') {
          take()
          continue
        }
        if (peek().t === 'eof') throw new FilterError('« } » manquant', nx.pos)
        values.push(value())
      }
      take()
      return { k: 'in', field: f, values }
    }
    return { k: 'exists', field: f }
  }
  const not = (): Node => {
    if (peek().t === 'not') {
      take()
      return { k: 'not', a: not() }
    }
    return primary()
  }
  const and = (): Node => {
    let a = not()
    while (peek().t === 'and') {
      take()
      a = { k: 'and', a, b: not() }
    }
    return a
  }
  const or = (): Node => {
    let a = and()
    while (peek().t === 'or') {
      take()
      a = { k: 'or', a, b: and() }
    }
    return a
  }
  const n = or()
  const end = peek()
  if (end.t !== 'eof') throw new FilterError('Expression inattendue après la fin du filtre', end.pos)
  return n
}

const ipToNum = (ip: string) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  if (parts.some((x) => x > 255)) return null
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
}

function compare(type: FieldType, actual: FieldValue, op: string, raw: string, packet: Packet): boolean {
  if (op === 'contains') {
    if (type === 'proto') return latin1(packet.bytes).includes(raw)
    return String(actual).includes(raw)
  }
  if (op === 'matches') {
    const target = type === 'proto' ? latin1(packet.bytes) : String(actual)
    return new RegExp(raw, 'i').test(target)
  }
  if (type === 'ipv4') {
    const [ip, bitsRaw] = raw.split('/')
    const want = ipToNum(ip)
    const have = ipToNum(String(actual))
    if (want === null || have === null) return false
    const bits = bitsRaw === undefined ? 32 : Number(bitsRaw)
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
    const eq = (have & mask) === (want & mask)
    return op === '==' ? eq : op === '!=' ? !eq : false
  }
  if (type === 'uint' || type === 'bool') {
    const want = raw.toLowerCase() === 'true' ? 1 : raw.toLowerCase() === 'false' ? 0 : Number(raw)
    const have = Number(actual)
    switch (op) {
      case '==':
        return have === want
      case '!=':
        return have !== want
      case '>':
        return have > want
      case '<':
        return have < want
      case '>=':
        return have >= want
      case '<=':
        return have <= want
    }
  }
  const a = String(actual)
  const b = type === 'mac' ? raw.toLowerCase().replace(/-/g, ':') : raw
  switch (op) {
    case '==':
      return a === b
    case '!=':
      return a !== b
    case '>':
      return a > b
    case '<':
      return a < b
    case '>=':
      return a >= b
    case '<=':
      return a <= b
  }
  return false
}

function validateValue(field: string, op: string, raw: string) {
  const type = FIELDS[field]
  if (op === 'matches') {
    try {
      new RegExp(raw)
    } catch {
      throw new FilterError(`Expression régulière invalide : ${raw}`, 0)
    }
    return
  }
  if (op === 'contains') return
  if (type === 'proto') throw new FilterError(`« ${field} » est un protocole : seuls « contains » et « matches » s’appliquent`, 0)
  if (type === 'ipv4') {
    const [ip, bits] = raw.split('/')
    if (ipToNum(ip) === null || (bits !== undefined && !(Number(bits) >= 0 && Number(bits) <= 32))) throw new FilterError(`« ${raw} » n’est pas une adresse IPv4 valide`, 0)
  }
  if ((type === 'uint' || type === 'bool') && !/^(0x[0-9a-f]+|\d+|true|false)$/i.test(raw)) throw new FilterError(`« ${raw} » n’est pas un nombre valide pour ${field}`, 0)
}

function evalNode(n: Node, p: Packet): boolean {
  switch (n.k) {
    case 'and':
      return evalNode(n.a, p) && evalNode(n.b, p)
    case 'or':
      return evalNode(n.a, p) || evalNode(n.b, p)
    case 'not':
      return !evalNode(n.a, p)
    case 'exists':
      return p.fields.has(n.field)
    case 'in': {
      const vals = p.fields.get(n.field) ?? []
      return vals.some((v) => n.values.some((w) => compare(FIELDS[n.field], v, '==', w, p)))
    }
    case 'cmp': {
      const type = FIELDS[n.field]
      if (type === 'proto') return p.fields.has(n.field) && compare(type, 1, n.op, n.value, p)
      const vals = p.fields.get(n.field) ?? []
      // Wireshark : « != » signifie « aucune occurrence égale »
      if (n.op === '!=') return vals.length > 0 && !vals.some((v) => compare(type, v, '==', n.value, p))
      return vals.some((v) => compare(type, v, n.op, n.value, p))
    }
  }
}

function collectValidation(n: Node) {
  if (n.k === 'and' || n.k === 'or') {
    collectValidation(n.a)
    collectValidation(n.b)
  } else if (n.k === 'not') collectValidation(n.a)
  else if (n.k === 'cmp') validateValue(n.field, n.op, n.value)
  else if (n.k === 'in') n.values.forEach((v) => validateValue(n.field, '==', v))
}

export type CompiledFilter = { ok: true; test: (p: Packet) => boolean; empty: boolean } | { ok: false; error: string; pos: number }

export function compileFilter(src: string): CompiledFilter {
  if (!src.trim()) return { ok: true, test: () => true, empty: true }
  try {
    const ast = parse(src)
    collectValidation(ast)
    return { ok: true, test: (p) => evalNode(ast, p), empty: false }
  } catch (e) {
    if (e instanceof FilterError) return { ok: false, error: e.message, pos: e.pos }
    return { ok: false, error: String(e), pos: 0 }
  }
}

/** Suggestions pour l'autocomplétion (dernier mot saisi). */
export function suggestFields(src: string, max = 8): string[] {
  const m = /([A-Za-z0-9_.-]+)$/.exec(src)
  if (!m) return []
  const prefix = m[1]
  return Object.keys(FIELDS)
    .filter((f) => f.startsWith(prefix) && f !== prefix)
    .slice(0, max)
}

/** Construit le filtre « Appliquer comme filtre » à partir d'un champ sélectionné. */
export function filterForField(abbrev: string, value: FieldValue): string {
  const type = FIELDS[abbrev]
  if (!type || type === 'proto') return abbrev
  if (type === 'string') return `${abbrev} == "${String(value).replace(/"/g, '\\"')}"`
  return `${abbrev} == ${value}`
}
