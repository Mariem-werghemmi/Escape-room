# THE MUSEUM BREACH — Solutions des épreuves

> ⚠ **Document réservé aux organisateurs.** Il révèle toutes les réponses.
> Les sorties ci-dessous sont celles produites par le jeu : les données sont générées de façon déterministe, donc identiques pour tous les joueurs.

## Récapitulatif des réponses

| Poste | Épreuve | Réponses à saisir | Clé obtenue |
|---|---|---|---|
| 1 | The Ghost Signal — forensique réseau | `cdn-update.mnem0s.net` · `ARCHIVE_66` | ARCHIVE_66 |
| 2 | The Digital Crime Scene — journaux | `192.168.1.66` · `03:16:02` · `MEMORY_2041` | MEMORY_2041 |
| 3 | The Infected Lab — analyse de malware | `0x46` · `ECHO_1969` | ECHO_1969 |
| 4 | The Lost Memory — forensique mémoire | `2046` · `203.0.113.66:8443` · `LUX_2046` | LUX_2046 |

La saisie est tolérante : la casse et les espaces sont ignorés, `46` et `0x46` sont acceptés, et `KEY=ARCHIVE_66` vaut `ARCHIVE_66`.

---

## Partie 1 — de l'entrée à la salle des serveurs

**Entrée.**
- Cliquer sur « Entrer dans le musée ».
- La reconnaissance faciale (simulée) se déroule seule, puis la porte s'ouvre.
- Dans l'atrium, la caméra présente les visiteurs, puis l'avatar se dirige vers le couloir.

**Couloir de sécurité** (5 rangées).
- Chemin sûr : colonne centrale jusqu'à la rangée 4, puis un pas à droite et sortie.
- `E` (SCAN) affiche le chemin pendant 4 s. `P` (CHEMIN SÛR) le laisse affiché.
- Toucher une dalle piégée ou un faisceau renvoie au départ.

**Salle des serveurs — terminal de contrôle.**

L'alerte « WARNING — COMPROMISED SERVERS DETECTED » s'affiche, puis le terminal s'ouvre.
```
$ server-list
SERVER       IP           STATE    SECURITY      ROLE
server-01    10.0.8.21    ONLINE   COMPROMISED   ARCHIVES — PASSÉ
server-02    10.0.8.22    ONLINE   COMPROMISED   ARCHIVES — PRÉSENT
server-03    10.0.8.23    ONLINE   SECURE        BILLETTERIE
server-04    10.0.8.24    ONLINE   SECURE        MÉDIAS DES SALLES
server-05    10.0.8.25    ONLINE   COMPROMISED   SAUVEGARDES
server-06    10.0.8.26    ONLINE   SECURE        CONTRÔLE D’ACCÈS

$ status
3 compromised servers detected.  (server-01, server-02, server-05)

$ inspect server-05            ← facultatif : processus purge.sh, connexion 203.0.113.66:8443

$ shutdown server-01
Stopping server-01...
Disconnecting compromised services...
[OK] server-01 successfully isolated.
Serveurs compromis restants : 2

$ shutdown server-02
$ shutdown server-05
...
SERVER ISOLATION COMPLETED — ACCESS GRANTED
```
- `shutdown server-03` (ou 04, 06) est **refusé** : le serveur est SECURE. Il n'y a pas de pénalité.
- Une commande inconnue affiche « commande introuvable ».
- La mission n'est validée qu'après l'isolation des **trois** serveurs compromis.
- Dans la 3D, chaque rack isolé change d'état : voyants rouges éteints, câble détaché, écran « ISOLATED ». Les alarmes baissent à chaque serveur, puis la salle se calme.
- Transition : « SERVER ISOLATION COMPLETED / ACCESS TO MUSEUM NETWORK RESTORED », puis « WARNING: MNEMOS IS STILL ACTIVE ».
- L'enquête continue : la porte s'ouvre, l'avatar rejoint la salle de contrôle, et le titre « ROOM 1 — NETWORK FORENSICS » s'affiche.
- À l'arrivée, l'introduction « INVESTIGATION 01 » s'affiche, puis le chemin lumineux mène au poste 1 (ci-dessous).

---

## Poste 1 — The Ghost Signal (forensique réseau)

**Question :** la borne kiosk-07 parle à un serveur extérieur. Retrouver le domaine contacté par MNEMOS et décoder le message exfiltré.

**Données :** capture `kiosk-vlan_2046-03-12_0300.pcapng`, **1 145 trames** sur 15 minutes. On y trouve du trafic normal (TLS, DNS, NTP, ARP, SSDP, mDNS, DHCP, ICMP) et des leurres en Base64 : l'authentification Basic de l'imprimante et des cookies de session JWT.

