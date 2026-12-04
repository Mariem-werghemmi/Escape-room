import './museum.css'

export default function LoadingScreen() {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-ring" aria-hidden />
      <p>Connexion sécurisée en cours…</p>
    </div>
  )
}
