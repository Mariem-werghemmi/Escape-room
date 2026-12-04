import { useMemo } from 'react'
import { CAPTURE_EPOCH, CAPTURE_NAME, generateCapture } from '../datasets/network'
import { Wireshark } from '../wireshark/Wireshark'

/** Poste 1 — The Ghost Signal : capture du VLAN des bornes dans une réplique de Wireshark. */
export default function NetworkForensics() {
  const packets = useMemo(() => generateCapture(), [])
  return <Wireshark packets={packets} fileName={CAPTURE_NAME} epoch={CAPTURE_EPOCH} />
}