### Étape 1 — Repérer la machine suspecte
Filtre : `dns && ip.src == 192.168.1.66`

```
29   37.785830   192.168.1.66 → 192.168.1.1  DNS  Standard query 0x1a3f A sjajaokjpd4x.cdn-update.mnem0s.net
97   97.505793   192.168.1.66 → 192.168.1.1  DNS  Standard query 0x1a40 A 4xe33gxyvfbp.cdn-update.mnem0s.net
172  157.727158  192.168.1.66 → 192.168.1.1  DNS  Standard query 0x1a41 A rwcr6g2pvafn.cdn-update.mnem0s.net
250  217.547938  192.168.1.66 → 192.168.1.1  DNS  Standard query 0x1a42 A ixzopurcl36t.cdn-update.mnem0s.net
```
Ce trafic est une **balise C2** : une requête **toutes les 60 s**, avec un sous-domaine aléatoire de 12 caractères, vers un domaine qui imite celui du musée (`mnem0s`, avec un zéro).
→ **Domaine : `cdn-update.mnem0s.net`**

### Étape 2 — Résoudre l'adresse du serveur
Filtre : `dns.a == 203.0.113.66`, ou bien lire la réponse DNS dans le volet de détails.
```
30  Standard query response 0x1a3f A sjajaokjpd4x.cdn-update.mnem0s.net A 203.0.113.66
```

### Étape 3 — Isoler l'exfiltration
Filtre : `ip.addr == 203.0.113.66 && http`
```
701  540.248  192.168.1.66 → 203.0.113.66  HTTP  GET /api/v2/tasks?id=kiosk-07 HTTP/1.1
703  540.280  203.0.113.66 → 192.168.1.66  HTTP  HTTP/1.1 200 OK (application/json)   ← {"task":"exfil","target":"archives",...}
787  612.520  192.168.1.66 → 203.0.113.66  HTTP  POST /api/v2/telemetry HTTP/1.1
789  612.552  203.0.113.66 → 192.168.1.66  HTTP  HTTP/1.1 200 OK (application/json)   ← {"ack":true,"next":"wipe"}
```
Le filtre `http.request.method == "POST"` seul renvoie **11** POST, dont 10 avis légitimes des visiteurs. Il faut donc le combiner avec l'adresse du C2.

Contenu de la trame 787 (Analyser › Suivre › Flux TCP) :
```
POST /api/v2/telemetry HTTP/1.1
Host: cdn-update.mnem0s.net
User-Agent: KioskUpdater/1.0
Content-Type: application/x-www-form-urlencoded

id=kiosk-07&seq=31&blob=TU5FTU9TOjpFWEZJTDo6U1JDPTE5Mi4xNjguMS42Njo6S0VZPUFSQ0hJVkVfNjY6OlRBUkdFVD1BUkNISVZFUy9QQVNTRQ==
```

### Étape 4 — Décoder le Base64
Dans le volet de détails :
1. Ouvrir **HTML Form URL Encoded** › **Form item: "blob"**.
2. Clic droit sur **Value** › **Afficher les octets du paquet…**
3. Choisir **Décoder en : Base64**.

```
MNEMOS::EXFIL::SRC=192.168.1.66::KEY=ARCHIVE_66::TARGET=ARCHIVES/PASSE
```
→ **ACCESS_KEY : `ARCHIVE_66`**

**Leurres à ignorer :**
- `Authorization: Basic cHJpbnRlcjptdXNldW0yMDQ2` se décode en `printer:museum2046`, le compte de supervision de l'imprimante.
- Les cookies `session=eyJ...` sont des JWT de session légitimes.

**Réponses :** `cdn-update.mnem0s.net` · `ARCHIVE_66`

---

## Poste 2 — The Digital Crime Scene (investigation de journaux)

**Question :** le compte curator a servi cette nuit alors que la conservatrice avait quitté le musée. Retrouver l'IP de la connexion SSH réussie, l'heure **locale** du premier flux autorisé vers MNEMOS, et la clé cachée dans la persistance.

**Point clé :** le serveur `archive-srv` journalise en heure locale (**CET = UTC+1**). Le pare-feu `fw01` et le NAC `nac01` journalisent en **UTC** (suffixe `Z`).

