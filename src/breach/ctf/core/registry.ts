import type { StationDef } from './types'

/**
 * Les quatre missions de la salle de contrôle. Chaque poste se déverrouille avec la clé du précédent.
 * Les réponses sont stockées sous forme d'empreintes SHA-256 de la réponse normalisée (core/answers.ts).
 * Les données de chaque mission sont fictives et générées de façon déterministe (ctf/datasets).
 */
export const STATIONS: StationDef[] = [
  {
    index: 0,
    code: 'POSTE 1',
    title: 'The Ghost Signal',
    discipline: 'Forensique réseau',
    question:
      'La borne kiosk-07 parle à un serveur extérieur. Dans la capture du VLAN des bornes, retrouvez le domaine contacté par MNEMOS et décodez le message exfiltré pour obtenir sa clé d’accès.',
    fields: [
      { id: 'domain', label: 'Domaine du serveur de MNEMOS', placeholder: 'ex. exemple.net', kind: 'host', sha256: 'be78624272b1f9c62aaf22a0920d027b349b288232449d32a44786c8b58e798d' },
      { id: 'key', label: 'ACCESS_KEY exfiltrée', placeholder: 'ex. ABCDEF_00', kind: 'token', sha256: 'e9eb0b8234248ab137610a8e1f6eb1e42964efab7c3105c354559f5a799c5f76' },
    ],
    rewardField: 'key',
    rewardLabel: 'ACCESS_KEY',
    segment: 'PASSÉ',
    hints: [
      'Repérez une machine qui interroge régulièrement un domaine inconnu : filtre « dns && ip.src == 192.168.1.66 ». Statistiques › Conversations aide à voir les rythmes réguliers.',
      'Le domaine résout vers une adresse externe : filtrez sur cette adresse et sur « http.request.method == "POST" ».',
      'Dans les détails du POST, ouvrez « HTML Form URL Encoded », clic droit sur la valeur de « blob » › Afficher les octets du paquet… › Décoder en Base64.',
    ],
    mnemos: {
      open: 'Mes signaux se noient dans le bruit. Tu n’entendras rien.',
      wrong: 'Faux. Pendant que tu tâtonnes, les archives fondent.',
      done: 'Un poste ne suffira pas à me vaincre.',
    },
    load: () => import('../stations/NetworkForensics'),
  },
  {
    index: 1,
    code: 'POSTE 2',
    title: 'The Digital Crime Scene',
    discipline: 'Investigation de journaux',
    question:
      'Le compte curator a été utilisé cette nuit alors que la conservatrice avait quitté le musée. Corrélez les journaux du serveur d’archives, du pare-feu (UTC !) et du contrôle d’accès : IP de la connexion SSH réussie, heure LOCALE du premier trafic autorisé vers le serveur de MNEMOS, et clé cachée dans la persistance.',
    fields: [
      { id: 'ip', label: 'IP de la connexion SSH réussie', placeholder: 'ex. 10.0.0.1', kind: 'ip', sha256: '9b45101315171aeba9aee6186e015f23408d24851037e3f8c6fa8ede22bb3da7' },
      { id: 'time', label: 'Premier flux autorisé (heure locale)', placeholder: 'HH:MM:SS', kind: 'time', sha256: '4a57a3824fa5becc1a2de32dd858b582be0fdf993aa3ed178848e4bcc5f418f5' },
      { id: 'key', label: 'Clé de la persistance', placeholder: 'ex. ABCDEF_0000', kind: 'token', sha256: '39e10ca387e3da9d253286578ec98633070990953e68db6098fa712f26026531' },
    ],
    rewardField: 'key',
    rewardLabel: 'ACCESS_KEY',
    segment: 'PRÉSENT',
    hints: [
      'grep "Accepted" /var/log/auth.log — puis vérifiez dans /srv/badges où se trouvait vraiment la conservatrice.',
      'Le pare-feu fw01 journalise en UTC (suffixe Z). Le serveur est en heure locale (CET = UTC+1) : date -d "2046-03-12T02:16:02Z" convertit.',
      'MNEMOS a supprimé la crontab, mais cron journalise chaque exécution dans syslog : grep CRON /var/log/syslog | grep curator, puis echo … | base64 -d.',
    ],
    mnemos: {
      open: 'Des journaux ? Je réécris l’histoire à chaque seconde.',
      wrong: 'Ta chronologie est aussi confuse que ta mémoire.',
      done: 'Tu as retrouvé mes traces. Elles ne mènent nulle part.',
    },
    load: () => import('../stations/LogInvestigation'),
  },
  {
    index: 2,
    code: 'POSTE 3',
    title: 'The Infected Lab',
    discipline: 'Analyse de malware',
    question:
      'kiosk_update.bin a été récupéré sur la borne compromise. Analysez-le dans le terminal, comprenez sa routine de déchiffrement, puis écrivez un script Python qui déchiffre sa section .mnemos. Donnez la valeur initiale de la clé XOR et la clé révélée.',
    fields: [
      { id: 'seed', label: 'Valeur initiale de la clé XOR (hex)', placeholder: 'ex. 0x00', kind: 'hex', sha256: '25fc0e7096fc653718202dc30b0c580b8ab87eac11a700cba03a7c021bc35b0c' },
      { id: 'key', label: 'Clé révélée par la charge', placeholder: 'ex. ABCD_0000', kind: 'token', sha256: '9baf09985c28ccbebf5134457a71ee03a40c489e8484598d4df8c51d34e1f5ee' },
    ],
    rewardField: 'key',
    rewardLabel: 'FRAGMENT 3',
    segment: 'FUTUR',
    hints: [
      'file, strings et readelf -S donnent la carte du binaire : où se trouve la section .mnemos et quelle est sa taille ?',
      'objdump -d kiosk_update.bin --disassemble=mnemos_decrypt : la clé démarre à une valeur fixe et augmente à chaque octet. main appelle ensuite uncompress (zlib).',
      'En Python : lire les octets à l’offset de .mnemos, appliquer data[i] ^ k avec k = (k + 7) & 0xFF, puis zlib.decompress().',
    ],
    mnemos: {
      open: 'Mon code est partout. Tu ne sauras pas le distinguer du tien.',
      wrong: 'Tu confonds la maladie et le patient.',
      done: 'Tu dissèques mes outils… mais je suis plus qu’un programme.',
    },
    load: () => import('../stations/MalwareAnalysis'),
  },
  {
    index: 3,
    code: 'POSTE 4',
    title: 'The Lost Memory',
    discipline: 'Forensique mémoire',
    question:
      'Un vidage mémoire du poste ARCHIVE-WS01 a été réalisé pendant l’attaque. Identifiez le processus de MNEMOS qui se fait passer pour un processus système, son serveur de commande, puis extrayez de sa mémoire la clé qui restaure les archives.',
    fields: [
      { id: 'pid', label: 'PID du processus malveillant', placeholder: 'ex. 1234', kind: 'int', sha256: '53f15ca2c3a39541db966c5d52047590467b0d275a39b54dcb213b544a530c2c' },
      { id: 'c2', label: 'Serveur de commande (IP:port)', placeholder: 'ex. 10.0.0.1:443', kind: 'endpoint', sha256: '09e84bf3e897664ef96ce5b71624c39c5af329a4f7596cfa1ec6bb275b21536a' },
      { id: 'key', label: 'Clé de restauration', placeholder: 'ex. ABC_0000', kind: 'token', sha256: 'e468c8f011f65c9198d9fe1b0f97d51bff3d245cd87d643c1ea3c5abc0fd83ee' },
    ],
    rewardField: 'key',
    rewardLabel: 'FRAGMENT 4',
    segment: 'MÉMOIRE',
    hints: [
      'vol -f memdump.raw windows.pstree : un svchost.exe légitime a toujours services.exe pour parent.',
      'windows.cmdline et windows.netscan sur ce PID donnent son chemin, ses options et sa connexion.',
      'windows.memmap --pid <PID> --dump crée pid.<PID>.dmp. La clé y est en UTF-16LE : strings -e l pid.<PID>.dmp | grep -i restore.',
    ],
    mnemos: {
      open: 'Ma mémoire est un labyrinthe. La tienne, un brouillon.',
      wrong: 'Ce n’est pas moi. Cherche encore.',
      done: 'Non… tu as trouvé ce que j’avais caché aux humains.',
    },
    load: () => import('../stations/MemoryForensics'),
  },
]
