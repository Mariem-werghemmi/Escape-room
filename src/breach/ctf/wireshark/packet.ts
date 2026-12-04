/**
 * Construction octet par octet de trames Ethernet réalistes et dissection façon Wireshark :
 * chaque nœud de l'arbre connaît sa plage d'octets (surlignage hexadécimal) et alimente
 * la table des champs utilisée par le moteur de filtres.
 */
import { fromLatin1, hex, latin1, utf8 } from '../core/encoding'

export type FieldValue = string | number

export interface FieldNode {
  label: string
  abbrev?: string
  value?: FieldValue
  start: number
  len: number
  children?: FieldNode[]
}

export type ColorRule = 'tcp' | 'tcp-flag' | 'tcp-rst' | 'udp' | 'http' | 'dns' | 'arp' | 'icmp' | 'tls'

export interface Packet {
  no: number
  time: number
  bytes: Uint8Array
  tree: FieldNode[]
  fields: Map<string, FieldValue[]>
  src: string
  dst: string
  protocol: string
  info: string
  color: ColorRule
  /** Flux TCP (Analyser › Suivre) */
  stream?: number
  /** Données applicatives et sens (client → serveur ?) pour « Suivre le flux » */
  payload?: Uint8Array
  fromClient?: boolean
}

export interface Endpoint {
  mac: string
  ip: string
}

export type AppSpec =
  | { kind: 'http'; text: string }
  | { kind: 'dns'; id: number; response: boolean; qname: string; qtype: 'A' | 'TXT' | 'PTR' | 'AAAA'; answers?: string[]; rcode?: number; mdns?: boolean }
  | { kind: 'tls'; type: 'client_hello' | 'server_hello' | 'app'; sni?: string; length?: number; seed?: number }
  | { kind: 'ntp'; mode: 3 | 4 }
  | { kind: 'ssdp'; text: string }
  | { kind: 'dhcp'; msg: 'Discover' | 'Request' | 'ACK'; xid: number; clientMac: string; yiaddr: string }

export interface FrameSpec {
  time: number
  srcMac: string
  dstMac: string
  arp?: { op: 1 | 2; senderMac: string; senderIp: string; targetMac: string; targetIp: string }
  ip?: { src: string; dst: string; ttl?: number; id?: number }
  tcp?: { sport: number; dport: number; seq: number; ack: number; flags: { syn?: boolean; ack?: boolean; fin?: boolean; psh?: boolean; rst?: boolean }; win?: number }
  udp?: { sport: number; dport: number }
  icmp?: { type: 0 | 8; id: number; seq: number }
  app?: AppSpec
  /** Renseignés par le générateur : flux TCP et sens */
  stream?: number
  fromClient?: boolean
  isn?: number
}

// ——— Aides d'encodage ———

class Writer {
  bytes: number[] = []
  get pos() {
    return this.bytes.length
  }
  u8(v: number) {
    this.bytes.push(v & 0xff)
  }
  u16(v: number) {
    this.u8(v >> 8)
    this.u8(v)
  }
  u32(v: number) {
    this.u16(Math.floor(v / 65536))
    this.u16(v & 0xffff)
  }
  raw(b: ArrayLike<number>) {
    for (let i = 0; i < b.length; i++) this.bytes.push(b[i] & 0xff)
  }
  set16(at: number, v: number) {
    this.bytes[at] = (v >> 8) & 0xff
    this.bytes[at + 1] = v & 0xff
  }
}

const macBytes = (m: string) => m.split(':').map((x) => parseInt(x, 16))
const ipBytes = (ip: string) => ip.split('.').map(Number)
const OUI: Record<string, string> = { 'b8:27:eb': 'Raspberr', 'f8:bc:12': 'Dell', '3c:d9:2b': 'HewlettP', '00:1b:54': 'Cisco', '00:50:56': 'VMware', 'a4:5e:60': 'Apple' }
export function macLabel(m: string) {
  if (m === 'ff:ff:ff:ff:ff:ff') return 'Broadcast'
  if (m.startsWith('01:00:5e')) return `IPv4mcast_${m.slice(9)}`
  const v = OUI[m.slice(0, 8)]
  return v ? `${v}_${m.slice(9)}` : m
}

function ipChecksum(b: number[], start: number, len: number) {
  let sum = 0
  for (let i = start; i < start + len; i += 2) sum += (b[i] << 8) + (b[i + 1] ?? 0)
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16)
  return ~sum & 0xffff
}