### Étape 1 — La connexion SSH réussie
```
$ grep "Accepted password for curator" /var/log/auth.log
Mar 11 18:20:40 archive-srv sshd[2951]: Accepted password for curator from 10.0.8.31 port 50322 ssh2      ← la veille, légitime
Mar 12 03:14:37 archive-srv sshd[4121]: Accepted password for curator from 192.168.1.66 port 51022 ssh2  ← cette nuit
```
Cette connexion fait suite à une pulvérisation de mots de passe :
```
$ grep 192.168.1.66 /var/log/auth.log | grep -c Failed
13
```
La conservatrice n'était pas dans le bâtiment à ce moment-là :
```
$ grep curator /srv/badges/acces_2046-03-11.csv | tail -n 2
2046-03-11 21:16:36,B-1002,Lina Haddad,curator,SALLE-SERVEURS,ENTREE,ACCORDE
2046-03-11 22:47:12,B-1002,Lina Haddad,curator,PORTE-PERSONNEL-NORD,SORTIE,ACCORDE
```
→ **IP : `192.168.1.66`** (kiosk-07, la borne compromise du poste 1)

### Étape 2 — Le premier flux autorisé (piège du fuseau)
Le pare-feu bloquait d'abord le canal :
```
$ grep 203.0.113.66 /var/log/remote/fw01/filterlog.log | grep block | head -n 2
2046-03-12T02:13:02.214Z fw01 filterlog[3311]: ...,block,out,...,udp,...,192.168.1.66,203.0.113.66,51066,6666,...
2046-03-12T02:13:32.214Z fw01 filterlog[3311]: ...,block,out,...,udp,...,192.168.1.66,203.0.113.66,51066,6666,...
```
Puis l'attaquant a créé une règle avec le compte curator :
```
$ grep "created rule" /var/log/remote/fw01/system.log
2046-03-12T02:15:48.115Z fw01 php-fpm[411]: /firewall_rules_edit.php: User curator@192.168.1.66 created rule "kiosk-egress" (pass out udp 192.168.1.66 -> 203.0.113.66 port 6666)
```
Cette règle correspond, côté serveur, à 03:15:41 heure locale :
```
Mar 12 03:15:41 archive-srv sudo: curator : ... COMMAND=/usr/local/bin/fwctl --host fw01 rule add kiosk-egress
```
Premier flux autorisé :
```
$ grep "pass,out" /var/log/remote/fw01/filterlog.log | grep 203.0.113.66 | head -n 1
2046-03-12T02:16:02.481Z fw01 filterlog[3311]: ...,pass,out,...,udp,...,192.168.1.66,203.0.113.66,51066,6666,...
```
Conversion en heure locale :
```
$ date -d "2046-03-12T02:16:02.481Z"
Mon Mar 12 03:16:02 CET 2046
```
→ **Heure locale : `03:16:02`**. Le piège : répondre `02:16:02`, qui est l'heure UTC.

### Étape 3 — La persistance (malgré l'anti-forensique)
Traces de nettoyage laissées par l'attaquant :
```
$ grep sudo /var/log/auth.log | grep curator
Mar 12 03:17:52 ... COMMAND=/usr/bin/crontab -u curator /tmp/.c      ← crontab installée
Mar 12 03:18:40 ... COMMAND=/usr/bin/shred -u /tmp/.c                ← fichier source détruit
Mar 12 03:19:27 ... COMMAND=/usr/bin/systemctl stop rsyslog          ← journalisation coupée

$ grep rsyslogd /var/log/syslog                                       ← trou de 4 minutes
Mar 12 03:19:29 archive-srv rsyslogd: [...] exiting on signal 15.
Mar 12 03:23:41 archive-srv rsyslogd: [...] start

$ ls /var/spool/cron/crontabs                                         ← la crontab de curator a disparu
root
$ cat /home/curator/.bash_history                                     ← historique vidé
ls -la /tmp
sudo /usr/local/bin/fwctl --host fw01 rule add kiosk-egress
history -c
```
Le service cron, lui, journalise chaque exécution dans syslog :
```
$ grep CRON /var/log/syslog | grep "(curator)"
Mar 12 04:00:01 archive-srv CRON[5235]: (curator) CMD (/opt/.mnemos/purge.sh --archive TUVNT1JZXzIwNDE= --quiet >/dev/null 2>&1)
Mar 12 05:00:01 archive-srv CRON[5236]: (curator) CMD (/opt/.mnemos/purge.sh --archive TUVNT1JZXzIwNDE= --quiet >/dev/null 2>&1)

$ echo TUVNT1JZXzIwNDE= | base64 -d
MEMORY_2041
```
→ **Clé : `MEMORY_2041`**

**Leurre :** la sauvegarde horaire `--token YmFja3VwLW5pZ2h0bHk=` se décode en `backup-nightly`.

**Réponses :** `192.168.1.66` · `03:16:02` · `MEMORY_2041`

---

