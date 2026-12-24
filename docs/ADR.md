# ADR — Architecture Decision Records

> Format : contexte · décision · conséquences · statut

---

## ADR-001 — Drizzle ORM vs Prisma

**Date** : 2025-01  
**Statut** : ✅ Accepté

**Contexte** : Choix de l'ORM pour PostgreSQL. Prisma est plus populaire, Drizzle plus récent mais plus performant.

**Décision** : Drizzle ORM.

**Raisons** :
- Type-safety SQL native sans génération de code externe
- Bundle size réduit (important pour les connexions lentes)
- Meilleure performance sur les queries complexes (emplois du temps, bulletins)
- API SQL-like plus lisible pour les requêtes multi-joins

**Conséquences** :
- DX légèrement plus verbeux qu'Prisma pour les relations
- Moins de ressources/tutos disponibles en ligne
- Migrations manuelles via `drizzle-kit`

---

## ADR-002 — FSD (Feature-Sliced Design) pour le frontend

**Date** : 2025-01  
**Statut** : ✅ Accepté

**Contexte** : Le projet a ~10 domaines métier distincts (élèves, notes, paiements...). Architecture nécessaire pour éviter le couplage.

**Décision** : Feature-Sliced Design strict (pages → features → entities → shared).

**Raisons** :
- Séparation claire par domaine métier
- Scalabilité : ajout de features sans casser l'existant
- Cohérent avec l'expérience Eventra existante

**Conséquences** :
- Courbe d'apprentissage pour les nouveaux contributeurs
- Discipline stricte sur les imports (ESLint rule `import/no-restricted-paths`)

---

## ADR-003 — Offline-first avec IndexedDB + Sync Queue

**Date** : 2025-01  
**Statut** : ⚠️ Remplacé dans les faits par ADR-010 — l'approche décrite ici (cache du navigateur en IndexedDB, file RTK des mutations) n'a pas été construite et n'est plus prévue : le hors-ligne passe par un serveur local à l'école, et seule la version desktop fonctionne hors ligne.

**Contexte** : Les écoles en RDC ont des coupures internet fréquentes. L'appli doit fonctionner sans réseau.

**Décision** : TanStack Query avec `persistQueryClient` (IndexedDB) + RTK slice `offlineQueue` pour les mutations.

**Raisons** :
- TanStack Query gère déjà le cache — on persiste ce cache
- La sync queue RTK permet de rejouer les mutations en attente à la reconnexion
- Pas besoin d'une lib externe complexe (PouchDB, etc.)

**Conséquences** :
- Complexité accrue sur les mutations (optimistic updates + queue)
- Gestion des conflits à implémenter (last-write-wins par défaut)
- Tests offline obligatoires dans la CI

---

## ADR-004 — Multi-tenant via `sub_school_id`

**Date** : 2025-01  
**Statut** : ✅ Accepté

**Contexte** : La plateforme gère plusieurs écoles et filiales sous un même compte.

**Décision** : Isolation par `sub_school_id` sur toutes les tables du domaine scolaire (row-level security).

**Raisons** :
- Schéma partagé (pas de DB par tenant) = infra simplifiée
- `sub_school_id` déjà présent dans le schéma existant
- RLS PostgreSQL activable pour sécurité additionnelle

**Conséquences** :
- Toutes les queries DOIVENT filtrer par `sub_school_id`
- Middleware qui injecte automatiquement le `sub_school_id` depuis le JWT

---

## ADR-005 — SMS via android-sms-gateway (pas Africa's Talking, pas WhatsApp Business)

**Date** : 2026-09  
**Statut** : ✅ Accepté (révise la décision initiale de 2025-01)

**Contexte** : Les parents n'ont pas tous WhatsApp. Le SMS reste le canal le plus universel en Afrique. Africa's Talking avait été envisagé initialement (ADR-005 v1), mais facture à l'unité — un coût récurrent difficile à absorber sur un pricing à 25-60 USD/mois avec des écoles à faible budget. Les écoles du pilote ont chacune une ligne mobile disponible et de l'argent déjà engagé dans leur forfait/carte SIM.