function dnsName(w: Writer, name: string) {
  for (const label of name.split('.')) {
    const b = utf8(label)
    w.u8(b.length)
    w.raw(b)
  }
  w.u8(0)
}

const QTYPE = { A: 1, PTR: 12, TXT: 16, AAAA: 28 } as const

// ——— Dissection ———

class Dissection {
  tree: FieldNode[] = []
  fields = new Map<string, FieldValue[]>()
  add(abbrev: string, value: FieldValue) {
    const arr = this.fields.get(abbrev)
    if (arr) arr.push(value)
    else this.fields.set(abbrev, [value])
  }
  /** Ajoute un champ à un nœud parent et à la table des champs. */
  field(parent: FieldNode, label: string, abbrev: string | undefined, value: FieldValue | undefined, start: number, len: number, children?: FieldNode[]) {
    const node: FieldNode = { label, abbrev, value, start, len, children }
    ;(parent.children ??= []).push(node)
    if (abbrev && value !== undefined) this.add(abbrev, value)
    return node
  }
  proto(label: string, abbrev: string, start: number, len: number) {
    const node: FieldNode = { label, abbrev, start, len, children: [] }
    this.tree.push(node)
    this.add(abbrev, 1)
    return node
  }
}

function parseHttp(text: string) {
  const sep = text.indexOf('\r\n\r\n')
  const head = sep >= 0 ? text.slice(0, sep) : text
  const body = sep >= 0 ? text.slice(sep + 4) : ''
  const [first, ...headerLines] = head.split('\r\n')
  const headers = headerLines.map((l) => {
    const i = l.indexOf(':')
    return { name: l.slice(0, i), value: l.slice(i + 1).trim(), line: l }
  })
  return { first, headers, body, headLen: head.length + (sep >= 0 ? 4 : 0) }
}

const HTTP_HEADER_FIELDS: Record<string, string> = {
  host: 'http.host',
  'user-agent': 'http.user_agent',
  authorization: 'http.authorization',
  cookie: 'http.cookie',
  'content-type': 'http.content_type',
  'content-length': 'http.content_length',
  server: 'http.server',
  'set-cookie': 'http.set_cookie',
}