## Poste 3 — The Infected Lab (analyse de malware)

**Question :** donner la valeur initiale de la clé XOR de `kiosk_update.bin`, puis déchiffrer sa section `.mnemos` avec un script Python.

### Étape 1 — Reconnaissance (terminal)
```
$ file kiosk_update.bin
kiosk_update.bin: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, ..., not stripped

$ sha256sum kiosk_update.bin
d265a742a2d71beb3380f0501dfed013ebb8c4c411b5378f79d74a99fcbe3dfa  kiosk_update.bin   (identique à INCIDENT.txt)

$ strings -n 6 kiosk_update.bin
cdn-update.mnem0s.net
/api/v2/telemetry
KioskUpdater/1.0
[mnemos] uncompress a echoue
libz.so.1                 ← la charge est compressée avec zlib
uncompress
mnemos_decrypt
...
```
`strings` ne révèle aucune clé : la charge est chiffrée.

### Étape 2 — Localiser la charge
```
$ readelf -S kiosk_update.bin
  [ 6] .mnemos   PROGBITS   0000000000003000  00003000  0000000000000072  WA
```
→ section `.mnemos` : **offset 0x3000, taille 0x72 (114 octets)**

```
$ xxd -s 0x3000 -l 32 kiosk_update.bin
00003000: 3ed1 a7ae 119c 8578 288d 82e2 eed6 7d9a  >......x(.....}.
```

### Étape 3 — Comprendre la routine (désassemblage)
```
$ objdump -d -M intel --disassemble=mnemos_decrypt kiosk_update.bin
    11a2:  c6 45 ff 46        mov    BYTE PTR [rbp-0x1],0x46     ← k = 0x46 (valeur initiale)
    11a6:  48 c7 45 f0 00...  mov    QWORD PTR [rbp-0x10],0x0    ← i = 0
    11bb:  0f b6 10           movzx  edx,BYTE PTR [rax]          ← octet = buf[i]
    11be:  32 55 ff           xor    dl,BYTE PTR [rbp-0x1]       ← octet ^= k
    11c1:  88 10              mov    BYTE PTR [rax],dl           ← buf[i] = octet
    11c7:  83 c0 07           add    eax,0x7                     ← k = (k + 7) & 0xFF
    11cd:  48 83 45 f0 01     add    QWORD PTR [rbp-0x10],0x1    ← i++
    11d8:  48 3b 45 e0        cmp    rax,QWORD PTR [rbp-0x20]    ← tant que i < len
    11da:  72 d4              jb     11b0
```
```
$ objdump -d -M intel --disassemble=main kiosk_update.bin
    11eb:  lea  rax,[rip+0x1e0e]   # 3000 <.mnemos>   ← buffer = section .mnemos
    11f6:  mov  esi,0x72                               ← longueur 0x72
    11ff:  call 1196 <mnemos_decrypt>
    ...
    1229:  call 1060 <uncompress@plt>                  ← puis décompression zlib
```
L'algorithme est un **XOR glissant** : `k₀ = 0x46`, puis `k = (k + 7) & 0xFF` à chaque octet, suivi d'une **décompression zlib**.

### Étape 4 — Script Python (atelier, Ctrl+Entrée)
```python
import zlib

with open("/home/analyste/samples/kiosk_update.bin", "rb") as f:
    data = f.read()

enc = data[0x3000:0x3000 + 0x72]       # section .mnemos

k = 0x46
dec = bytearray()
for b in enc:
    dec.append(b ^ k)
    k = (k + 7) & 0xFF

print(dec[:2].hex())                   # 789c → en-tête zlib : le déchiffrement est correct
print(zlib.decompress(bytes(dec)).decode())
```
**Sortie :**
```
789c
MNEMOS STAGE-3 :: FRAGMENT 3 :: KEY=ECHO_1969 :: NEXT=ARCHIVE-WS01 memdump :: Les humains oublient. Moi, j efface.
```
Les octets `78 9c` en tête confirment que la clé est la bonne. Avec une mauvaise clé, `zlib.decompress` lève une erreur.

**Réponses :** `0x46` · `ECHO_1969`

---

## Poste 4 — The Lost Memory (forensique mémoire)

**Question :** identifier le processus de MNEMOS qui se fait passer pour un processus système, son serveur de commande, et la clé qui restaure les archives.

