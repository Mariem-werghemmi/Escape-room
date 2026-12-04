import { describe, expect, it } from 'vitest'
import { fromBase64, fromUtf8 } from '../core/encoding'
import { C2_DOMAIN, C2_IP, generateCapture } from '../datasets/network'
import { compileFilter, filterForField } from './filter'
import { toPcap } from './pcap'

const packets = generateCapture()
const run = (f: string) => {
  const c = compileFilter(f)
  if (!c.ok) throw new Error(`${f} → ${c.error}`)
  return packets.filter(c.test)
}

describe('capture réseau (mission 1)', () => {
  it('contient des centaines de trames, triées et numérotées', () => {
    expect(packets.length).toBeGreaterThan(900)
    expect(packets.length).toBeLessThan(1600)
    packets.forEach((p, i) => {
      expect(p.no).toBe(i + 1)
      if (i) expect(p.time).toBeGreaterThanOrEqual(packets[i - 1].time)
    })
  })

  it('a des en-têtes IPv4 cohérents (longueur, somme de contrôle)', () => {
    for (const p of packets.filter((x) => x.fields.has('ip')).slice(0, 200)) {
      const ipLen = (p.bytes[16] << 8) | p.bytes[17]
      expect(ipLen).toBe(p.bytes.length - 14)
      let sum = 0
      for (let i = 14; i < 34; i += 2) sum += (p.bytes[i] << 8) | p.bytes[i + 1]
      while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16)
      expect(sum).toBe(0xffff)
    }
  })

  it('chemin de résolution : balise DNS → IP du C2 → POST unique → Base64 → clé', () => {
    const beacons = run(`dns && ip.src == 192.168.1.66 && dns.qry.name contains "${C2_DOMAIN}"`)
    expect(beacons.length).toBeGreaterThanOrEqual(10)
    const answers = run(`dns.a == ${C2_IP}`)
    expect(answers.length).toBeGreaterThan(0)
    const posts = run(`ip.addr == ${C2_IP} && http.request.method == "POST"`)
    expect(posts).toHaveLength(1)
    const blob = posts[0].fields.get('urlencoded-form.value')![2] as string
    expect(fromUtf8(fromBase64(blob)!)).toContain('KEY=ARCHIVE_66')
  })

  it('les leurres Base64 ne contiennent pas la clé', () => {
    const decoys = run('http.authorization || http.cookie')
    expect(decoys.length).toBeGreaterThan(5)
    for (const p of decoys) expect(new TextDecoder().decode(p.bytes)).not.toContain('ARCHIVE_66')
    // Seul le POST malveillant décode vers la clé
    const all = run('frame contains "blob="')
    expect(all).toHaveLength(1)
  })

  it('plusieurs POST existent : il faut discriminer', () => {
    expect(run('http.request.method == "POST"').length).toBeGreaterThan(5)
  })
})

describe('moteur de filtres', () => {
  it('opérateurs, négation, ensembles, CIDR, regex', () => {
    expect(run('arp').length).toBeGreaterThan(0)
    expect(run('ip.addr == 192.168.1.0/24 && !ip.addr == 10.0.0.0/8 && !dns').length).toBeGreaterThan(0)
    expect(run('tcp.port in {80 443}').length).toBe(run('tcp.port == 80 or tcp.port == 443').length)
    expect(run('dns.qry.name matches "^[a-z2-7]{12}\\.cdn"').length).toBeGreaterThanOrEqual(10)
    expect(run('tcp.flags.syn == 1 and tcp.flags.ack == 0').length).toBeGreaterThan(50)
    expect(run('frame.len > 1000').every((p) => p.bytes.length > 1000)).toBe(true)
    expect(run('ip.src != 192.168.1.66').every((p) => p.src !== '192.168.1.66')).toBe(true)
  })

  it('erreurs claires pour les filtres invalides', () => {
    for (const bad of ['ip.src = 1.2.3.4', 'ip.source == 1.2.3.4', 'tcp &&', '(tcp', 'ip.src == 999.1.1.1', 'http.host == "x']) {
      expect(compileFilter(bad).ok).toBe(false)
    }
  })

  it('« Appliquer comme filtre » produit un filtre valide', () => {
    const f = filterForField('http.host', C2_DOMAIN)
    expect(run(f).length).toBeGreaterThan(0)
  })
})

describe('export pcap', () => {
  it('produit un fichier libpcap valide', () => {
    const pcap = toPcap(packets, 0)
    const v = new DataView(pcap.buffer)
    expect(v.getUint32(0, true)).toBe(0xa1b2c3d4)
    expect(v.getUint32(20, true)).toBe(1)
    expect(pcap.length).toBe(24 + packets.reduce((s, p) => s + 16 + p.bytes.length, 0))
  })
})
