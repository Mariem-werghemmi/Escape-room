import type { Packet } from './packet'

/** Exporte la capture au format libpcap (LINKTYPE_ETHERNET), lisible par le vrai Wireshark. */
export function toPcap(packets: Packet[], epoch: number): Uint8Array {
  const size = 24 + packets.reduce((s, p) => s + 16 + p.bytes.length, 0)
  const buf = new Uint8Array(size)
  const v = new DataView(buf.buffer)
  v.setUint32(0, 0xa1b2c3d4, true)
  v.setUint16(4, 2, true)
  v.setUint16(6, 4, true)
  v.setUint32(16, 65535, true)
  v.setUint32(20, 1, true)
  let off = 24
  for (const p of packets) {
    const t = epoch + p.time
    v.setUint32(off, Math.floor(t), true)
    v.setUint32(off + 4, Math.round((t % 1) * 1e6), true)
    v.setUint32(off + 8, p.bytes.length, true)
    v.setUint32(off + 12, p.bytes.length, true)
    buf.set(p.bytes, off + 16)
    off += 16 + p.bytes.length
  }
  return buf
}
