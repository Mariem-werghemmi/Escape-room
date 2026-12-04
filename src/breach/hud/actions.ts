import { audio } from '../audio/audio'
import { useBreach } from '../state/store'

/** Actions du joueur partagées par les boutons du HUD et les raccourcis clavier. */
export const actions = {
  scan() {
    const st = useBreach.getState()
    if (st.state !== 'CORRIDOR') return
    if (st.triggerScan()) audio.scan()
    else audio.warning()
  },
  disable() {
    const st = useBreach.getState()
    if (st.state !== 'CORRIDOR') return
    if (st.triggerDisable()) audio.powerDown()
    else audio.warning()
  },
  toggleSafePath() {
    const st = useBreach.getState()
    if (st.state !== 'CORRIDOR') return
    st.toggleSafePath()
    audio.uiClick()
  },
  restart() {
    useBreach.getState().restartCorridor()
    audio.teleport()
  },
  toggleMute() {
    const st = useBreach.getState()
    audio.unlock()
    st.setMuted(!st.muted)
    audio.setMuted(!st.muted)
  },
}
