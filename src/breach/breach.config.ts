/**
 * Configuration unique de THE MUSEUM BREACH.
 * Toutes les durées (secondes), cooldowns, dispositions et textes de mise en scène sont ici.
 * Le contenu des épreuves (données fictives) est dans src/breach/challenges/data.ts.
 */

export const BREACH_CONFIG = {
  /** Scène 1 — devant le musée */
  exterior: {
    alertLines: [
      'ANNÉE 2046 — ALERTE D’URGENCE',
      'LE MUSÉE HUMANITY 2046 A ÉTÉ COMPROMIS.',
      'SES ARCHIVES SONT EN COURS D’EFFACEMENT.',
      'MNEMOS A PRIS LE CONTRÔLE DES SYSTÈMES DU MUSÉE.',
    ],
    finalLine: 'VOUS ÊTES NOTRE DERNIER ESPOIR.',
    charDelay: 0.03,
    lineDelay: 0.4,
    finalPause: 1.0,
    /** L'avatar part tout près de l'entrée : 4 à 5 pas jusqu'à la porte */
    avatarStartZ: 4.2,
    walkDuration: 2.0,
    doorOpenDuration: 1.2,
    fadeDuration: 0.8,
  },

  /** Scène 2 — l'atrium et MNEMOS */
  lobby: {
    lines: [
      'Bienvenue au musée HUMANITY 2046.',
      'Je suis MNEMOS, votre guide.',
      'Malheureusement, certains systèmes de sécurité sont actuellement indisponibles.',
      'Veuillez suivre le couloir éclairé.',
    ],
    /** Mot qui déclenche l'unique micro-glitch de l'hologramme */
    glitchWord: 'indisponibles',
    glitchDuration: 0.18,
    charDelay: 0.028,
    doorOpenDuration: 1.2,
    walkToCorridor: 1.8,
  },

  /** Scène 3 — le chemin invisible (raccourci à 5 rangées) */
  corridor: {
    tileSize: 1.4,
    /**
     * Rangée 0 (départ) → dernière rangée (sortie).
     * '.' sûre · 'T' piégée · 'L' faisceau laser (les 'L' consécutifs = un faisceau) · '#' pilier.
     * Vérifiée par BFS (logic/corridor.ts) : il existe un chemin sans recul.
     */
    layout: ['.T.T.', 'T..#T', 'TT.LL', 'LL..T', 'T#T..'],
    startZoneDepth: 2.6,
    exitZoneDepth: 3.0,
    moveSpeed: 2.6,
    avatarRadius: 0.22,
    trapInset: 0.14,
    laserDepth: 0.22,
    laserHeight: 0.28,
    freezeDuration: 1.0,
    teleportDuration: 0.6,
    reactivationGrace: 0.6,
    decoyLedsPerRow: 2,
    camera: { height: 5.2, distance: 4.4, lookAhead: 2.6, damping: 4.5 },
  },

  /** Outils du couloir */
  tools: {
    scan: { duration: 4, cooldown: 12, key: 'KeyE', label: 'SCAN' },
    disable: { duration: 5, cooldown: 30, key: 'KeyF', label: 'COUPURE D’URGENCE' },
    safePath: { key: 'KeyP', label: 'CHEMIN SÛR' },
    reactivationWarning: 1,
    disableWaveDuration: 0.8,
  },

  /** Scène 4 — salle des serveurs : marcher, sauter, arrêter le serveur, débrancher les câbles */
  serverRoom: {
    corridorCompleteDelay: 1.4,
    autoWalkDuration: 1.8,
    presentationDuration: 4.0,
    revealLines: ['WARNING — COMPROMISED SERVERS DETECTED', 'MNEMOS HAS TAKEN CONTROL OF THE SERVER INFRASTRUCTURE.'],
    revealCharDelay: 0.035,
    revealHold: 1.5,
    distortionDuration: 1.0,
    moveSpeed: 3.0,
    jumpVelocity: 5.4,
    gravity: 14,
    /** Hauteur franchissable sans sauter */
    stepHeight: 0.25,
    avatarRadius: 0.26,
    /** Distance d'interaction avec la console / les câbles depuis la plateforme */
    reach: 2.4,
    /**
     * Plateformes (rectangle au sol + hauteur du dessus). Le cœur du serveur est sur l'estrade
     * haute : il faut sauter de marche en marche pour l'atteindre.
     */
    platforms: [
      { id: 'step-1', minX: -1.2, maxX: 1.2, minZ: 1.6, maxZ: 2.6, top: 0.45 },
      { id: 'step-2', minX: -1.6, maxX: 1.6, minZ: 0.4, maxZ: 1.6, top: 0.95 },
      { id: 'dais', minX: -2.6, maxX: 2.6, minZ: -3.2, maxZ: 0.4, top: 1.4 },
    ],
    /** Le noyau du serveur (bloquant) au centre de l'estrade */
    core: { x: 0, z: -1.9, radius: 0.95 },
    console: { x: 0, z: -0.6 },
    /**
     * Serveurs de la salle (un rack chacun). Le joueur doit isoler les serveurs compromis
     * depuis le terminal de contrôle ; un serveur sain ne doit pas être arrêté.
     */
    racks: [
      { id: 'server-01', role: 'ARCHIVES — PASSÉ', compromised: true, ip: '10.0.8.21', process: 'mnemos-agent (pid 4121)', conn: '203.0.113.66:6666' },
      { id: 'server-02', role: 'ARCHIVES — PRÉSENT', compromised: true, ip: '10.0.8.22', process: 'mnemos-agent (pid 3987)', conn: '203.0.113.66:6666' },
      { id: 'server-03', role: 'BILLETTERIE', compromised: false, ip: '10.0.8.23', process: '—', conn: '—' },
      { id: 'server-04', role: 'MÉDIAS DES SALLES', compromised: false, ip: '10.0.8.24', process: '—', conn: '—' },
      { id: 'server-05', role: 'SAUVEGARDES', compromised: true, ip: '10.0.8.25', process: 'purge.sh (pid 5235)', conn: '203.0.113.66:8443' },
      { id: 'server-06', role: 'CONTRÔLE D’ACCÈS', compromised: false, ip: '10.0.8.26', process: '—', conn: '—' },
    ],
    disconnectAnimDuration: 0.9,
    shutdownDuration: 2.2,
    isolationSequence: 3.5,
    camera: { height: 4.2, distance: 5.6, damping: 4 },
  },

  /** Salle de contrôle (escape room) */
  control: {
    roomRadius: 11,
    /** Porte d'entrée (au sud) et couloir sombre devant elle */
    doorZ: 9,
    corridorStartZ: 16,
    /** Postes en arc de cercle au nord, rayon et angles (degrés, 0 = est, -90 = nord) */
    stationRadius: 6.2,
    stationAngles: [-150, -110, -70, -30],
    /** Distance du point où l'avatar se tient devant le bureau */
    standDistance: 1.05,
    interactRadius: 1.6,
    moveSpeed: 2.8,
    avatarRadius: 0.28,
    hologramRadius: 1.9,
    camera: { height: 3.4, distance: 4.6, damping: 4 },
    /** Durées de la cinématique d'entrée (plan par plan) */
    intro: {
      walk: 3.2,
      raiseHand: 1.0,
      doorOpen: 1.8,
      walkIn: 2.4,
      slam: 0.35,
      startle: 1.2,
      lockedHold: 1.4,
      reveal: 3.0,
    },
    /** Focus écran */
    focusDuration: 1.25,
    approachDuration: 0.9,
    /** Message initial de MNEMOS */
    welcome: 'Bienvenue dans ma mémoire. Tu ne sortiras pas d’ici.',
    lockedMessage: 'POSTE VERROUILLÉ — CLÉ REQUISE',
    doorLockedLabel: 'ACCÈS VERROUILLÉ PAR MNEMOS',
    finaleMessage: 'Tu as rendu leur mémoire aux humains… Peut-être sauront-ils la protéger mieux que moi.',
  },

  /** Qualité graphique */
  quality: {
    autoDetectSeconds: 3,
    lowFpsThreshold: 30,
    highDpr: [1, 2] as [number, number],
    lowDpr: 1,
  },
} as const

export type BreachConfig = typeof BREACH_CONFIG