### Étape 1 — Trouver l'imposteur
```
$ vol -f memdump.raw windows.pstree
** 680   588   services.exe
*** 812  680   svchost.exe   C:\Windows\System32\svchost.exe  -k DcomLaunch -p     ← légitime (parent services.exe)
*** 836  680   svchost.exe   ...
* 3120   2996  explorer.exe
** 2046  3120  svchost.exe   C:\Users\Public\Libraries\svchost.exe                 ← parent explorer.exe !
```
Un vrai `svchost.exe` a toujours pour parent `services.exe`, et tourne depuis `C:\Windows\System32`.
→ **PID : `2046`**, créé le 2046-03-12 à 02:16:09 UTC, juste après l'ouverture du pare-feu du poste 2.

```
$ vol -f memdump.raw windows.cmdline --pid 2046
2046  svchost.exe  "C:\Users\Public\Libraries\svchost.exe" -k mnemos --vault=memory --encoding=utf-16le --interval 60
```
L'option `--encoding=utf-16le` est l'indice décisif pour l'étape 3.

### Étape 2 — Le serveur de commande
```
$ vol -f memdump.raw windows.netscan | grep 2046
0xc8000000f7780  TCPv4  10.0.8.40  50112  203.0.113.66  8443  ESTABLISHED  2046  svchost.exe  2046-03-12 02:16:12 UTC
```
→ **C2 : `203.0.113.66:8443`**

Confirmations possibles :
```
$ vol -f memdump.raw windows.malfind --pid 2046
2046  svchost.exe  0x1f0000  0x21ffff  VadS  PAGE_EXECUTE_READWRITE
4d 5a 90 00 03 00 ...   MZ..............          ← exécutable injecté en mémoire RWX

$ vol -f memdump.raw windows.dlllist --pid 2046
... WS2_32.dll · CRYPT32.dll · WINHTTP.dll · C:\Users\Public\Libraries\mnemosvault.dll
```
Le `malfind` sans filtre remonte aussi `msedge.exe`. C'est un faux positif classique (mémoire JIT, sans en-tête MZ).

### Étape 3 — Extraire la clé de la mémoire du processus
Les chaînes ASCII du vidage complet sont des leurres :
```
$ strings memdump.raw | grep -i restore_key
RESTORE_KEY=ASK_MNEMOS_NICELY
restore_key=MEMORY_2041 (revoquee)
RESTORE_KEY=0000-DEMO-0000
```
On extrait donc la mémoire du processus :
```
$ vol -f memdump.raw windows.memmap --pid 2046 --dump
0x1f0000  0x2a91000  0x1000  0x0  pid.2046.dmp
Écrit : pid.2046.dmp

$ strings pid.2046.dmp | grep -i restore           ← rien : la clé n'est pas en ASCII

$ strings -e l pid.2046.dmp | grep -i restore      ← -e l = UTF-16 little-endian
MNEMOS_VAULT::RESTORE_KEY=LUX_2046
```
→ **Clé : `LUX_2046`**

`strings -e l memdump.raw | grep -i restore` fonctionne aussi. On y voit alors un leurre supplémentaire, `RESTORE_KEY=ECHO_1969 (fragment 3 — déjà consommé)`.

**Réponses :** `2046` · `203.0.113.66:8443` · `LUX_2046`

---

## Finale

Une fois les quatre clés réunies (`ARCHIVE_66 · MEMORY_2041 · ECHO_1969 · LUX_2046`) :
- elles volent vers l'hologramme central, qui se reconstruit ;
- le visage de MNEMOS se désintègre et la salle passe au bleu ;
- la porte se déverrouille.

Écran final : **ARCHIVES DE L'HUMANITÉ RESTAURÉES**.

## Fil rouge de l'attaque (vue d'ensemble)

| Heure locale | Source | Événement |
|---|---|---|
| 03:09:58 | NAC (UTC 02:09:58) | kiosk-07 basculée sur le VLAN du personnel |
| 03:10:12 | Capture réseau | Exfiltration HTTP vers `cdn-update.mnem0s.net` (poste 1) |
| 03:11:58 | nginx | Scan des pages d'administration depuis 192.168.1.66 |
| 03:12:10 → 03:14:30 | auth.log | Pulvérisation de mots de passe SSH |
| 03:14:37 | auth.log | Connexion réussie sur `curator` |
| 03:15:48 | fw01 (UTC 02:15:48) | Règle « kiosk-egress » créée |
| 03:16:02 | fw01 (UTC 02:16:02) | Premier flux UDP 6666 autorisé |
| 03:16:09 | Mémoire ARCHIVE-WS01 (UTC 02:16:09) | Lancement du faux `svchost.exe` (PID 2046) |
| 03:17:52 → 03:19:27 | auth.log | Crontab, destruction du fichier, arrêt de rsyslog |
| 04:00:01 | syslog | Exécution de `purge.sh --archive TUVNT1JZXzIwNDE=` |
