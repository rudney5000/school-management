# MEMORY — Décisions & contexte persistant

> Mettre à jour après chaque session de travail significative.
> Format : date · décision · raison.

---

## Architecture

| Date | Décision | Raison |
|------|----------|--------|
| 2025-01 | Drizzle ORM choisi sur Prisma | Perf, type-safety native SQL, meilleur pour connexions lentes |
| 2025-01 | ~~TanStack Query + IndexedDB pour offline~~ | **Remplacé** par un serveur local par école (2026-11, ADR-010) : le hors-ligne passe par le PC de l'école, pas par le navigateur |
| 2025-01 | Hébergement Hetzner (ZA) ou VPS local | Latence réduite vs Europe |
| 2025-01 | Mobile Money (Airtel, M-Pesa, Orange) prioritaire | Pas de carte bancaire dans le marché cible (pas encore construit) |
| 2026-11 | Un serveur local par école, qui fait autorité pour son campus ; le cloud reçoit (ADR-010, 011, 012, 013) | Coupures de connexion ; l'école continue de saisir et d'imprimer |
| 2026-11 | Synchronisation par triggers PostgreSQL (file d'envoi dans la même transaction), toujours à l'initiative de l'école (ADR-012) | Aucun changement perdu, aucun port à ouvrir |
| 2026-11 | Modifier une école depuis l'extérieur passe par une demande ; seul le directeur s'applique sans permission, et il en répond (ADR-010 D3, ADR-014) | Personne ne modifie une école sans sa permission |
| 2026-11 | Pas de sanction : historique non modifiable et avertissements (ADR-014) | Le directeur voit les conséquences de ses actes |
| 2026-11 | Installation Windows : un installateur, l'API et PostgreSQL en services (ADR-015) | Des PC d'école que personne ne surveille |

## Conventions établies

- Langue du code : **anglais** (variables, fonctions, commentaires)
- Langue UI : **français** (par défaut) ; fr, en, ru, ln présents, le swahili n'est pas fait
- Nommage DB : `snake_case`
- Nommage TS : `camelCase` variables, `PascalCase` types/classes
- Branches git : `feat/`, `fix/`, `chore/`, `refactor/`

## Rôles utilisateurs (RBAC)

Huit rôles (`roleEnum`) : `super_admin`, `admin`, `director`, `secretary`, `teacher`, `worker`, `parent`, `student`. Le directeur fait autorité dans son école ; `super_admin` et `admin` agissent sur le cloud et par demande (ADR-010 D3).

## Ce qui est fait (mis à jour 2026-12-24)

- [x] Base de données : 79 tables (dont 70 déclarées dans le schéma Drizzle, les autres créées par des migrations en SQL, comme la file de synchronisation), 61 migrations
- [x] Monorepo pnpm (frontend, backend, `packages/documents`)
- [x] Auth JWT multi-rôle (8 rôles), identifiants e-mail / téléphone / nom d'utilisateur
- [x] 45 modules backend ; 41 entités, 38 features, 34 pages côté frontend (FSD)
- [x] Moteur de documents : modèles versionnés, règles, émission avec PDF figé, signature, vérification publique, délégation de signature, demandes des familles
- [x] Fiche d'inscription : type de modèle dédié, émise par le moteur de documents (numérotée, QR de vérification, PDF figé) et visible par la famille
- [x] Contrat d'enseignant : type de modèle dédié `teacher_contract`, rempli depuis la fiche et l'affectation de l'enseignant, émis par le moteur (numéro CTR, QR, PDF figé), réservé à la direction
- [x] Périodes de notes : clôture et réouverture par le directeur ou l'admin, corrections avec motif dans l'historique (ADR-010 D5)
- [x] Notes : barème par école, saisie déléguée par le directeur, une note ressaisie est corrigée et non ajoutée
- [x] Programmes, pièces jointes (avec leurs fichiers) et signalements synchronisés dans les deux sens où il le faut (ADR-012)
- [x] Mots de passe : code à usage unique donné par le directeur, changement du sien, sessions fermées (ADR-010 D4)
- [x] Notifications dans l'application (pas de SMS) : demandes de documents, avertissements du directeur, demandes de modification en attente et leur réponse, signalements reçus
- [x] Le cloud n'écrit plus les données d'un campus qui a son serveur (garde dans la base, migration 0037) ; seule exception : la date de dernière connexion
- [x] Chat temps réel (Socket.IO) et visio (LiveKit), dans le cloud uniquement
- [x] **Serveur d'école** (ADR-010 à 015) : activation par code, premier chargement, synchronisation dans les deux sens (notes, présences, élèves, documents et PDF, demandes), demandes de modification, historique et avertissements, bandeau d'état, sauvegardes, paquet Windows (non testé sur Windows)
- [x] **Passage de fin d'année** (page `/promotions`, admin et directeur) : choisir pour chaque élève la classe de l'an prochain, redoublement, diplômé ou parti ; la décision est notée sur l'inscription qui se termine ; la classe suivante est proposée par pays (Congo-Brazzaville, RDC, Guinée) ; la liste montre le résultat de l'année et la décision du conseil (ADR-016)
- [x] **L'année d'une inscription** : trois façons de lire les inscriptions selon la question (maintenant, pour une période, historique) ; frais et paiements suivent l'année ; un élève réinscrit ne redonne pas ses pièces et se voit demander les frais de réinscription, pas ceux d'inscription (ADR-016)
- [x] **Tests automatisés** : Vitest + Supertest côté backend (90 fichiers, environ 1 000 tests), dans `packages/documents` (12 fichiers, 113 tests) et un premier test côté frontend (la logique de la page de passage de fin d'année, 16 tests) ; la CI les exécute

## Ce qui N'est PAS encore fait

- [ ] Intégration Mobile Money (Airtel/M-Pesa/Orange) — le module `payments` reste un CRUD simple
- [ ] SMS (ADR-005, ADR-007) — seules les notifications dans l'application existent
- [ ] i18n swahili (fr/en/ru/ln présents)
- [ ] Tests du frontend : un premier outil (Vitest) ne couvre que la logique de la page de passage de fin d'année ; aucun test de rendu automatisé
- [ ] Application de bureau qui met en place le serveur d'école, écran de contrôle, mises à jour, signature du code, test sur un vrai PC Windows (ADR-015)
- [ ] Feuille de notes imprimable remplie à la main puis importée (ADR-010 D5)
- [ ] Réserver le bulletin officiel aux périodes clôturées (non décidé)
- [ ] Fichiers des images de modèle (aucun code de l'application n'en crée)
- [ ] **Déploiement du backend** : le workflow `Deploy Backend` échoue (`RENDER_DEPLOY_HOOK_URL` non défini) ; à régler côté Render et GitHub, avec une sauvegarde de la base avant (les migrations s'appliquent au démarrage)
- [ ] React 19 stable (le frontend est en 19.0.0-rc.1, `@types/react` en 18) ; fichier `pnpm-lock.yaml.4281548114` résiduel dans le dépôt

## Sessions récentes

<!-- Ajouter ici après chaque session -->
<!-- Format : ### [DATE] — Ce qui a été fait / décidé -->

### 2026-12-24 — Passage de fin d'année et année des inscriptions

- Le passage de fin d'année (PR #159 à #185) : décisions, classe suivante par pays, résultats, et surtout **l'année d'une inscription** (ADR-016). Une inscription faite à l'avance comptait partout comme présente : frais doublés, élève dans deux classes.
- Décidé avec le propriétaire du projet : à la réinscription on ne redemande **que les frais de réinscription**, pas les pièces (déjà connues).
- À faire relire : les échelles de niveaux de `level-ladders.ts`. À vérifier sur de vraies données : la migration 0059 (paiements annuels). La page de promotion a été vérifiée à la main dans un navigateur le 2026-12-24 (ordinateur et téléphone, sur les données de démo), ce qui a fait corriger son affichage sur téléphone ; la colonne de résultat n'y a montré aucun pourcentage, aucune période de démo n'étant clôturée.

### 2026-09-12 — Audit complet du projet (via Claude/Cowork)
Constat : le projet était bien plus avancé que ce fichier ne le laissait penser (schéma, auth, 27 modules déjà faits) — ce fichier n'avait pas été mis à jour depuis le démarrage. Correction de ce fichier + `claude.md` + `STRUCTURE.md` + `.claude/handoff/README.md` + `.claude/commands/new-endpoint.md` pour refléter l'état réel. Bilan détaillé : `docs/BILAN.md`. Gaps confirmés à trancher : offline-first, Mobile Money, notifications SMS, tests automatisés.

### 2026-12-14 — Fiche d'inscription générée depuis un modèle
La fiche d'inscription n'est plus un PDF codé en dur : elle devient le type de document `enrollment` du moteur, avec un modèle de base « Fiche d'inscription » installé par école et modifiable dans « Modèles de documents ». « Signer l'inscription » émet le document (numéro INS, QR, PDF figé), l'aperçu utilise les données réelles, et la famille le retrouve dans ses documents. Les anciens endpoints de signature et de PDF d'inscription ont été retirés (2026-12-14).

### 2026-12-14 — Contrat d'enseignant généré depuis un modèle
Même système que la fiche d'inscription : le contrat devient le type `teacher_contract` du moteur, avec un modèle de base « Contrat d'enseignant (fiche de l'enseignant) » installé par école (migration 0047 pour la valeur d'enum). « Signer le contrat » émet le document (numéro CTR, QR, PDF figé), à partir du dossier complet de l'enseignant (six pièces validées) et de son affectation au campus. Le salaire est imprimé en « FC » dans le modèle : l'école le modifie. L'ancien modèle libre « Contrat d'enseignant » reste installé ; les anciens endpoints de signature et de PDF du contrat ont été retirés.

### 2026-12-14 — Fin de l'ancien système de PDF (étapes 1, 2 et 3)
Étape 1 : retrait du code mort (endpoints, stratégies de signature et de PDF, hooks et composants de la fiche d'inscription, du contrat, de l'attestation et du reçu de paiement ; aucun écran ne les appelait). Étape 2 : le bulletin de la page des résultats d'examens passe au moteur. « Signer » émet le bulletin (période close), « Signer les bulletins de la classe » les émet un par un, « Ouvrir » montre un aperçu provisoire (brouillon, rien n'est gardé, même période ouverte) ou le PDF émis. Le modèle de bulletin est délégable : direction, admin et secrétaire peuvent l'émettre (l'enseignant ne signe plus) ; la direction peut le retirer par école dans « Modèles de documents ». Pour une école déjà installée, le modèle existant garde son réglage. Les modules `document-signature` et `document-pdf` et l'entité frontend du même nom sont supprimés (la table `document_signatures` reste, pour l'historique). Étape 3 : la feuille de notes d'examen (`renderGradeSheet`) est dans `packages/documents/src/sheets`, et le paquet `pdf-templates` est supprimé, ainsi que ses étapes de build (CI, Dockerfile, scripts). Il n'y a plus qu'un système de PDF. La seed ne signe plus l'inscription de Marie Kabila ni son bulletin.

### 2026-12-01 — Mise à jour de la documentation
Ce fichier, `claude.md`, `docs/BILAN.md`, `STRUCTURE.md` et les statuts des ADR 003, 010, 011, 012, 013 remis à l'état réel du code (le hors-ligne par serveur d'école est largement construit ; les tests existent ; le module de notifications existe). Les chiffres viennent du dépôt au 2026-12-01 ; à recompter si un document les cite. Restent des écarts hors documentation : voir « Ce qui N'est PAS encore fait ».