/** Construit la trame et sa dissection. `no` = numéro de trame. */
export function buildPacket(spec: FrameSpec, no: number): Packet {
  const w = new Writer()
  const d = new Dissection()
  const protocols: string[] = ['eth', 'ethertype']

  // Ethernet II
  w.raw(macBytes(spec.dstMac))
  w.raw(macBytes(spec.srcMac))
  w.u16(spec.arp ? 0x0806 : 0x0800)
  const eth = d.proto(`Ethernet II, Src: ${macLabel(spec.srcMac)} (${spec.srcMac}), Dst: ${macLabel(spec.dstMac)} (${spec.dstMac})`, 'eth', 0, 14)
  d.field(eth, `Destination: ${macLabel(spec.dstMac)} (${spec.dstMac})`, 'eth.dst', spec.dstMac, 0, 6)
  d.field(eth, `Source: ${macLabel(spec.srcMac)} (${spec.srcMac})`, 'eth.src', spec.srcMac, 6, 6)
  d.add('eth.addr', spec.dstMac)
  d.add('eth.addr', spec.srcMac)
  d.field(eth, `Type: ${spec.arp ? 'ARP (0x0806)' : 'IPv4 (0x0800)'}`, 'eth.type', spec.arp ? 0x0806 : 0x0800, 12, 2)

  let protocol = 'Ethernet'
  let info = ''
  let color: ColorRule = 'udp'
  let src = macLabel(spec.srcMac)
  let dst = macLabel(spec.dstMac)
  let payload: Uint8Array | undefined

  if (spec.arp) {
    const a = spec.arp
    const s = w.pos
    w.u16(1)
    w.u16(0x0800)
    w.u8(6)
    w.u8(4)
    w.u16(a.op)
    w.raw(macBytes(a.senderMac))
    w.raw(ipBytes(a.senderIp))
    w.raw(macBytes(a.targetMac))
    w.raw(ipBytes(a.targetIp))
    const n = d.proto(`Address Resolution Protocol (${a.op === 1 ? 'request' : 'reply'})`, 'arp', s, 28)
    d.field(n, `Opcode: ${a.op === 1 ? 'request (1)' : 'reply (2)'}`, 'arp.opcode', a.op, s + 6, 2)
    d.field(n, `Sender MAC address: ${macLabel(a.senderMac)} (${a.senderMac})`, 'arp.src.hw_mac', a.senderMac, s + 8, 6)
    d.field(n, `Sender IP address: ${a.senderIp}`, 'arp.src.proto_ipv4', a.senderIp, s + 14, 4)
    d.field(n, `Target MAC address: ${a.targetMac}`, 'arp.dst.hw_mac', a.targetMac, s + 18, 6)
    d.field(n, `Target IP address: ${a.targetIp}`, 'arp.dst.proto_ipv4', a.targetIp, s + 24, 4)
    protocols.push('arp')
    protocol = 'ARP'
    color = 'arp'
    info = a.op === 1 ? `Who has ${a.targetIp}? Tell ${a.senderIp}` : `${a.senderIp} is at ${a.senderMac}`
  } else if (spec.ip) {
    const ip = spec.ip
    const ipStart = w.pos
    const protoNum = spec.tcp ? 6 : spec.udp ? 17 : 1
    w.u8(0x45)
    w.u8(0)
    w.u16(0) // longueur totale (complétée plus bas)
    w.u16(ip.id ?? (no * 7919) & 0xffff)
    w.u16(0x4000)
    w.u8(ip.ttl ?? 64)
    w.u8(protoNum)
    w.u16(0)
    w.raw(ipBytes(ip.src))
    w.raw(ipBytes(ip.dst))
    const ipNode = d.proto(`Internet Protocol Version 4, Src: ${ip.src}, Dst: ${ip.dst}`, 'ip', ipStart, 20)
    protocols.push('ip')
    src = ip.src
    dst = ip.dst

    // Charge applicative (construite d'abord pour connaître sa taille)
    const appW = new Writer()
    const app = spec.app
    if (app?.kind === 'http' || app?.kind === 'ssdp') appW.raw(utf8(app.text))
    else if (app?.kind === 'dns') {
      appW.u16(app.id)
      appW.u16(app.response ? (app.mdns ? 0x8400 : 0x8180) | (app.rcode ?? 0) : app.mdns ? 0x0000 : 0x0100)
      appW.u16(1)
      appW.u16(app.answers?.length ?? 0)
      appW.u16(0)
      appW.u16(0)
      dnsName(appW, app.qname)
      appW.u16(QTYPE[app.qtype])
      appW.u16(1)
      for (const ans of app.answers ?? []) {
        appW.u16(0xc00c)
        appW.u16(QTYPE[app.qtype])
        appW.u16(1)
        appW.u32(app.mdns ? 120 : 300)
        if (app.qtype === 'A') {
          appW.u16(4)
          appW.raw(ipBytes(ans))
        } else {
          const b = utf8(ans)
          appW.u16(b.length + 1)
          appW.u8(b.length)
          appW.raw(b)
        }
      }
    } else if (app?.kind === 'tls') {
      if (app.type === 'app') {
        const len = app.length ?? 512
        appW.u8(23)
        appW.u16(0x0303)
        appW.u16(len)
        let x = (app.seed ?? no) * 2654435761
        for (let i = 0; i < len; i++) {
          x = (x * 1103515245 + 12345) >>> 0
          appW.u8(x >>> 24)
        }
      } else {
        const sni = utf8(app.sni ?? '')
        const ext = new Writer()
        if (app.type === 'client_hello' && sni.length) {
          ext.u16(0) // server_name
          ext.u16(sni.length + 5)
          ext.u16(sni.length + 3)
          ext.u8(0)
          ext.u16(sni.length)
          ext.raw(sni)
        }
        ext.u16(0x002b) // supported_versions
        ext.u16(app.type === 'client_hello' ? 3 : 2)
        if (app.type === 'client_hello') ext.u8(2)
        ext.u16(0x0304)
        const hs = new Writer()
        hs.u16(0x0303)
        for (let i = 0; i < 32; i++) hs.u8((no * 31 + i * 17) & 0xff)
        hs.u8(0)
        if (app.type === 'client_hello') {
          hs.u16(2)
          hs.u16(0x1301)
          hs.u8(1)
          hs.u8(0)
        } else {
          hs.u16(0x1301)
          hs.u8(0)
        }
        hs.u16(ext.bytes.length)
        hs.raw(ext.bytes)
        appW.u8(22)
        appW.u16(0x0301)
        appW.u16(hs.bytes.length + 4)
        appW.u8(app.type === 'client_hello' ? 1 : 2)
        appW.u8(0)
        appW.u16(hs.bytes.length)
        appW.raw(hs.bytes)
      }
    } else if (app?.kind === 'ntp') {
      appW.u8(app.mode === 3 ? 0x23 : 0x24)
      for (let i = 1; i < 48; i++) appW.u8(i < 4 ? [0, 6, 0xec][i - 1] : (no * 13 + i * 7) & 0xff)
    } else if (app?.kind === 'dhcp') {
      appW.u8(app.msg === 'ACK' ? 2 : 1)
      appW.u8(1)
      appW.u8(6)
      appW.u8(0)
      appW.u32(app.xid)
      for (let i = 0; i < 8; i++) appW.u8(0)
      appW.raw([0, 0, 0, 0])
      appW.raw(ipBytes(app.yiaddr))
      appW.raw([0, 0, 0, 0, 0, 0, 0, 0])
      appW.raw(macBytes(app.clientMac))
      for (let i = 0; i < 10 + 64 + 128; i++) appW.u8(0)
      appW.raw([0x63, 0x82, 0x53, 0x63, 53, 1, app.msg === 'Discover' ? 1 : app.msg === 'Request' ? 3 : 5, 255])
    }
    const appBytes = Uint8Array.from(appW.bytes)

    if (spec.tcp) {
      const t = spec.tcp
      const s = w.pos
      const isn = spec.isn ?? 0
      const flagsVal = (t.flags.fin ? 1 : 0) | (t.flags.syn ? 2 : 0) | (t.flags.rst ? 4 : 0) | (t.flags.psh ? 8 : 0) | (t.flags.ack ? 16 : 0)
      w.u16(t.sport)
      w.u16(t.dport)
      w.u32((isn + t.seq) >>> 0)
      w.u32(t.flags.ack ? (isn + 7777 + t.ack) >>> 0 : 0)
      w.u8(0x50)
      w.u8(flagsVal)
      w.u16(t.win ?? 64240)
      w.u16(0)
      w.u16(0)
      const fl = [t.flags.syn && 'SYN', t.flags.fin && 'FIN', t.flags.rst && 'RST', t.flags.psh && 'PSH', t.flags.ack && 'ACK'].filter(Boolean).join(', ')
      const l4Node = d.proto(`Transmission Control Protocol, Src Port: ${t.sport}, Dst Port: ${t.dport}, Seq: ${t.seq}, Ack: ${t.ack}, Len: ${appBytes.length}`, 'tcp', s, 20)
      d.field(l4Node, `Source Port: ${t.sport}`, 'tcp.srcport', t.sport, s, 2)
      d.field(l4Node, `Destination Port: ${t.dport}`, 'tcp.dstport', t.dport, s + 2, 2)
      d.add('tcp.port', t.sport)
      d.add('tcp.port', t.dport)
      if (spec.stream !== undefined) d.field(l4Node, `[Stream index: ${spec.stream}]`, 'tcp.stream', spec.stream, s, 0)
      d.field(l4Node, `[TCP Segment Len: ${appBytes.length}]`, 'tcp.len', appBytes.length, s + 12, 1)
      d.field(l4Node, `Sequence Number: ${t.seq}    (relative sequence number)`, 'tcp.seq', t.seq, s + 4, 4)
      d.field(l4Node, `Acknowledgment Number: ${t.ack}    (relative ack number)`, 'tcp.ack', t.ack, s + 8, 4)
      const flagsNode = d.field(l4Node, `Flags: 0x${hex(flagsVal, 3)} (${fl})`, 'tcp.flags', flagsVal, s + 13, 1)
      d.field(flagsNode, `.... ...${t.flags.syn ? '1' : '0'}. = Syn: ${t.flags.syn ? 'Set' : 'Not set'}`, 'tcp.flags.syn', t.flags.syn ? 1 : 0, s + 13, 1)
      d.field(flagsNode, `.... ...${t.flags.fin ? '1' : '0'} = Fin: ${t.flags.fin ? 'Set' : 'Not set'}`, 'tcp.flags.fin', t.flags.fin ? 1 : 0, s + 13, 1)
      d.field(flagsNode, `.... .${t.flags.rst ? '1' : '0'}.. = Reset: ${t.flags.rst ? 'Set' : 'Not set'}`, 'tcp.flags.reset', t.flags.rst ? 1 : 0, s + 13, 1)
      d.field(flagsNode, `.... ${t.flags.psh ? '1' : '0'}... = Push: ${t.flags.psh ? 'Set' : 'Not set'}`, 'tcp.flags.push', t.flags.psh ? 1 : 0, s + 13, 1)
      d.field(flagsNode, `...${t.flags.ack ? '1' : '0'} .... = Acknowledgment: ${t.flags.ack ? 'Set' : 'Not set'}`, 'tcp.flags.ack', t.flags.ack ? 1 : 0, s + 13, 1)
      d.field(l4Node, `Window: ${t.win ?? 64240}`, 'tcp.window_size', t.win ?? 64240, s + 14, 2)
      protocols.push('tcp')
      protocol = 'TCP'
      color = t.flags.rst ? 'tcp-rst' : t.flags.syn || t.flags.fin ? 'tcp-flag' : 'tcp'
      info = `${t.sport} → ${t.dport} [${fl}] Seq=${t.seq}${t.flags.ack ? ` Ack=${t.ack}` : ''} Win=${t.win ?? 64240} Len=${appBytes.length}`
    } else if (spec.udp) {
      const u = spec.udp
      const s = w.pos
      w.u16(u.sport)
      w.u16(u.dport)
      w.u16(8 + appBytes.length)
      w.u16(0)
      const l4Node = d.proto(`User Datagram Protocol, Src Port: ${u.sport}, Dst Port: ${u.dport}`, 'udp', s, 8)
      d.field(l4Node, `Source Port: ${u.sport}`, 'udp.srcport', u.sport, s, 2)
      d.field(l4Node, `Destination Port: ${u.dport}`, 'udp.dstport', u.dport, s + 2, 2)
      d.add('udp.port', u.sport)
      d.add('udp.port', u.dport)
      d.field(l4Node, `Length: ${8 + appBytes.length}`, 'udp.length', 8 + appBytes.length, s + 4, 2)
      protocols.push('udp')
      protocol = 'UDP'
      color = 'udp'
      info = `${u.sport} → ${u.dport} Len=${appBytes.length}`
    } else if (spec.icmp) {
      const c = spec.icmp
      const s = w.pos
      w.u8(c.type)
      w.u8(0)
      w.u16(0)
      w.u16(c.id)
      w.u16(c.seq)
      const data = utf8('abcdefghijklmnopqrstuvwabcdefghi')
      w.raw(data)
      const n = d.proto('Internet Control Message Protocol', 'icmp', s, 8 + data.length)
      d.field(n, `Type: ${c.type} (${c.type === 8 ? 'Echo (ping) request' : 'Echo (ping) reply'})`, 'icmp.type', c.type, s, 1)
      d.field(n, `Sequence Number (BE): ${c.seq}`, 'icmp.seq', c.seq, s + 6, 2)
      protocols.push('icmp')
      protocol = 'ICMP'
      color = 'icmp'
      info = `Echo (ping) ${c.type === 8 ? 'request' : 'reply'}  id=0x${hex(c.id, 4)}, seq=${c.seq}/${c.seq << 8}, ttl=${ip.ttl ?? 64}`
    }

    const appStart = w.pos
    w.raw(appBytes)
    if (appBytes.length) payload = appBytes

    // Dissection applicative
    if (app && appBytes.length) {
      const a0 = appStart
      if (app.kind === 'http' || app.kind === 'ssdp') {
        const h = parseHttp(app.text)
        const isReq = !h.first.startsWith('HTTP/')
        const isSsdp = app.kind === 'ssdp'
        const n = d.proto(isSsdp ? 'Simple Service Discovery Protocol' : 'Hypertext Transfer Protocol', isSsdp ? 'ssdp' : 'http', a0, appBytes.length)
        let off = a0
        const firstNode = d.field(n, `${h.first}\\r\\n`, undefined, undefined, off, h.first.length + 2)
        if (!isSsdp) {
          if (isReq) {
            const [method, uri, version] = h.first.split(' ')
            d.add('http.request', 1)
            d.field(firstNode, `Request Method: ${method}`, 'http.request.method', method, off, method.length)
            d.field(firstNode, `Request URI: ${uri}`, 'http.request.uri', uri, off + method.length + 1, uri.length)
            d.field(firstNode, `Request Version: ${version}`, 'http.request.version', version, off + method.length + uri.length + 2, version.length)
          } else {
            const [version, code, ...phrase] = h.first.split(' ')
            d.add('http.response', 1)
            d.field(firstNode, `Response Version: ${version}`, 'http.response.version', version, off, version.length)
            d.field(firstNode, `Status Code: ${code}`, 'http.response.code', Number(code), off + version.length + 1, code.length)
            d.field(firstNode, `Response Phrase: ${phrase.join(' ')}`, 'http.response.phrase', phrase.join(' '), off + version.length + code.length + 2, phrase.join(' ').length)
          }
        }
        off += h.first.length + 2
        for (const hd of h.headers) {
          const abbrev = isSsdp ? undefined : HTTP_HEADER_FIELDS[hd.name.toLowerCase()]
          const hn = d.field(n, `${hd.line}\\r\\n`, abbrev, abbrev ? hd.value : undefined, off, hd.line.length + 2)
          // Wireshark décode automatiquement l'authentification Basic
          if (abbrev === 'http.authorization' && /^Basic /i.test(hd.value)) {
            try {
              const cred = atob(hd.value.slice(6))
              d.field(hn, `Credentials: ${cred}`, 'http.authbasic', cred, off + hd.name.length + 8, hd.value.length - 6)
            } catch {
              /* ignore */
            }
          }
          off += hd.line.length + 2
        }
        d.field(n, '\\r\\n', undefined, undefined, off, 2)
        off += 2
        if (isReq && !isSsdp) info = `${h.first}`
        else if (!isSsdp) info = `${h.first}${h.headers.find((x) => x.name.toLowerCase() === 'content-type') ? `  (${h.headers.find((x) => x.name.toLowerCase() === 'content-type')!.value})` : ''}`
        else info = h.first
        if (h.body) {
          const ct = h.headers.find((x) => x.name.toLowerCase() === 'content-type')?.value ?? ''
          d.field(n, `File Data: ${h.body.length} bytes`, 'http.file_data', h.body, off, h.body.length)
          if (ct.includes('x-www-form-urlencoded')) {
            const form = d.proto(`HTML Form URL Encoded: application/x-www-form-urlencoded`, 'urlencoded-form', off, h.body.length)
            let p = off
            for (const item of h.body.split('&')) {
              const [k, v = ''] = item.split('=')
              const it = d.field(form, `Form item: "${k}" = "${v}"`, undefined, undefined, p, item.length)
              d.field(it, `Key: ${k}`, 'urlencoded-form.key', k, p, k.length)
              d.field(it, `Value: ${v}`, 'urlencoded-form.value', v, p + k.length + 1, v.length)
              p += item.length + 1
            }
            protocols.push('urlencoded-form')
          } else if (ct.includes('json')) {
            const js = d.proto('JavaScript Object Notation: application/json', 'json', off, h.body.length)
            d.field(js, h.body, 'json.value.string', h.body, off, h.body.length)
            protocols.push('json')
          } else {
            const lt = d.proto(`Line-based text data: ${ct || 'text/plain'}`, 'data-text-lines', off, h.body.length)
            d.field(lt, h.body.length > 120 ? `${h.body.slice(0, 117)}...` : h.body, undefined, undefined, off, h.body.length)
          }
        }
        protocols.push(isSsdp ? 'ssdp' : 'http')
        protocol = isSsdp ? 'SSDP' : 'HTTP'
        color = isSsdp ? 'udp' : 'http'
      } else if (app.kind === 'dns') {
        const label = app.mdns ? 'Multicast Domain Name System' : 'Domain Name System'
        const n = d.proto(`${label} (${app.response ? 'response' : 'query'})`, app.mdns ? 'mdns' : 'dns', a0, appBytes.length)
        d.field(n, `Transaction ID: 0x${hex(app.id, 4)}`, 'dns.id', app.id, a0, 2)
        const fl = d.field(n, `Flags: 0x${hex((appBytes[2] << 8) | appBytes[3], 4)} ${app.response ? 'Standard query response' : 'Standard query'}${app.rcode === 3 ? ', No such name' : ', No error'}`, 'dns.flags', (appBytes[2] << 8) | appBytes[3], a0 + 2, 2)
        d.field(fl, `${app.response ? '1' : '0'}... .... .... .... = Response: Message is a ${app.response ? 'response' : 'query'}`, 'dns.flags.response', app.response ? 1 : 0, a0 + 2, 1)
        d.field(fl, `.... .... .... ${hex(app.rcode ?? 0, 1)} = Reply code: ${app.rcode === 3 ? 'No such name (3)' : 'No error (0)'}`, 'dns.flags.rcode', app.rcode ?? 0, a0 + 3, 1)
        d.field(n, `Answer RRs: ${app.answers?.length ?? 0}`, 'dns.count.answers', app.answers?.length ?? 0, a0 + 6, 2)
        const q = d.field(n, 'Queries', undefined, undefined, a0 + 12, app.qname.length + 2 + 4)
        const qn = d.field(q, `${app.qname}: type ${app.qtype}, class IN`, undefined, undefined, a0 + 12, app.qname.length + 2 + 4)
        d.field(qn, `Name: ${app.qname}`, 'dns.qry.name', app.qname, a0 + 12, app.qname.length + 2)
        d.field(qn, `Type: ${app.qtype} (${QTYPE[app.qtype]})`, 'dns.qry.type', QTYPE[app.qtype], a0 + 14 + app.qname.length, 2)
        if (app.answers?.length) {
          let p = a0 + 12 + app.qname.length + 2 + 4
          const an = d.field(n, 'Answers', undefined, undefined, p, appBytes.length - (p - a0))
          for (const ans of app.answers) {
            const rlen = app.qtype === 'A' ? 4 : utf8(ans).length + 1
            const rr = d.field(an, `${app.qname}: type ${app.qtype}, class IN, ${app.qtype === 'A' ? `addr ${ans}` : `txt ${ans}`}`, undefined, undefined, p, 12 + rlen)
            d.field(rr, app.qtype === 'A' ? `Address: ${ans}` : `TXT: ${ans}`, app.qtype === 'A' ? 'dns.a' : 'dns.txt', ans, p + 12, rlen)
            d.add('dns.resp.name', app.qname)
            p += 12 + rlen
          }
        }
        protocols.push(app.mdns ? 'mdns' : 'dns')
        protocol = app.mdns ? 'MDNS' : 'DNS'
        color = 'dns'
        const rc = app.rcode === 3 ? ' No such name' : ''
        info = `Standard query${app.response ? ' response' : ''} 0x${hex(app.id, 4)}${rc} ${app.qtype} ${app.qname}${app.answers?.length ? ` ${app.qtype} ${app.answers.join(` ${app.qtype} `)}` : ''}`
      } else if (app.kind === 'tls') {
        const n = d.proto(`Transport Layer Security`, 'tls', a0, appBytes.length)
        const rec = d.field(n, `TLSv1.3 Record Layer: ${app.type === 'app' ? 'Application Data Protocol: Application Data' : `Handshake Protocol: ${app.type === 'client_hello' ? 'Client Hello' : 'Server Hello'}`}`, undefined, undefined, a0, appBytes.length)
        d.field(rec, `Content Type: ${app.type === 'app' ? 'Application Data (23)' : 'Handshake (22)'}`, 'tls.record.content_type', app.type === 'app' ? 23 : 22, a0, 1)
        d.field(rec, `Length: ${appBytes.length - 5}`, 'tls.record.length', appBytes.length - 5, a0 + 3, 2)
        if (app.type !== 'app') {
          d.field(rec, `Handshake Type: ${app.type === 'client_hello' ? 'Client Hello (1)' : 'Server Hello (2)'}`, 'tls.handshake.type', app.type === 'client_hello' ? 1 : 2, a0 + 5, 1)
          if (app.sni) {
            const idx = latin1(appBytes).indexOf(app.sni)
            d.field(rec, `Server Name Indication extension: ${app.sni}`, 'tls.handshake.extensions_server_name', app.sni, a0 + idx, app.sni.length)
          }
        } else d.field(rec, `Encrypted Application Data: ${Array.from(appBytes.slice(5, 21), (b) => hex(b)).join('')}…`, 'tls.app_data', appBytes.length - 5, a0 + 5, appBytes.length - 5)
        protocols.push('tls')
        protocol = 'TLSv1.3'
        color = 'tls'
        info = app.type === 'app' ? 'Application Data' : app.type === 'client_hello' ? `Client Hello (SNI=${app.sni})` : 'Server Hello, Change Cipher Spec, Application Data'
      } else if (app.kind === 'ntp') {
        const n = d.proto('Network Time Protocol (NTP Version 4, ' + (app.mode === 3 ? 'client)' : 'server)'), 'ntp', a0, 48)
        d.field(n, `Mode: ${app.mode === 3 ? 'client (3)' : 'server (4)'}`, 'ntp.flags.mode', app.mode, a0, 1)
        protocols.push('ntp')
        protocol = 'NTP'
        info = `NTP Version 4, ${app.mode === 3 ? 'client' : 'server'}`
      } else if (app.kind === 'dhcp') {
        const n = d.proto(`Dynamic Host Configuration Protocol (${app.msg})`, 'dhcp', a0, appBytes.length)
        d.field(n, `Transaction ID: 0x${hex(app.xid, 8)}`, 'dhcp.id', app.xid, a0 + 4, 4)
        d.field(n, `Your (client) IP address: ${app.yiaddr}`, 'dhcp.ip.your', app.yiaddr, a0 + 16, 4)
        d.field(n, `Client MAC address: ${macLabel(app.clientMac)} (${app.clientMac})`, 'dhcp.hw.mac_addr', app.clientMac, a0 + 28, 6)
        protocols.push('dhcp')
        protocol = 'DHCP'
        info = `DHCP ${app.msg}  - Transaction ID 0x${hex(app.xid, 8)}`
      }
    }

    // Longueur totale et somme de contrôle IP réelles
    w.set16(ipStart + 2, w.pos - ipStart)
    w.set16(ipStart + 10, ipChecksum(w.bytes, ipStart, 20))
    d.field(ipNode, '0100 .... = Version: 4', 'ip.version', 4, ipStart, 1)
    d.field(ipNode, `Total Length: ${w.pos - ipStart}`, 'ip.len', w.pos - ipStart, ipStart + 2, 2)
    d.field(ipNode, `Identification: 0x${hex((w.bytes[ipStart + 4] << 8) | w.bytes[ipStart + 5], 4)}`, 'ip.id', (w.bytes[ipStart + 4] << 8) | w.bytes[ipStart + 5], ipStart + 4, 2)
    d.field(ipNode, `Time to Live: ${ip.ttl ?? 64}`, 'ip.ttl', ip.ttl ?? 64, ipStart + 8, 1)
    d.field(ipNode, `Protocol: ${spec.tcp ? 'TCP (6)' : spec.udp ? 'UDP (17)' : 'ICMP (1)'}`, 'ip.proto', protoNum, ipStart + 9, 1)
    d.field(ipNode, `Header Checksum: 0x${hex((w.bytes[ipStart + 10] << 8) | w.bytes[ipStart + 11], 4)} [validation disabled]`, 'ip.checksum', (w.bytes[ipStart + 10] << 8) | w.bytes[ipStart + 11], ipStart + 10, 2)
    d.field(ipNode, `Source Address: ${ip.src}`, 'ip.src', ip.src, ipStart + 12, 4)
    d.field(ipNode, `Destination Address: ${ip.dst}`, 'ip.dst', ip.dst, ipStart + 16, 4)
    d.add('ip.addr', ip.src)
    d.add('ip.addr', ip.dst)
  }

  const bytes = Uint8Array.from(w.bytes)
  // Nœud « Frame » en tête, comme Wireshark
  const frame: FieldNode = {
    label: `Frame ${no}: ${bytes.length} bytes on wire (${bytes.length * 8} bits), ${bytes.length} bytes captured (${bytes.length * 8} bits)`,
    abbrev: 'frame',
    start: 0,
    len: bytes.length,
    children: [
      { label: `Frame Number: ${no}`, abbrev: 'frame.number', value: no, start: 0, len: 0 },
      { label: `[Time since reference or first frame: ${spec.time.toFixed(6)} seconds]`, abbrev: 'frame.time_relative', value: spec.time, start: 0, len: 0 },
      { label: `Frame Length: ${bytes.length} bytes`, abbrev: 'frame.len', value: bytes.length, start: 0, len: 0 },
      { label: `[Protocols in frame: ${protocols.join(':')}]`, abbrev: 'frame.protocols', value: protocols.join(':'), start: 0, len: 0 },
    ],
  }
  d.tree.unshift(frame)
  d.add('frame', 1)
  d.add('frame.number', no)
  d.add('frame.len', bytes.length)
  d.add('frame.time_relative', spec.time)
  d.add('frame.protocols', protocols.join(':'))

  return {
    no,
    time: spec.time,
    bytes,
    tree: d.tree,
    fields: d.fields,
    src,
    dst,
    protocol,
    info,
    color,
    stream: spec.stream,
    payload,
    fromClient: spec.fromClient,
  }
}

/** Texte des octets (pour « frame contains » et la recherche de chaînes). */
export const packetText = (p: Packet) => latin1(p.bytes)
export { fromLatin1 }