**Décision** : Chaque sous-école dispose d'un téléphone Android dédié faisant office de passerelle SMS, via l'app open-source [android-sms-gateway](https://github.com/capcom6/android-sms-gateway) (capcom6), utilisée en mode **Cloud Server** (compte cloud unique `api.sms-gate.app`, un `deviceId` par téléphone d'école, pas de mode local/private pour l'instant).

**Raisons** :
- Pas de coût par SMS — utilise le forfait/la SIM déjà payée par l'école
- Open-source, API REST simple, webhooks de statut de livraison (`sms:sent`, `sms:delivered`, `sms:failed`) avec signature HMAC-SHA256
- Mode Cloud Server : un seul compte gère plusieurs devices (un par école), ciblage par `deviceId`, pas de webhook à reconfigurer par école
- Plan gratuit largement suffisant pour le volume du pilote (seuil de vigilance : ~10 000 SMS/jour au total, à réévaluer si dépassé)

**Conséquences** :
- Débit d'envoi limité par le SIM de l'école elle-même (quelques SMS/minute en réglage prudent, pour ne pas se faire flaguer comme spam par l'opérateur) — une diffusion à toute la liste des parents d'une école prend du temps, pas instantané
- Dépendance à la disponibilité physique du téléphone-passerelle (batterie, coupure électrique, connexion data) — voir ADR-007 pour la tolérance aux pannes côté file d'attente
- Fallback in-app systématique : le SMS est une alerte en plus de l'info déjà visible dans l'app, jamais le seul endroit où elle existe
- WhatsApp Business et l'email (prévu ensuite) restent des canaux additionnels possibles via la même abstraction `notifications` (voir ADR-006/ADR-007) sans revoir l'architecture
- **Point de vigilance non résolu** : le compte cloud partagé (`api.sms-gate.app`) est un point de défaillance unique à l'échelle de *toute* la plateforme, pas seulement par école — un incident ou une suspension de ce compte coupe l'OTP et le provisioning pour toutes les écoles en même temps, contrairement à la panne d'un seul téléphone-passerelle. À traiter avant mise en prod (au minimum : le mot de passe/code d'activation reste consultable dans l'écran admin sans dépendre de la livraison SMS, et le job de réconciliation distingue un échec isolé d'un échec agrégé sur plusieurs écoles pour alerter l'opérateur plateforme). Non bloquant pour la conception ci-dessous, à trancher avant l'implémentation du provisioning.

---

## ADR-006 — Authentification multi-identifiants (email, téléphone, username) + OTP SMS

**Date** : 2026-09  
**Statut** : ✅ Accepté (v2 — révise le brouillon initial : `phone` n'est plus un identifiant obligatoire)

**Contexte** : L'auth actuelle est email + mot de passe uniquement (`users.email` unique, pas de `users.phone`). Un premier brouillon de cet ADR rendait `users.phone` obligatoire (`NOT NULL`), au même titre qu'`email`. Deux problèmes à ça : (1) ça impose un backfill de tous les comptes existants, et (2) ça fige l'architecture sur une contrainte motivée par un problème de connectivité propre au Congo-Brazzaville/Kinshasa aujourd'hui, alors que rien ne garantit qu'il sera encore vrai dans 5 à 10 ans. Certains comptes (élèves, personnel dont le contact passe par l'école) n'ont par ailleurs ni email ni téléphone personnel.

**Décision** :
- Trois identifiants de connexion possibles par compte — **email**, **téléphone** (E.164), **username** — chacun optionnel individuellement ; un compte doit en porter au moins un, mais jamais un en particulier n'est imposé.
- Unicité garantie par une table dédiée `user_identifiers` (`id`, `user_id`, `type` enum('email','phone','username'), `value`, `created_at`) avec une contrainte `UNIQUE` sur `value` **toutes valeurs confondues** : un username ne peut jamais coïncider avec l'email ou le téléphone d'un autre compte. Une simple contrainte `UNIQUE` par colonne sur `users` ne le garantirait pas (les trois colonnes seraient uniques chacune dans leur périmètre, pas entre elles).
- `users.email`, `users.phone`, `users.username` restent des colonnes d'affichage sur `users` (nullables), synchronisées à chaque écriture dans `user_identifiers` — pour ne pas casser le code existant qui les lit directement (reçus, module signature, tests). `user_identifiers` reste la seule source de vérité pour la connexion et l'unicité ; une consolidation vers une source unique partout est possible plus tard mais n'est pas nécessaire pour livrer vite.
- Connexion : un seul champ « identifiant » accepte email, username ou téléphone + mot de passe (`POST /auth/login`, résolution via `user_identifiers.value`) ; alternative sans mot de passe : téléphone + code OTP à 6 chiffres (`POST /auth/otp/request` puis `POST /auth/otp/verify`), code dans Redis avec TTL 5 min, tentatives limitées, réponse volontairement neutre pour ne pas révéler si un numéro est enregistré.
- Récupération de compte : l'utilisateur choisit son canal **parmi ceux disponibles sur son compte** — lien de réinitialisation par email, ou code OTP par téléphone. Pas de récupération par username seul (aucun canal de contact associé) : ces comptes restent réinitialisables uniquement par un admin, ce qui est cohérent avec le fait que ce sont des comptes gérés par l'école.

**Raisons** :
- Le mot de passe reste toujours une option de connexion, indépendamment du canal choisi pour la récupération → aucun utilisateur n'est bloqué si le téléphone-passerelle de son école est en panne ou hors-ligne
- Le Congo-Brazzaville et Kinshasa ont une connectivité instable aujourd'hui, mais un système qui verrouillerait tout sur le téléphone serait à revoir prématurément si la situation change dans les 5-10 ans à venir — laisser le choix du canal à l'utilisateur rend l'architecture indifférente à cette évolution
- « Au moins un identifiant parmi trois » ne demande aucune migration de données sur les comptes existants (ils ont déjà un email) — contrairement à un `phone NOT NULL`, qui aurait exigé un backfill
- Le username couvre les comptes sans email ni téléphone personnel (élèves, personnel dont le contact passe par l'école ou le parent)
- Cohérent avec le choix ADR-005 : réutilise le même pipeline `notifications`/gateway SMS pour l'OTP

**Conséquences** :
- Nouvelle table `user_identifiers` + colonnes nullables `phone`, `username` sur `users` — migration purement additive, aucun backfill requis
- Discipline de code à maintenir : toute création/modification d'identifiant écrit dans `user_identifiers` **et** met à jour la colonne miroir correspondante sur `users`
- Nouveaux endpoints : `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/password-reset/request` (email ou téléphone selon le choix de l'utilisateur), `POST /auth/password-reset/confirm`
- Anti-abus **bloquant avant mise en service**, pas une amélioration ultérieure : throttling des demandes d'OTP par numéro (ex. 1/60s, 5/heure), verrou après échecs répétés
- Le frontend gère un écran de connexion avec un seul champ identifiant + bascule « recevoir un code par SMS », et un écran de récupération avec choix du canal parmi ceux disponibles sur le compte
- **Point laissé ouvert** : mécanisme de provisioning d'un nouveau compte — mot de passe temporaire envoyé en clair par SMS (risque : lisible par quiconque a accès à un téléphone partagé, pas de TTL défini) vs code d'activation à usage unique réutilisant le mécanisme OTP (le compte choisit son propre mot de passe à l'activation, rien de lisible ne transite jamais par SMS). À trancher avant l'implémentation de cette partie précise.

---

## ADR-007 — File d'attente des envois SMS : Redis Streams (pas RabbitMQ, pas BullMQ)

**Date** : 2026-09  
**Statut** : ✅ Accepté

**Contexte** : Un SMS ne doit jamais être silencieusement perdu (crash worker, pic d'envoi, téléphone-passerelle hors-ligne). Redis tourne déjà dans le projet (`lib/redis.ts`, persistance `appendonly yes`) pour l'adapter Socket.IO. RabbitMQ apporterait des garanties de livraison au niveau broker mais ajoute une infra supplémentaire ; BullMQ (jobs sur Redis) apporte retries/backoff/rate-limit prêts à l'emploi mais masque le log brut des envois.

**Décision** : Utiliser **Redis Streams** avec consumer groups, un stream par téléphone-passerelle (`sms:out:<deviceId>` pour le bulk, `sms:otp:<deviceId>` pour le transactionnel), plutôt que RabbitMQ ou BullMQ.

**Raisons** :
- Persistance native via la PEL (pending entries list) : un message non `XACK`é après l'appel à la gateway reste récupérable (`XAUTOCLAIM`) si le worker crashe — combiné à `appendonly yes`, aucun SMS accepté par un worker n'est perdu
- Partitionnement naturel par école/device : chaque téléphone a son propre débit et sa propre file, une école ne bloque pas les autres
- Séparation transactionnel/bulk : les OTP et mots de passe temporaires (ADR-006) ne sont jamais retardés par une campagne de masse
- Observabilité native (`XLEN`, `XPENDING`, `XINFO STREAM`) sans outil supplémentaire
- Zéro nouvelle infra — Redis est déjà déployé et persisté

**Conséquences** :
- Le retry/backoff et le dead-letter (`sms:dead:<deviceId>`) doivent être implémentés à la main (pas de fonctionnalité prête à l'emploi comme BullMQ) : sorted set `sms:retry-schedule` (score = timestamp du prochain essai) + ticker qui repousse les entrées échues dans le stream
- `XACK` a lieu au moment où la gateway a accepté l'envoi, pas à la livraison confirmée — le cycle de vie complet (`sent`/`delivered`/`failed`) vit dans la table Postgres `notifications`, mise à jour par le webhook de la gateway (signature HMAC-SHA256 vérifiée) et, en secours, par un job de réconciliation qui poll `GET /messages/{id}` si aucun webhook n'arrive dans un délai donné
- Si RabbitMQ devient nécessaire plus tard (écosystème multi-services/multi-langages du plugin system), cette décision est à rouvrir — non exclu à long terme, simplement pas justifié à l'échelle du pilote
- **Point de vigilance non résolu** : aucune politique de purge/rétention n'est définie sur les streams (`MAXLEN` ou équivalent) — sans elle, `sms:out:<deviceId>` et `sms:otp:<deviceId>` croissent indéfiniment. À définir avant la mise en prod, pas nécessaire pour le pilote à faible volume.

---

## ADR-008 — Rendu des documents : React-PDF dans le backend (pas Gotenberg, pas pdfme)

**Date** : 2026-11  
**Statut** : ✅ Accepté (confirme le choix « React-PDF, un seul moteur » de la conception du moteur de documents)

**Contexte** : Le moteur de documents (bulletins, reçus, certificats, diplômes, inscriptions, fournitures) stocke chaque modèle en base sous forme de JSON en blocs (`header`, `infoGrid`, `gradesTable`, `text`, `signatures`, `qrVerify`…), avec versions immuables et documents émis figés. Il restait à confirmer comment transformer un modèle et ses données en PDF. Un spike (`packages/documents-spike/`) a refait le bulletin et un certificat d'une page avec trois moteurs, sur la même machine (médiane de 50 rendus après 3 de chauffe) :

| | React-PDF (actuel) | pdfme | TipTap → HTML → Gotenberg |
|---|---:|---:|---:|
| Bulletin, médiane | 137 ms | 94 ms | 555 ms |
| Certificat, médiane | 74 ms | 245 ms | 532 ms |
| Premier rendu (à froid) | 0,9 s | 8,9 s | 9,3 s |
| Taille PDF (bulletin / certificat) | 13 / 13 Ko | 17 / 16 Ko | 21 / 24 Ko |
| Lot de 40 bulletins, 4 en parallèle | 12 docs/s | 11,2 docs/s | 3,7 docs/s |

Gotenberg donnait la mise en page la plus souple (HTML + CSS) et un aperçu identique au PDF dans le navigateur, mais il demande un service Chromium à part. Le backend tourne sur l'offre gratuite de Render, qui n'a pas de service privé, limite une instance à 512 Mo, la met en veille après 15 minutes d'inactivité et partage 750 heures par mois entre tous les services du compte.

**Décision** :
- Le PDF est produit **dans le process du backend avec React-PDF** : chaque bloc du modèle est un composant React-PDF.
- Le format des modèles (JSON en blocs, variables `{{chemin|formateur}}`, validation) ne dépend pas du moteur : il reste celui de la conception.
- L'aperçu du back-office est le PDF rendu par le même code que le document final.

**Raisons** :
- Aucun service supplémentaire : compatible avec l'offre gratuite de Render, aucune mise en veille ni quota d'heures de plus
- Le plus rapide du spike sur le certificat, au niveau de pdfme sur le bulletin, et le plus léger en taille de fichier
- Déjà utilisé par `packages/pdf-templates` : l'équipe le connaît, et les composants actuels servent de point de départ aux blocs
- pdfme repose sur des positions fixes : le texte long (certificats, lettres) y est pénible, et il imposerait un autre format de modèle

**Conséquences** :
- La mise en page est limitée à ce que React-PDF sait faire (flexbox, pas de CSS complet) : les blocs comme `frame` (cadre et fond de diplôme) sont à valider tôt
- L'éditeur visuel (étape 5) affichera un aperçu PDF rendu par le backend, pas une page HTML modifiable en direct ; chaque modification demande un nouveau rendu (environ 0,1 s)
- Le rendu consomme la mémoire et le CPU du backend : l'émission en lot (bulletins d'une classe) passe par une tâche en arrière-plan, une classe à la fois, et la mémoire est à surveiller sur l'instance de 512 Mo
- Le package `@school-hub/documents` appelle le rendu à travers un port `PdfRenderer` : passer à Gotenberg plus tard demandera de réécrire les blocs en HTML, mais pas les modèles, l'émission ni les règles
- **À rouvrir** si le backend passe sur une offre payante ou si une mise en page indispensable (diplôme, bulletin officiel de l'EPST) s'avère impossible en React-PDF

---

## ADR-009 — `packages/notifications` comme package interne du monorepo

**Date** : 2026-09  
**Statut** : ✅ Accepté

**Contexte** : Le pipeline décrit par ADR-005/006/007 (auth multi-identifiants + OTP, dispatch SMS, webhook, réconciliation) a peu de couplage avec les modules métier de `backend/src/modules` (students, grades, payments...) — il ne fait que leur fournir un moyen d'envoyer une notification et de vérifier une identité. Le monorepo a déjà ce pattern de frontière avec `packages/pdf-templates`, partagé entre `backend` et `frontend`. La question posée était de savoir si ce même traitement valait pour l'auth/notifications, et si le package devait être conçu pour être réutilisable dans le monorepo "platform" ou le projet "sms" séparé mentionnés comme vision long terme.

**Décision** : Créer `packages/notifications`, package pnpm au même niveau que `packages/pdf-templates` (déjà couvert par le glob `packages/*` de `pnpm-workspace.yaml`, aucune modification de config nécessaire). Contrairement à `pdf-templates`, il n'est consommé que par `backend` (le frontend n'a pas besoin de logique d'envoi SMS). Portée volontairement restreinte à ce repo — pas d'effort de généricité pour une réutilisation dans "platform" ou "sms", cette réutilisation n'étant pas confirmée à ce stade.

Le sens de dépendance reste `backend → packages/notifications`, jamais l'inverse : le package ne dépend pas du schéma Drizzle de `backend/db`. Il déclare une petite interface (`NotificationStore`, `IdentifierStore`) que `backend` implémente et injecte, pour éviter un couplage circulaire et garder le package testable indépendamment de la connexion Postgres réelle.

Le worker Redis Streams tourne **in-process** avec l'API au démarrage du pilote (importé et démarré dans `backend/src/index.ts`) plutôt que comme process séparé — la frontière de package rend ce découplage possible plus tard sans réécriture, mais rien n'oblige à le payer dès maintenant sur un petit VPS.

**Raisons** :
- Frontière de code déjà naturelle, peu de couplage avec les modules métier
- Cohérent avec le pattern déjà en place (`pdf-templates`)
- Prépare un futur découplage du worker en process séparé sans réécriture
- Portée volontairement restreinte : pas de sur-ingénierie pour une réutilisation externe non confirmée

**Conséquences** :
- Nouveau `package.json` (`@school-hub/notifications` ou équivalent) — pas de changement à `pnpm-workspace.yaml`, le glob `packages/*` le couvre déjà
- `backend/src/modules/auth` appelle `packages/notifications` pour déclencher l'OTP ou le provisioning, mais garde la logique JWT/session propre à `backend`
- Le package expose une interface (`NotificationStore`, `IdentifierStore`) plutôt que d'importer directement `backend/src/db` — discipline à maintenir à l'implémentation
- **Aucun scaffolding fait à ce stade** — décision d'architecture seule ; la structure de fichiers, le `package.json` et le code restent à créer

---

## ADR-010 — Serveur local par école, avec synchronisation vers le cloud

**Date** : 2026-11 (décisions prises avec le fondateur le 23 novembre)  
**Statut** : 🚧 En grande partie construit (état au 2026-12-01). Précise ADR-003 : le hors-ligne passe par un serveur local à l'école, et seule la version desktop fonctionne hors ligne.
- **Construit** : D1 (serveur d'école qui fait autorité, ADR-013), D2 (le cloud reçoit, ADR-012), D3 (modifier depuis l'extérieur par demande, avec l'accord du directeur ; ADR-012 point 6 et ADR-014), D4 (la saisie déléguée : le directeur saisit notes et présences au nom d'un professeur ; le code à usage unique et le changement de mot de passe), D5 (clôture des périodes de notes ; feuille de notes imprimable), D6 (état de la synchronisation à l'écran ; PDF figés à l'émission), D7 (le serveur d'école tourne sans Redis, sans LiveKit, sans chat), D8 (fichiers sur disque), D9 pour le développement (SeaweedFS), D10 précisé et commencé par ADR-015 (paquet Windows, sauvegardes).
- **Pas construit** : le déploiement cloud de SeaweedFS (D9), l'application de bureau qui met en place le serveur, l'écran de contrôle et les mises à jour (ADR-015).

**Contexte** :
- Les écoles visées ont une connexion instable. On ignore encore si les coupures durent quelques minutes ou plusieurs jours (question ouverte).
- Chaque école dispose d'un ordinateur, sans forcément quelqu'un pour le maintenir.
- 3 à 5 postes utilisent EcoLinga en même temps dans une école, sur le réseau de l'école.
- À la maison, une seule personne l'utilise dans le cas typique.

**Décisions** :

- **D1 — Un serveur local par école, qui fait autorité pour son campus** (décidé). L'ordinateur de l'école héberge EcoLinga et les autres postes s'y connectent par le réseau local. Pour les données de son campus, le serveur de l'école est le seul à écrire, ce qui évite qu'une même note soit modifiée des deux côtés.
- **D2 — Le cloud reçoit et ne modifie pas le campus** (décidé). Le serveur de l'école envoie ses changements au cloud quand la connexion revient. Le cloud sert de sauvegarde, de consultation (direction du groupe, parents) et de point d'entrée pour les rares modifications à distance (D3). Il ne réécrit jamais une donnée de campus de son propre chef.
- **D3 — Modifier depuis l'extérieur : super-admin, admin ou directeur, par demande en attente** (décidé).
  - Hors de l'école, seuls ces trois rôles peuvent modifier ; un enseignant ne modifie jamais depuis chez lui.
  - La modification est enregistrée comme demande en attente et n'écrase rien.
  - Quand la connexion revient, le serveur de l'école l'applique. Si la donnée a changé entre-temps à l'école, le directeur voit le conflit et choisit : aucune modification n'est perdue sans qu'on le sache.
  - Chaque changement garde qui, quoi et quand.
- **D4 — Quand le professeur ne peut pas saisir, le directeur saisit pour lui depuis son propre compte** (décidé le 2026-11-29 ; remplace la première version, où le directeur utilisait le compte du professeur). Cas couverts : éloignement, panne, difficulté avec l'outil, absence ; le professeur remet un document et le directeur saisit à sa place.
  - **Saisie déléguée** : le directeur reste connecté avec son compte et saisit les notes et les présences au nom d'un professeur qu'il choisit. Chaque saisie garde les deux : qui a tapé (le directeur) et pour qui (le professeur). Pour les notes, `grades.graded_by` garde l'auteur réel, et le professeur concerné est enregistré à côté.
  - Le professeur voit ce qui a été saisi pour lui (« saisi par le directeur le … ») ; après la clôture d'une période (D5), une correction porte le vrai nom de son auteur et un motif écrit.
  - Le directeur n'accède jamais au reste du compte du professeur (chat, messages aux parents, profil) et n'a pas à connaître son mot de passe.
  - Le professeur peut réinitialiser son mot de passe à tout moment, y compris hors ligne, sans dépendre d'un courriel (beaucoup d'enseignants n'en ont pas) : le directeur génère sur le serveur de l'école un code à usage unique de courte durée (15 min), le remet en main propre, et le professeur choisit lui-même son nouveau mot de passe.
  - Le mot de passe (son hash) se synchronise entre l'école et le cloud, pour qu'un changement fait à l'école soit valable partout. Si les deux côtés l'ont changé pendant une coupure, le plus récent gagne — seule exception à « l'école fait autorité » (D1) — et les autres sessions de ce compte sont fermées.
  - Un professeur peut toujours donner son mot de passe : on ne peut pas l'empêcher. On garde donc l'heure et le poste de chaque connexion, et on affiche au professeur sa dernière connexion.
  - **Écartés** : utiliser le compte du professeur (le journal attribuerait au professeur ce que le directeur a saisi, ce qui fragilise les bulletins officiels de D5, et le directeur lirait ses conversations privées) ; « se connecter en tant que » (garde les deux noms, mais ouvre tout le compte et demande un mécanisme de session à part, plus lourd à sécuriser).
  - **À trancher** : le périmètre de la saisie déléguée au-delà des notes et des présences (appréciations, cahier de textes).
- **D5 — Périodes et notes** (décidé).
  - Une période de notes se clôt. Après clôture, une correction demande un motif écrit et reste dans l'historique : c'est la base des bulletins officiels.
  - Une feuille de notes imprimable est générée par classe, puis importée par l'administration : le professeur n'a besoin ni de réseau ni d'écran.
  - **Construit** : une feuille par examen (`GET /api/exams/:id/sheet`, PDF généré à la demande). Elle liste les élèves inscrits de la classe, dans l'ordre alphabétique, avec un numéro, une case « absent » et une colonne d'observations. Son pied de page porte un code calculé sur l'examen et la liste des élèves.
  - **Saisie** : l'administration recopie les notes écrites à la main (`POST /api/exams/:id/sheet/read`), soit une note par ligne dans l'ordre de la feuille, soit « numéro ; note ». Le serveur lit, signale chaque ligne fautive (note au-dessus du maximum, numéro inconnu ou répété, ligne en trop ou manquante) et ne retient rien : les notes sont reportées dans la grille de saisie, qui s'enregistre comme d'habitude, avec les règles de clôture de période et de saisie déléguée.
  - **Le code protège contre une classe qui change** : si un élève est inscrit ou retiré après l'impression, la lecture est refusée (`SHEET_OUTDATED`) plutôt que de mettre une note sur le mauvais élève ; il faut réimprimer.
  - Même droit que la saisie des notes ; pour un rattrapage, personnel de l'école seulement.
  - **Écarté pour l'instant** : la lecture automatique d'une feuille scannée (OCR), trop fragile pour des notes écrites à la main.
- **D6 — Le mode hors ligne sert à saisir et à imprimer** (décidé).
  - Il n'existe que dans la version desktop ; la version web n'a pas de mode hors ligne.
  - L'application prévient quand la connexion tombe et quand elle revient, et affiche l'état réel : serveur de l'école joignable ou non, cloud joignable ou non, nombre de changements en attente.
  - Les documents imprimés sont générés à la demande depuis les modèles et les données PostgreSQL (ADR-008) ; rien n'est stocké en PDF.
  - **À confirmer** : pour les documents signés ou officiels, conserver une copie figée du PDF signé, sinon une nouvelle génération pourrait donner un résultat différent.
- **D7 — Redis, MinIO et LiveKit sont exclus du serveur local** (décidé).
  - En local, Redis ne sert qu'aux indicateurs « en train d'écrire » du chat et au relais Socket.IO entre processus. Un serveur local unique n'a besoin ni de l'un ni de l'autre ; les indicateurs restent en mémoire.
  - Les modules de codes à usage unique et de limitation des tentatives existent mais ne sont importés nulle part : ils ne justifient pas de garder Redis. La méthode de connexion hors ligne reste à vérifier avant de la figer (OTP et anti-abus d'ADR-006, file SMS d'ADR-007).
  - LiveKit (visio, cours en direct) ne peut pas fonctionner hors ligne.
- **D8 — Les fichiers envoyés sont enregistrés sur le SSD du serveur** (décidé).
  - Pièces d'inscription, reçus, documents d'enseignant, pièces jointes du chat et programmes scolaires sont stockés sur le disque du serveur de l'école, consultables depuis les autres postes.
  - Le cloud en reçoit une copie par la file de synchronisation ; la copie locale reste tant que le cloud n'a pas confirmé la réception.
  - Le code passe par l'interface de stockage `FileStore`, avec un adaptateur « disque » en local ; aucun service de stockage objet en local.
- **D9 — Stockage objet au cloud : SeaweedFS plutôt que MinIO** (décidé ; en place dans l'environnement de développement, pas encore au cloud).
  - MinIO : dépôt GitHub archivé par son propriétaire le 25 avril 2026 (lecture seule), image absente de Docker Hub, dernière version publiée en octobre 2025 (mise à jour de sécurité).
  - SeaweedFS : licence Apache 2.0, image Docker officielle active, API compatible S3.
  - Compatibilité vérifiée (SeaweedFS 4.55, `@aws-sdk/client-s3` 3.1077.0) : elle demande une modification. Sans `requestChecksumCalculation: 'WHEN_REQUIRED'`, les envois par URL présignée sont refusés (`400 BadDigest`).
  - Les identifiants passent par `AWS_ACCESS_KEY_ID` et `AWS_SECRET_ACCESS_KEY`. Avec un fichier `-s3.config`, des démarrages ont accepté des accès anonymes (cause non identifiée). `pnpm --filter @school/backend storage:init` crée le bucket et vérifie qu'un accès anonyme est refusé.
  - Le serveur local n'embarque pas SeaweedFS : un dossier sur le disque suffit (D8).
  - Reste à faire : déploiement cloud, transfert des fichiers existants, dev container (encore sur S3Mock). Les variables d'environnement gardent le préfixe `MINIO_`.
- **D10 — Installateur : une application de bureau, sans Docker ni Kubernetes** (décidé par la direction).
  - Le personnel d'école n'installe pas de serveur : `.msi` pour Windows, `.deb` pour Linux.
  - Le paquet contient l'application, le serveur local et la base de données. Le dossier de données est séparé de celui de l'application, pour qu'une réinstallation ne supprime pas les données.
  - Enveloppe : Tauri. Base : PostgreSQL embarqué, en service local.
  - Encore ouverts : la signature du code (coût annuel, sans quoi Windows affiche un avertissement) et l'installation par utilisateur, sans droits administrateur.
  - Conditions de sortie : mise à jour possible par clé USB sans internet ; sauvegarde accessible à l'utilisateur, y compris sur clé USB ; test réel avec une personne non technique sur une machine modeste (4 Go de RAM).
  - Précisé pour Windows par ADR-015 (services Windows, dossier de données, sauvegardes, mises à jour).

**Questions ouvertes** :

| Question | Pourquoi ça compte |
|---|---|
| Quel installateur pour des non-techniciens ? | Direction, enveloppe (Tauri) et base (PostgreSQL) décidées (D10) ; reste à choisir la signature. |
| Que se passe-t-il à la maison ? | Une seule personne dans le cas typique ; à traiter après l'école. |
| Combien de temps durent les coupures ? | Dimensionne la file de synchronisation et la gestion des conflits. |

**Ordre de construction proposé** :
1. Définir les données synchronisées (présences et notes d'abord), la règle de conflit par type et le modèle de demande en attente.
2. Faire tourner EcoLinga sur un serveur local réduit, sans synchronisation, sur un ordinateur d'école.
3. Ajouter la synchronisation avec le cloud (ADR-003).
4. Installateur simple, puis mises à jour et sauvegardes.
5. Plus tard : la maison et les usages hors école.

**Hors périmètre** :
- Le code serveur d'un autre projet de l'entreprise n'est pas réutilisé ; seul le concept est repris.
- Pas de serveur partagé entre plusieurs écoles : un serveur par école.

**Conséquences** :
- ADR-003 reste valable pour la file de synchronisation, mais elle part du serveur de l'école vers le cloud, et non plus seulement du navigateur (IndexedDB) ; la règle « last-write-wins par défaut » est remplacée, pour les modifications à distance, par les demandes en attente de D3.
- Le backend doit pouvoir démarrer sans Redis : adapter Socket.IO et indicateurs de frappe en mémoire quand Redis n'est pas configuré (D7).
- **Point de vigilance (état du code, novembre 2026)** : `FileStore` n'existe aujourd'hui que dans le module documents (`backend/src/modules/documents/adapters/s3-file-store.ts`). Les pièces jointes, le chat et les programmes appellent S3 directement (`backend/src/config/storage.ts`, `attachments.service.ts`, `curricula.files.service.ts`) et reposent sur des URL présignées : le navigateur envoie le fichier directement au stockage. D8 demande donc de faire passer ces modules par `FileStore`, et de prévoir une route d'upload sur le serveur local (ou un adaptateur disque qui imite les URL présignées).
- Saisie déléguée (D4) : les routes d'écriture des présences n'autorisent aujourd'hui que `admin`, `teacher` et `super_admin` (`backend/src/modules/attendances/attendances.router.ts`) ; le directeur doit y être ajouté, et notes comme présences doivent enregistrer l'auteur réel et le professeur concerné.
- Gros chantier côté desktop : l'application Tauri actuelle (v0.1.x) est un client léger qui parle à l'API hébergée. Embarquer le backend Node et PostgreSQL dans le paquet est un travail distinct, à valider sur la machine de 4 Go de RAM.

---

## ADR-011 — Modèle de synchronisation : données, sens et règles de conflit

**Date** : 2026-11-29  
**Statut** : ✅ Construit (état au 2026-12-01), sauf ce qui est listé ci-dessous.
- **Famille 1 (l'école écrit, le cloud reçoit)** : synchronisées aujourd'hui `workers`, `teachers`, `teacher_schools`, `parents`, `students`, `parent_students`, `users` et `user_identifiers`, `academic_periods`, `courses`, `classes`, `class_courses`, `enrollments`, `schedules`, `events`, `exams`, `exam_results`, `grades`, les présences des élèves et des enseignants, les documents émis avec leurs PDF, la numérotation, les signatures, les partages aux parents, les clôtures de périodes, les programmes (`curricula`, `curriculum_classes`), les pièces jointes du campus (`attachments`, avec leurs fichiers), les signalements (`reports`, `report_status_history`). **Pas encore** : les paiements (la fonctionnalité n'est pas en service).
- **Famille 2 (le cloud écrit, l'école reçoit)** : les lieux (pays, départements, villes, quartiers), `schools`, `sub_schools`, les modèles de documents avec leurs dossiers, versions, règles et barèmes de notation.
- **Famille 3 (cloud uniquement)** : le chat, la visio et les cours en direct sont refusés sur un serveur d'école (`CLOUD_ONLY`).

**Contexte** : ADR-010 fixe l'architecture (un serveur local par école qui fait autorité, un cloud qui reçoit). Il reste à dire, pour chaque donnée, si elle existe sur le serveur local, dans quel sens elle circule et ce qui se passe en cas de conflit.

**Décision** — trois familles de données :

1. **Données du campus : l'école écrit, le cloud reçoit.**
   - Tables : `attendances`, `grades`, `exam`, `academicPeriod` (avec sa clôture), `enrollments`, `students`, `parents` (liens avec les élèves), `classes`, `courses`, `schedule`, `documents` émis, `attachments` et leurs fichiers, `curricula`.
   - L'école fait autorité (ADR-010 D1). Une modification faite depuis le cloud devient une demande en attente arbitrée par le directeur (D3), jamais une écriture directe.
2. **Données de référence : le cloud écrit, l'école reçoit en lecture seule.**
   - Tables : `school`, `subSchool`, `country`, `city`, `district`, `department`, modèles de documents.
   - Le cloud fait autorité. Elles changent rarement et descendent vers l'école au retour de la connexion.
3. **Cloud uniquement : absentes du serveur local.**
   - **Chat** (`chat`), pour tout le monde, y compris entre professeurs et direction à l'intérieur de l'école : il ne fonctionne pas hors ligne. Le serveur local n'a donc ni chat ni Socket.IO.
   - Visio et cours en direct (`liveSessions`, `videoCallSessions`, LiveKit, ADR-010 D7), envois de SMS (ADR-005, ADR-007), `workers`.

**Règles de conflit** :

| Donnée | Règle |
|---|---|
| Notes, présences | L'école gagne. Une modification à distance devient une demande en attente arbitrée par le directeur. Après clôture d'une période, une correction exige un motif écrit (ADR-010 D5). |
| Élèves, inscriptions, liens parents | L'école gagne. Un parent ne modifie rien directement (ADR-010 D3). |
| Mot de passe | Le changement le plus récent gagne, et les autres sessions du compte sont fermées (ADR-010 D4). |
| Données de référence | Le cloud gagne. |

**Archiver, jamais supprimer** : un élève ou une inscription retiré est archivé, pas supprimé. Il garde ainsi ses notes, ses bulletins et son historique (certificats, attestations, réinscription), et l'archivage circule comme n'importe quelle modification : aucune suppression à transmettre au cloud.

**Hors périmètre** : les paiements. La fonctionnalité n'est pas en service ; leur synchronisation sera décidée quand elle le sera.

**Raisons** :
- Une seule source d'écriture par famille : les conflits ne peuvent naître que des demandes à distance, qui passent par le directeur.
- Retirer le chat du serveur local supprime Socket.IO et Redis côté école (ADR-010 D7) au lieu de les remplacer.
- L'archivage évite de concevoir un mécanisme de suppressions synchronisées, et répond à un besoin métier réel (historique des anciens élèves).

**Conséquences** :
- Les identifiants sont déjà des UUID (`defaultRandom()`) : l'école et le cloud créent des lignes sans collision.
- Les élèves sont déjà archivés (`students.deleted_at`, `students.service.ts`), mais les inscriptions sont supprimées physiquement (`enrollments.service.ts`) : il faut un archivage des inscriptions.
- Plusieurs clés étrangères sont en `onDelete: 'cascade'` (par exemple `grades.student_id`, `enrollments.student_id`) : avec l'archivage, ces cascades ne doivent plus se déclencher dans l'usage normal. Toute suppression physique restante sur une donnée du campus est à recenser.
- La version desktop hors ligne masque le chat et la visio, et l'indique à l'utilisateur.
- Restent à définir avant de coder : le format de la file de synchronisation (journal des changements, ordre, reprise après coupure) et le modèle des demandes en attente.

---

## ADR-012 — File de synchronisation et demandes en attente

**Date** : 2026-11-29 (révisé le 2026-11-30, voir « Ce que l'implémentation a changé »)  
**Statut** : ✅ Construit, API et écrans (état au 2026-12-01) : l'envoi de l'école au cloud (points 1, 3, 4, 5), le journal cloud → école (point 2) et les demandes en attente (point 6). Reste ce qui est listé dans « Ce qui reste ».

**Contexte** : ADR-011 dit quelles données circulent et dans quel sens. Il reste à dire comment : comment un changement fait à l'école arrive au cloud sans se perdre ni être appliqué deux fois, comment l'envoi reprend après une coupure de plusieurs jours, et comment une modification faite à distance (ADR-010 D3) est appliquée à l'école.

**Décision** :

1. **De l'école vers le cloud : une file d'envoi transactionnelle.**
   - Une table `sync_outbox` sur le serveur de l'école. Chaque modification d'une donnée du campus y écrit une ligne **dans la même transaction** que la modification : si l'une est enregistrée, l'autre aussi, même si le PC s'éteint brutalement. Ce sont des **triggers PostgreSQL** qui l'écrivent, pas le code des services (voir la révision).
   - Chaque entrée porte l'**état complet de la ligne** (pas une différence). Le cloud fait un « créer ou remplacer » par UUID : recevoir deux fois la même entrée ne change rien, ce qui rend les renvois sans danger.
   - Chaque entrée a un numéro croissant, qui fixe l'ordre d'envoi. L'envoi se fait par lots de 500 entrées ; l'école marque comme envoyées **exactement les entrées de chaque lot confirmé**, et renvoie simplement ce qui ne l'est pas après une coupure. Le cloud n'ignore aucune entrée d'après son numéro (voir la révision).
   - Un fichier est envoyé **avant** la ligne `attachments` qui le décrit ; la copie locale reste sur le disque jusqu'à la confirmation du cloud (ADR-010 D8).
   - L'archivage (ADR-011) est une modification comme une autre. Les tables où l'on supprime encore vraiment (notes, présences…) envoient la suppression, avec le dernier état de la ligne : sinon le cloud garderait ce qui a été effacé à l'école.
2. **Du cloud vers l'école : un journal par école.** Les données de référence, les demandes en attente et les mots de passe descendent par le même mécanisme en sens inverse : un journal tenu par le cloud pour chaque école, lu par l'école à partir du dernier numéro qu'elle a appliqué.
3. **C'est toujours le serveur de l'école qui appelle le cloud**, pour envoyer comme pour récupérer. Le cloud ne se connecte jamais à l'école : aucun port à ouvrir, aucune box à configurer.
4. **Identité du serveur d'école** : chaque serveur reçoit à l'installation un jeton qui lui est propre, révocable depuis le cloud, et limité à sa sous-école. Il ne réutilise jamais le compte d'un utilisateur.
5. **Versions plutôt qu'horloges.** On ne se fie pas à l'heure des PC d'école (pile du BIOS morte, mauvais fuseau). Les notes et les présences des élèves ont un compteur `version`, incrémenté par un trigger à chaque modification (les autres tables l'auront quand les demandes en attente en auront besoin) ; c'est lui, et jamais `updated_at`, qui sert à détecter un conflit. Pour les mots de passe (ADR-010 D4), « le plus récent » se mesure à l'**heure de réception par le cloud**.
6. **Les demandes en attente (ADR-010 D3).**
   - Une table `change_requests` dans le cloud : entité et identifiant visés, champs modifiés (valeur avant, valeur demandée), **version de la ligne au moment de la demande**, auteur, motif, statut (`pending`, `applied`, `conflict`, `rejected`), et qui l'a tranchée et quand.
   - Quand l'école la reçoit :
     - la ligne n'a pas changé depuis (même version) et la demande est **celle d'un directeur** : elle est **appliquée automatiquement** et passe en `applied`, sous la responsabilité du directeur (ADR-014) ;
     - la ligne n'a pas changé mais la demande vient d'un autre rôle (admin, super-admin) : elle **reste `pending`** jusqu'à l'accord du directeur ;
     - la ligne a changé entre-temps : la demande passe en `conflict`, et le directeur voit les trois valeurs (d'origine, actuelle à l'école, demandée) pour choisir ;
     - la donnée appartient à une période clôturée (ADR-010 D5) : jamais d'application automatique, le directeur tranche et le motif est exigé.
   - Une demande non tranchée **reste en attente** sans expiration : rien n'est perdu sans qu'on le sache.
   - Le résultat remonte au cloud par la file normale : la ligne modifiée, et le nouveau statut de la demande.

**Raisons** :
- La file transactionnelle garantit qu'aucun changement accepté à l'école n'est perdu, sans dépendre d'un service de messagerie.
- Envoyer l'état complet rend chaque envoi rejouable : une connexion qui coupe au milieu d'un lot n'a aucune conséquence.
- Une seule direction d'appel (l'école vers le cloud) marche derrière n'importe quelle connexion, y compris un partage de connexion depuis un téléphone.
- Les compteurs de version détectent les conflits sans dépendre d'horloges que personne ne règle.

**Conséquences** :
- Nouvelles tables : `sync_outbox` (serveur d'école), journal descendant par école, curseurs de synchronisation et `change_requests` (cloud).
- Colonne `version` sur les notes et les présences, augmentée par un trigger : aucun service n'a à y penser.
- Une écriture ne peut plus oublier `sync_outbox` : les triggers couvrent toute écriture d'une table synchronisée, y compris une future ou une correction faite à la main. Une table **ajoutée** au campus doit en revanche recevoir son trigger et sa règle d'appartenance (`SYNCED_TABLES`).
- La taille d'un lot et le rythme des envois sont à régler sur une vraie connexion d'école.
- Écran du directeur : liste des demandes en conflit, avec les trois valeurs et le choix.
- Le chargement initial et la réinstallation sur un nouveau PC sont traités par ADR-013 D4 (export du campus, `server:activate`).

**Ce que l'implémentation a changé (2026-11-30)** :
- **Des triggers plutôt qu'un chemin d'écriture dans le code.** Les notes s'écrivaient à quatre endroits et les présences à cinq : un appel à ajouter dans chacun aurait pu être oublié, aujourd'hui ou plus tard. Un trigger `AFTER INSERT OR UPDATE OR DELETE` sur chaque table du campus enregistre le changement dans la même transaction, quel que soit le code. La file n'est remplie que si `sync_settings.outbox = on`, ce que fait la fin de l'import du campus : le cloud n'en remplit jamais, et les lignes importées n'y entrent pas.
- **Les suppressions circulent** (entrée `delete` avec le dernier état de la ligne), puisque notes et présences se suppriment encore pour de bon.
- **Le cloud n'ignore aucune entrée d'après son numéro.** Le numéro est pris au moment de l'écriture, pas à la fin de la transaction : une saisie numérotée 12 peut se terminer après une saisie 15. Ignorer « tout ce qui est en dessous du dernier numéro reçu » l'aurait perdue sans bruit, ce qui arrive dès que plusieurs postes saisissent en même temps. Le cloud applique donc chaque entrée reçue, ce que rend sûr l'état complet de la ligne : pour une même ligne, les numéros suivent toujours l'ordre des changements, PostgreSQL la verrouillant pendant qu'elle change. Le numéro le plus haut reçu (`last_received_seq`) n'est plus qu'une information.
- **Toutes les tables du campus**, pas seulement notes et présences : une note pointe vers son examen, sa classe, son cours, que le cloud doit avoir. Chaque table dit comment ses lignes appartiennent au campus (par `sub_school_id`, par l'élève, l'examen, la classe, ou la fiche de la personne pour un compte, jamais un super-admin) ; c'est vérifié avant l'écriture du lot (rien d'un autre campus n'est écrasé ni supprimé) et après (ce qui reste est bien au campus).
- **Une erreur de données répond 409** (un examen inconnu, un doublon) : le serveur s'arrête avec la raison, au lieu de croire à une panne et de réessayer sans fin.
- **Le cloud garde la version de l'école** : le trigger de version ne fait rien pendant une réception (`SET LOCAL ecolinga.applying_sync = 'on'`), sinon les deux côtés n'auraient jamais la même version et les conflits ne se verraient plus.
- **Le journal descendant est confirmé entrée par entrée** (`sync_journal`, un par serveur), et non lu « à partir du dernier numéro » : même raison que dans l'autre sens. Le serveur lit ce qui n'est pas confirmé (`GET /api/school-servers/changes`), l'applique en une transaction, puis confirme ces numéros-là.
- **Une donnée de référence part avec ses parents** (pays → département → ville → quartier → école → campus), lus avec un verrou partagé : un établissement qui change de quartier arrive avec le quartier, et un changement simultané d'un parent ne peut pas être doublé par un état plus ancien. Les suppressions ne descendent pas.
- **Le serveur d'école n'accepte que la référence et les demandes** : une donnée de campus envoyée par le cloud arrête la synchronisation (ADR-010 D2).
- **Demandes en attente** : modification seulement (ni création ni suppression), sur les notes (`score`, `maxScore`, `coefficient`, `comment`) et les présences des élèves (`status`, `reason`, `note`), avec un motif obligatoire. La demande est évaluée dès sa réception. Le directeur tranche un conflit en indiquant la version qu'il a vue ; si la ligne a encore changé, il doit la relire.
- **Le cloud ne reprend de l'école que la décision** (statut, auteur, date, note) : un serveur d'école ne peut ni créer une demande, ni la supprimer, ni changer qui a demandé quoi.
- **Auteur** : la note ou la présence modifiée porte le compte du demandeur, ou aucun si ce compte n'existe pas à l'école (super-admin) ; la demande garde son nom dans les deux cas.
- **Les documents descendent** (migrations 0032 et 0033) : dossiers, modèles et leurs versions, règles et leurs versions, barèmes de notation, et ce qu'un campus laisse demander aux familles. Un modèle du groupe (sans sous-école) va à tous les campus du groupe, celui d'une sous-école à ce campus seul ; le serveur refuse toute ligne d'un autre groupe ou d'un autre campus. Le journal porte maintenant l'opération (`delete` avec le dernier état) ; les versions ne sont jamais supprimées.
- **Les auteurs de ces lignes n'ont plus de clé étrangère** : un super-admin, qui reste dans le cloud, a créé la plupart des modèles. Garder la contrainte aurait fait perdre ces modèles à l'école ou bloqué l'envoi.
- **Un serveur d'école n'installe aucun modèle de base** et ne modifie ni modèle, ni dossier, ni règle, ni barème (erreur 409 `CLOUD_ONLY`) : il les reçoit du cloud avec les mêmes identifiants, faute de quoi un document émis à l'école serait incompréhensible pour le cloud. L'interface cache « Modèles de documents » (capacité `templates`).
- Le chargement initial (format 2 de l'export) contient ces tables.
- **Les demandes de documents des familles** (migrations 0035 et 0036) : la famille demande et annule dans le cloud (le serveur d'école refuse : `CLOUD_ONLY`) ; une demande, ou son annulation, descend au serveur de son campus, qui prévient son personnel. L'école répond (émission ou refus, seulement là : le cloud refuse avec `AT_SCHOOL`) et **sa décision remonte** ; le cloud ne reprend que cela (état, qui, quand, motif, document), jamais qui a demandé quoi, et prévient la famille **une seule fois**, même si le lot est renvoyé. **L'école l'emporte** : une demande que l'école a commencé à traiter, ou traitée, ignore une annulation faite entre-temps, et sa décision l'emporte sur une annulation faite dans le cloud. Ce que l'école reçoit du cloud ne repart pas vers le haut (`ecolinga.applying_sync` : le trigger d'envoi s'abstient), et ce que le cloud reçoit de l'école ne redescend pas. Qui a demandé et qui a traité n'ont plus de clé étrangère : le compte d'une famille peut n'exister que dans le cloud. Les demandes déjà faites sont dans le premier chargement (format 4).
- **Les documents émis montent** (migration 0034) : `issued_documents`, la numérotation (`document_number_sequences`), `document_signatures` et `document_parent_shares` suivent le trigger d'envoi des tables du campus. **Le PDF figé part avant sa ligne** (`PUT /api/school-servers/files`, corps = le PDF) ; le cloud refuse la ligne d'un document dont le PDF manque ou dont la clé n'est pas un PDF de ce campus. La copie locale reste. Le PDF d'un document émis avant le serveur est récupéré à la demande (`GET …/files`), puis gardé.
- **Le cloud n'émet, ne révoque ni ne signe plus pour un campus qui a son serveur** (409 `AT_SCHOOL`) : la numérotation n'a ainsi qu'un seul auteur, l'école, qui la reprend du chargement initial (format 3). Les clés de fichier acceptées sont celles que le moteur produit, `documents/<groupe>/<campus>/<type>/<id>.pdf`, et celles du campus seulement.
- **Écritures directes refusées dans le cloud** (migration 0037) pour un campus qui a son serveur actif. Les notes, résultats d'examen et présences des élèves le sont par leurs services (erreur 409 `USE_CHANGE_REQUEST`, qui renvoie vers « Modifications demandées »). **Tout le reste des tables du campus l'est par une garde dans la base** (trigger `BEFORE INSERT OR UPDATE OR DELETE`), quel que soit le code qui écrit, y compris du code futur : élèves, parents et leurs liens, enseignants et leur place, personnel, comptes et leurs identifiants, périodes, cours, classes, inscriptions, emplois du temps, événements, examens et résultats, présences des enseignants. Le cloud répond 409 `AT_SCHOOL` avec le message de la base. Sont laissés passer : l'école elle-même (sa base a `sync_settings.outbox = on`), ce que le serveur d'école envoie (`ecolinga.applying_sync`), la **date de dernière connexion** d'un compte (le cloud la tient), et tout campus sans serveur ou à serveur révoqué. Conséquences : un compte, un élève ou une classe d'un tel campus se crée à l'école ; les présences des enseignants n'ont pas de demande de modification ; un enseignant créé dans le cloud avant d'avoir une place peut rester sans place si on le rattache ensuite à un tel campus.
- **Remplacement d'un PC** : les demandes non tranchées sont renvoyées au nouveau serveur.
- **Seul un directeur s'applique sans permission** (`requested_by_role`) : celle d'un autre rôle attend toujours l'accord du directeur, même si la donnée n'a pas changé. Le directeur autorise ou refuse aussi bien une demande `pending` qu'une demande en `conflict`. Les demandes d'avant ce changement comptent comme n'étant pas d'un directeur.
- **Notifications** : à l'école, **tous les directeurs du campus sont prévenus** d'une demande qui attend leur décision (celle d'un autre rôle, ou sur une donnée modifiée entre-temps), une fois par demande même si le lot est renvoyé ; celle d'un directeur, appliquée seule, ne prévient personne (il a déjà son avertissement, ADR-014). Dans le cloud, **la personne qui a demandé est prévenue une seule fois** quand le directeur a appliqué ou refusé (le changement d'état fait foi : un lot renvoyé ne la prévient pas de nouveau).
- **Mots de passe** (migration 0038) : le directeur ou l'admin donne **un code à usage unique** (8 caractères, 15 minutes, 5 essais, un seul usage) à quelqu'un de son école (enseignant, personnel, secrétaire, parent, élève : jamais un compte avec autant de droits que le sien) ; la personne choisit **elle-même** son mot de passe sur la page publique de réinitialisation, et le directeur ne le connaît jamais. Un nouveau code annule celui qui attend ; seul un hash est gardé, lié au compte et au serveur ; le code reste sur le serveur qui l'a produit et ne se synchronise pas. Chacun peut aussi changer son mot de passe en donnant l'ancien. **Un nouveau mot de passe ferme les autres sessions** (`users.password_changed_at` : le jeton de renouvellement émis avant est refusé ; le jeton d'accès, court, s'éteint seul). **Pour un campus qui a son serveur, cela se fait à l'école** (le cloud répond 409 `AT_SCHOOL`) : la règle « le plus récent gagne » d'ADR-010 D4 n'a donc plus lieu d'être, puisque le cloud n'écrit plus les comptes de ce campus ; le hash et la date du changement remontent au cloud par la file d'envoi.
- **Périodes de notes clôturées** (migrations 0039 et 0040) : le directeur **ou l'admin** clôture une période, ou la rouvre avec un motif ; jamais automatiquement à la date de fin. **Clôturée, ses notes et résultats d'examen ne se corrigent que par le directeur ou l'admin, avec un motif écrit** (3 caractères au moins) : un enseignant est refusé (403 `PERIOD_CLOSED`) et demande la correction au directeur, qui la saisit pour lui par la saisie déléguée. Une garde dans la base (`EC002`) tient pour tout code qui écrit ; le motif est gardé **dans l'historique** avec l'auteur et les valeurs. Les présences ne sont pas concernées. Les clôtures et réouvertures (qui, quand, pourquoi) sont dans `academic_period_events`, non modifiables, et remontent au cloud ; clôturer se fait à l'école pour un campus qui a son serveur (le cloud répond `AT_SCHOOL`). **Une demande de modification sur une période clôturée n'est jamais appliquée seule, même celle d'un directeur** ; quand le directeur l'autorise, son motif de demande devient celui de la correction. **Le bulletin officiel n'existe que pour une période clôturée** : signer, émettre un bulletin (moteur de documents) et le demander pour une famille sont refusés tant que la période est ouverte (409 `PERIOD_OPEN`). Sur une période ouverte, le personnel de l'école obtient un **bulletin provisoire** (filigrane « PROVISOIRE », mention que les notes peuvent changer, ni signature ni QR) ; la famille n'obtient rien et ne voit que les périodes clôturées dans ses demandes. Une période rouverte fait repasser le bulletin en provisoire et suspend ses signatures ; une fois reclôturée, une signature redevient valable si les notes n'ont pas changé (sinon elle est périmée, comme avant, et le directeur resigne). Les documents déjà émis et figés ne changent pas. Aucune migration.
- **Programmes, pièces jointes et signalements** (migrations 0041 à 0043) : les **programmes** et leurs classes sont écrits à l'école et montent ; le cloud ne les écrit plus (garde, 409 `AT_SCHOOL`). Les **pièces jointes** du campus (inscription, enseignant, programme, signalement) montent avec leur **fichier, envoyé avant la ligne** par le même chemin que les PDF de documents, généralisé : les clés acceptées sont `documents/<groupe>/<campus>/<type>/<id>.pdf` et `schools/<campus>/<type>/<enregistrement>/<id>.<extension>`, celles du campus seulement, et le type du fichier vient de son nom, jamais de l'expéditeur. Un fichier qu'un serveur d'école n'a pas (un programme déposé avant lui) est **récupéré dans le cloud à la première ouverture, puis gardé**. Un **signalement** peut naître dans le cloud (une famille, un élève, un enseignant chez eux, même pour un campus qui a son serveur) ou à l'école ; il est **traité à l'école**, le cloud refusant de le faire (`AT_SCHOOL`). Un signalement fait dans le cloud **descend** au serveur du campus avec ses pièces à l'appui (leurs fichiers d'abord) ; le traitement **remonte**, et le cloud n'en reprend que l'état, l'affectation, la note de résolution et sa date, jamais ce qui a été signalé ni qui l'a signalé. L'historique des états est ajouté une seule fois. Le signalant n'a plus de clé étrangère (son compte peut n'exister que dans le cloud). Le premier chargement (format 6) les contient, sauf les fichiers. **Un signalement prévient le directeur et les administrateurs du campus**, à l'école comme dans le cloud : à sa création, et à son arrivée à l'école quand il vient du cloud (une seule fois, même si le lot est renvoyé). La notification ne dit que la catégorie : qui a signalé, et ce que dit le signalement, se lit dans le signalement.
- **Écran « Modifications demandées »** (super-admin, admin, directeur), affiché dans le menu seulement pour un campus concerné : nouvelle demande dans le cloud ; sur le serveur de l'école, les conflits avec les trois valeurs et le choix du directeur. Chaque demande garde en clair l'élève et la donnée visée, lisibles même après sa suppression.

**Ce qui reste** :
- Images des modèles (`template_assets`) : les lignes descendent, mais leurs fichiers pas encore. Aucun code n'en crée aujourd'hui ; quand l'envoi existera, le fichier devra précéder sa ligne (point 1).
- **Les tables qui ne sont pas synchronisées** (paiements, chat) restent modifiables dans le cloud : elles ne montent pas, et rien ne les écrase. Les pièces jointes d'une conversation, d'un message ou d'un paiement ne sont pas non plus de celles de l'école.

---

## ADR-013 — Serveur d'école : mise en service, adresse et capacités

**Date** : 2026-11-29  
**Statut** : ✅ Construit pour D1 à D6 (état au 2026-12-01) : serveur optionnel, un par campus, code d'activation à usage unique, export du campus et chargement initial (format versionné), adresse saisie sur les autres postes, capacités annoncées par l'API (`/api/capabilities`). Le suivi du serveur par le cloud (D4.4) : le cloud connaît sa dernière connexion, sa version et, depuis le 2026-12-03, son retard d'envoi. Le serveur d'école le déclare lui-même (`POST /api/school-servers/report` : nombre de changements pas encore envoyés, le plus ancien, détail par table) au début et à la fin de chaque tour, sans le répéter s'il ne change pas ; le cloud garde le dernier relevé et sa date, et l'écran du serveur l'affiche. C'est un relevé, pas un compte en direct : il est aussi vieux que sa date, et reste muet tant que le serveur ne joint pas le cloud, ce que l'écran signale quand le relevé est ancien. La mise en service par un installateur relève d'ADR-015. Complète ADR-010 et traite le chargement initial laissé ouvert par ADR-012.

**Contexte** : l'API sait désormais tourner sans Redis, sans stockage objet et sans LiveKit (ADR-010 D7, D8), donc sur un simple PC d'école. Il reste à dire quelles écoles ont un serveur, comment un PC devient le serveur d'un campus précis, comment les autres postes le trouvent, et ce que l'interface montre quand elle parle à un serveur d'école plutôt qu'au cloud.

**Décisions** :

- **D1 — Le serveur d'école est optionnel** (décidé). Créer une école ne l'oblige pas à avoir un serveur : une école bien connectée reste en « mode cloud », comme aujourd'hui. On active un serveur là où les coupures le justifient.
- **D2 — Un serveur par campus** (décidé). Un serveur sert une sous-école (`sub_school_id`), l'unité déjà utilisée pour isoler les données (ADR-004). Un seul serveur actif par campus à la fois.
- **D3 — L'école utilise son propre PC** (décidé). EcoLinga ne fournit pas de matériel : l'école installe le logiciel sur un ordinateur qu'elle possède. Conséquence : des machines très variées, d'où l'exigence d'ADR-010 D10 de tester sur une machine modeste (4 Go de RAM), et une configuration minimale à publier.
- **D4 — Mise en service par code d'activation, avec internet une seule fois** (décidé).
  1. Dans le cloud, la fiche du campus a une section « Serveur de l'école » (état : non installé, actif, révoqué). Le super-admin ou l'admin génère un **code d'activation** à usage unique, valable quelques jours, à côté du lien de téléchargement de l'installateur.
  2. À l'installation, on choisit « Ce PC est le serveur de l'école » et on saisit le code.
  3. Le cloud vérifie le code et le marque utilisé, puis renvoie au serveur son **jeton de serveur** (révocable, limité au campus : ADR-012 point 4) et les **données de départ** du campus (école, comptes, classes, données de référence). C'est le chargement initial qu'ADR-012 laissait ouvert.
  4. Le cloud suit chaque serveur : dernière connexion, version, dernière synchronisation, changements en attente.
  5. **Remplacer un PC** (panne, vol) : révoquer l'ancien jeton, générer un nouveau code ; le nouveau PC récupère tout depuis le cloud. Ce qui n'était pas encore synchronisé ni sauvegardé sur l'ancien PC est perdu (d'où les sauvegardes d'ADR-010 D10).
- **D5 — L'adresse du serveur est saisie au premier lancement** (décidé). Aujourd'hui l'adresse de l'API est figée à la compilation (`VITE_API_URL`) ; l'application desktop doit pouvoir la changer.
  - Sur le PC serveur, l'application utilise `localhost` et affiche l'adresse que les autres postes doivent saisir (par exemple `http://192.168.1.10:3000`), avec un QR code.
  - Sur les autres postes, un écran « Adresse du serveur de l'école » avec « Tester la connexion » ; l'adresse est mémorisée.
  - À l'installation, l'adresse IP du PC serveur est réservée dans la box (bail DHCP statique), pour qu'elle ne change pas au redémarrage.
  - Plus tard : découverte automatique sur le réseau local (mDNS), souvent bloquée par les pare-feux Windows, donc pas dans la première version.
- **D6 — L'API annonce ses capacités, l'interface s'y adapte** (décidé). Une route publique `GET /api/capabilities` répond par exemple `{ mode: 'school', video: false, chat: false }`. Le frontend cache le chat, la visio et les cours en direct quand ils ne sont pas disponibles (ADR-011, ADR-010 D7), et affiche le bandeau d'état de connexion d'ADR-010 D6.

**Modèle de données (cloud)** :
- `school_servers` : campus, état, empreinte du jeton, date d'activation, dernière connexion, version, nom de la machine. Un seul serveur actif par campus.
- `server_activation_codes` : campus, empreinte du code (jamais le code en clair), expiration, date d'utilisation, auteur.

**Raisons** :
- Optionnel : les écoles bien connectées n'ont rien à installer ni à maintenir.
- Par campus : réutilise l'isolation existante par `sub_school_id`, sans nouveau découpage.
- Le PC de l'école : aucun coût de matériel ni de logistique pour EcoLinga.
- Le code d'activation lie un PC à un campus sans jamais transmettre de mot de passe, et une seule connexion suffit pour amorcer le serveur.

**Conséquences** :
- Le frontend desktop doit lire l'adresse de l'API à l'exécution, et non plus seulement à la compilation.
- Un mode « serveur d'école » de l'API : `STORAGE_DRIVER=disk`, sans `REDIS_HOST` ni LiveKit, plus son jeton de serveur.
- Une configuration minimale du PC est à définir et à publier (mémoire, disque, système).
- **Ordre de construction** : D6 (capacités et masquage, petit), puis D5 (adresse configurable), puis D4 (activation, qui touche déjà à la synchronisation).

---

## ADR-014 — Historique des modifications et avertissements

**Date** : 2026-11-30  
**Statut** : ✅ Construit pour les notes et les présences des élèves.

**Contexte** : dans une école qui a son serveur, le directeur fait autorité (ADR-010 D1) et peut modifier ou supprimer une note ou une présence directement. On ne l'en empêche pas : il est responsable de ses actes. Mais pour qu'il en voie les conséquences, et pour que la plateforme sache ce qui a changé, ce qui s'est passé doit rester visible.

**Décision** :
- **Pas de sanction.** Aucun retrait de droits : le directeur reçoit seulement un avertissement et peut relire l'historique.
- **Un historique `data_history`**, écrit par des **triggers PostgreSQL** dans la même transaction que le changement (comme `sync_outbox`, ADR-012) : aucune écriture ne peut l'oublier. Chaque ligne garde l'auteur (compte, nom, rôle), la donnée en clair (élève, cours, période), les champs modifiés avant et après, et, pour une modification demandée de l'extérieur, la demande et le directeur qui l'a autorisée.
- **Ni modifiable ni effaçable** : un trigger refuse tout `UPDATE` et `DELETE`. Seule la remise à zéro des tests le contourne.
- **L'auteur d'une suppression** est donné par la transaction (`ecolinga.actor`) : une ligne supprimée ne peut pas le dire elle-même.
- **Il est envoyé au cloud** par la file de synchronisation ; le cloud ne fait que l'ajouter (jamais de mise à jour ni de suppression), une fois par entrée.
- **Avertissements** : lorsqu'un directeur modifie ou supprime (pas à la création), il reçoit une notification là où il agit, à l'école comme dans le cloud. Les administrateurs du groupe scolaire et de la plateforme sont informés dans le cloud, à l'arrivée de l'entrée. Une seule notification non lue par personne et par directeur, qui compte les changements, plutôt qu'une par ligne d'un appel.
- **Écran « Historique »** (super-admin, admin, directeur) : lecture seule.

**Raisons** :
- Le directeur comprend les conséquences de ses actes en les voyant, sans mécanisme de sanction à faire respecter.
- Les triggers couvrent tous les chemins d'écriture, y compris futurs.
- Une copie dans le cloud reste la référence si la base de l'école est touchée.

**Conséquences** :
- Les tables ajoutées au suivi doivent recevoir le trigger d'historique et ses champs suivis (`ecolinga_tracked_values`, migration 0030).
- L'historique grossit sans limite : à surveiller sur une vraie école.
- Hors ligne, rien n'arrive au cloud avant le retour de la connexion : l'historique de l'école fait foi dans l'intervalle.
- Un historique ne vaut que ce que vaut l'auteur écrit sur la ligne : les écritures doivent continuer de renseigner `graded_by` et `recorded_by`.


---

## ADR-015 — Installation du serveur d'école sous Windows

**Date** : 2026-11-30  
**Statut** : 🚧 En cours — option retenue le 2026-11-30 (même installateur, services Windows). Étape 1 construite (`packaging/school-server/`), vérifiée sous Linux, à tester sur un PC Windows. Précise ADR-010 D10 pour Windows et l'étape 2 d'ADR-013 D4.

**Contexte** : la synchronisation fonctionne (ADR-012), mais un serveur d'école se met en service avec `pnpm server:activate`, ce qui suppose Node, PostgreSQL et le dépôt sur le PC. Aucune école ne saura le faire. ADR-010 D10 a fixé le cadre (un installateur d'application de bureau, sans Docker, le serveur et la base dans le paquet, les données à part) ; il reste à dire comment, sur des PC d'école sous Windows qui redémarrent, se mettent en veille et ne sont surveillés par personne.

**Options écartées** :
- **Docker Compose** : Docker Desktop exige WSL2, est lourd sur une machine de 4 Go et casse souvent après une mise à jour de Windows ; personne à l'école ne saura le réparer. ADR-010 D10 l'exclut déjà.
- **Le serveur lancé par l'application ouverte** : il s'arrête quand on ferme l'application ou qu'on ferme la session Windows, et les autres postes perdent alors leur serveur.

**Décisions** :

- **D1 — Windows d'abord** (décidé). Windows 10 et 11, 64 bits. Le `.deb` pour Linux prévu par ADR-010 D10 vient plus tard ; macOS n'est pas visé.
- **D2 — Un seul installateur, le choix se fait au premier lancement** (décidé). Tous les postes installent le même `.msi`. Au premier lancement, l'application propose deux chemins :
  - « Ce PC est le serveur de l'école » : saisie du code d'activation (ADR-013 D4), puis mise en place du serveur ;
  - « Se connecter au serveur de l'école » : saisie de l'adresse (ADR-013 D5), comme aujourd'hui.
  - Le choix est fait dans l'application, pas dans l'assistant d'installation : une page sur mesure dans un assistant `.msi` est difficile à construire, alors que l'application sait déjà tester une connexion, afficher une erreur et recommencer. Le choix reste réversible.
  - Mettre en place le serveur demande une seule fois les droits administrateur (invite de Windows), car il installe des services. Cela tranche la question laissée ouverte par ADR-010 D10 pour le PC serveur ; les autres postes n'en ont pas besoin.
- **D3 — Ce que le paquet contient** (décidé).
  - **L'API** : un `node.exe` officiel, de version figée et privé à EcoLinga (ni installé ni ajouté au `PATH` du système), avec le backend compilé, ses migrations et ses polices. Pas d'exécutable unique (Node SEA) pour l'instant : le rendu des PDF et les migrations lisent des fichiers sur le disque, ce qu'un exécutable unique complique. Le backend n'a aucun module natif (`bcryptjs` est en JavaScript), donc rien à compiler pour Windows.
  - **La base** : les binaires PostgreSQL officiels pour Windows, en version 17 (le cloud demande au moins la 15 : ADR-012), sans installateur.
  - Ni Redis ni LiveKit : le serveur d'école s'en passe (ADR-010 D7, ADR-011).
- **D4 — Deux services Windows** (décidé).
  - `EcoLinga Database` : PostgreSQL, enregistré par `pg_ctl register`, à l'écoute de `127.0.0.1` seulement, sur le port 5433 pour ne pas gêner un PostgreSQL déjà présent.
  - `EcoLinga Server` : l'API en `DEPLOYMENT_MODE=school`, enregistrée par un petit gestionnaire de service libre (WinSW, licence MIT), qui dépend du service de la base.
  - Les deux démarrent avec Windows, même sans session ouverte, et redémarrent seuls après un plantage. Ils tournent sous un compte de service sans droits d'administrateur.
  - Un pare-feu ouvre le port de l'API (3000 par défaut) pour le **profil réseau privé seulement** : jamais depuis un réseau public.
  - Le PC ne doit pas se mettre en veille tant qu'il sert l'école : la mise en place règle l'alimentation en conséquence et le dit à l'utilisateur.
- **D5 — Un dossier de données, à part** (décidé). `C:\ProgramData\EcoLinga\`, réservé aux administrateurs et au compte de service, conservé à la désinstallation (ADR-010 D10) :
  - `db\` : la base ;
  - `files\` : les fichiers (`STORAGE_DRIVER=disk`) ;
  - `server-identity.json` : le jeton du serveur (fichier à part, ADR-013) ;
  - `server.env` : la configuration du service ;
  - `backups\` et `logs\`.
- **D6 — Les secrets naissent sur le PC** (décidé). Le mot de passe de la base et les secrets JWT sont tirés au hasard pendant la mise en place et écrits dans `server.env`. Aucun secret n'est dans l'installateur, aucun ne part au cloud, et l'utilisateur n'en voit aucun.
- **D7 — La mise en place, pas à pas** (décidé). Ce que la commande `server:activate` fait aujourd'hui, mené par l'application et repris là où il s'était arrêté en cas d'échec :
  1. vérifier le PC (Windows 64 bits, mémoire, espace disque, port libre) ;
  2. créer le dossier de données, la base et les secrets ;
  3. installer et démarrer le service de la base ;
  4. échanger le code d'activation contre le jeton et charger les données de départ (ADR-013 D4) ;
  5. installer et démarrer le service de l'API, puis vérifier qu'il répond sur `/api/capabilities` ;
  6. afficher l'adresse à donner aux autres postes, avec son QR code (ADR-013 D5).
- **D8 — Les sauvegardes** (décidé). Une sauvegarde de la base (`pg_dump`) et des fichiers chaque nuit et avant chaque mise à jour, dans `backups\` : les 7 derniers jours et les 4 dernières semaines. Un bouton « Sauvegarder sur clé USB » et une restauration guidée depuis une sauvegarde (ADR-010 D10). Une sauvegarde contient des données d'enfants et des empreintes de mots de passe : elle ne quitte le PC que sur une action de l'utilisateur.
- **D9 — Les mises à jour** (décidé). Un nouveau `.msi` remplace l'application, l'API et PostgreSQL de même version majeure, et ne touche jamais au dossier de données. Il marche aussi copié sur une clé USB, sans internet (ADR-010 D10). Au démarrage suivant, l'API fait une sauvegarde puis applique ses migrations, comme elle le fait déjà en production. Le serveur envoie sa version au cloud (ADR-013 D4) ; le cloud peut refuser un serveur trop ancien pour son format de synchronisation, et le bandeau de connexion le dit.
- **D10 — Un écran de contrôle sur le PC serveur** (décidé). Dans l'application de ce PC : l'état des deux services (avec un bouton « Redémarrer »), l'adresse et le QR code, l'état de la synchronisation, la dernière sauvegarde et le bouton de clé USB, l'espace disque restant.

**Configuration minimale à publier** : Windows 10 ou 11 en 64 bits, 4 Go de mémoire, 10 Go d'espace disque libre, relié à la box de l'école (câble conseillé), avec une adresse réservée dans la box (ADR-013 D5).

**Raisons** :
- Des services Windows tiennent sans personne : redémarrage de la machine, session fermée, plantage.
- Un seul installateur : une seule procédure à expliquer aux écoles, et un poste peut devenir le serveur plus tard sans rien réinstaller.
- Un `node.exe` privé et des binaires PostgreSQL sans installateur : rien ne dépend de ce qui est déjà sur le PC, et rien ne le dérange.
- Les secrets tirés sur place : un installateur volé ou partagé n'ouvre aucune école.

**Conséquences** :
- L'installateur grossit pour tous les postes, d'environ 100 Mo pour Node et PostgreSQL. Si c'est trop lourd pour les connexions des écoles, un installateur « poste seul » sans serveur pourra suivre.
- **Signature du code** : sans elle, Windows SmartScreen avertit à l'installation et l'antivirus peut bloquer les services. Ce n'est plus une simple gêne : à décider avant le pilote (ADR-010 D10).
- La version de Node embarquée suit les versions LTS : Node 22 n'est plus maintenu après avril 2027, la mise à jour vers Node 24 est à prévoir.
- `server:activate` reste pour le développement et le dépannage ; la mise en place de D7 réutilise son code.
- **Ordre de construction** :
  1. Construire le paquet du serveur : API compilée, `node.exe`, PostgreSQL et un script de services, testé à la main sur une machine Windows.
     Fait : `bash packaging/school-server/build.sh` produit un zip (104 Mo, 304 Mo installé) avec `install-server.ps1`, `uninstall-server.ps1` et `LISEZMOI.txt`. Un tiers de `app\` est fait des polices des modèles PDF.
  2. Écrire les étapes de mise en place de D7 côté Tauri, avec l'invite administrateur.
  3. L'écran de contrôle de D10.
  4. Les sauvegardes de D8.
     Fait côté serveur : l'API les fait elle-même (`BACKUP_DIR`, `pg_dump` du paquet), chaque nuit à 2 h ou au démarrage si le PC était éteint, et avant les migrations d'une mise à jour, qui ne tournent pas sans elle. Les fichiers inchangés sont des liens vers la sauvegarde précédente. `GET` et `POST /api/backups` pour l'écran de contrôle. Restent la clé USB et la restauration guidée, avec cet écran.
  5. Les mises à jour de D9.
  6. Un test réel avec une personne non technique sur une machine de 4 Go (ADR-010 D10).


---

## ADR-016 — L'année scolaire d'une inscription

**Date** : 2026-12-24  
**Statut** : ✅ Construit. Deux lectures restent à traiter (voir les conséquences).

**Contexte** : une classe dure d'année en année, ses élèves non : l'inscription porte son année (`enrollments.school_year`, `2026-2027`, la rentrée en août). Le passage de fin d'année inscrit les élèves **à l'avance**, pour l'année suivante. Or presque toutes les lectures prenaient chaque inscription active, quelle que soit son année : un élève promu était dans deux classes à la fois et devait les frais des deux (700 au lieu de 200 sur trois classes à 100, 200 et 400), et les années passées s'accumulaient de la même façon.

**Décision** :
- **Trois façons de lire les inscriptions, selon la question** (`backend/src/db/schema/enrollments.ts`) :
  1. *Où est l'élève maintenant ?* `isCurrentEnrollment()` : pour chaque élève, les inscriptions de la dernière année qui ne dépasse pas l'année en cours. Frais, effectifs de classe, classe courante, emplois du temps, cours, examens et programmes des familles, élèves d'un enseignant, groupes de discussion, classe d'un document.
  2. *Qui était dans la classe pour cette période ?* `isEnrollmentOfYear(année)` : la dernière inscription de l'année de la période (ou de la date de l'examen) ou d'avant ; à défaut, la plus ancienne, pour les données saisies après coup. Conseil de classe, feuille et statut d'un examen, vérification pour un bulletin.
  3. *L'historique ou une inscription précise.* `isActiveEnrollment()` seul : le module des inscriptions, une pièce rattachée à une inscription, et ce qui filtre déjà par année (statistiques, passage de fin d'année).
- **Un élève pas encore réinscrit garde sa dernière classe.** Rien ne disparaît tant que la promotion n'est pas faite.
- **Changer la classe d'un élève** (sa fiche) agit sur l'inscription de l'année en cours : les années d'avant et d'après, c'est-à-dire l'historique et la promotion, ne sont pas touchées. Un élève seulement inscrit l'an passé est inscrit dans la nouvelle classe. Les cartes d'élève suivent la classe de leur année.
- **Un élève « revient »** s'il a une inscription active d'une année antérieure. Il n'a pas à fournir de nouveau les pièces de l'inscription, et une ligne de frais a un public (`class_fees.audience` : `ALL`, `NEW` pour l'inscription, `RETURNING` pour la réinscription).
- **Ce qui a été payé suit l'année.** `payments.fee_year` dit pour quelle année est un paiement de l'année entière ; un mois porte déjà la sienne. Le « payé » ne compte que d'août à juillet de l'année en cours et les paiements de cette année. Un paiement sans année est lu par l'année de sa date.
- **La décision de fin d'année est écrite sur l'inscription qui se termine** (`enrollments.outcome` : passé, redoublé, diplômé, parti), et non sur l'élève.
- **La classe suivante est proposée par pays** (`level-ladders.ts` : Congo-Brazzaville, RDC, Guinée) : le champ `gradeLevel` est du texte libre, il n'y a pas d'ordre à déduire sans connaître le système. Une classe qui n'est pas dans l'échelle, un dernier niveau, un pays sans échelle : aucune proposition plutôt qu'une supposition.

**Raisons** :
- Une inscription faite à l'avance ne doit rien changer à l'année en cours, et une année passée doit garder ses élèves.
- Filtrer strictement sur « l'année du jour » aurait fait disparaître d'un coup tous les élèves pas encore promus, et ceux dont les données ont été saisies après coup. La dernière inscription connue, avec un repli sur la plus ancienne, ne cache personne.
- Les trois migrations s'appliquent sans rien demander : 0058 (`outcome`, vide), 0059 (`fee_year`, qui reprend les paiements annuels existants par l'année de leur date) et 0060 (`audience`, `ALL` par défaut).

**Conséquences** :
- Toute nouvelle lecture des inscriptions doit choisir l'une des trois façons ; `isActiveEnrollment` seul n'est plus la réponse à « où est l'élève ».
- Au 2026-12-24, aucune lecture connue ne prend encore toutes les inscriptions actives pour répondre à « où est l'élève » ; celles qui restent sont l'historique, une inscription précise, ou déjà filtrées par année.
- À la rentrée, une classe garde ses anciens élèves tant que la promotion n'est pas faite : les effectifs et les frais ne se vident pas tout seuls.
- **Les échelles de niveaux ont été écrites de mémoire** : à faire relire par quelqu'un qui connaît chaque système, la RDC et la Guinée surtout. Un autre pays demande une liste de plus.
- Un paiement de l'année entière saisi avec une date passée est compté pour l'année du jour quand il passe par les frais ; seuls les paiements génériques sont lus par leur date.
- Les paiements ne sont pas synchronisés (ADR-011) : `fee_year` n'a rien à y changer. `enrollments.outcome` suit la ligne entière, avec les triggers existants.
