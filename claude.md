# School Management — Contexte IA

> Lu à chaque prompt. Rester court et précis.

## Projet
Plateforme SaaS de gestion scolaire pour le marché congolais/africain.
Multi-école, offline-first, mobile-first, multi-devises (CDF/USD/XAF).

## Stack
- **Frontend** : React 19 + TypeScript + Vite · TanStack Router + Query · RTK · Tailwind v4 + shadcn/ui
- **Backend** : Node.js + Express + TypeScript · Drizzle ORM · PostgreSQL · Redis · Socket.IO · LiveKit (visio) · SeaweedFS (stockage S3)
- **Infra** : Docker Compose · pnpm · Devcontainer (`.devcontainer/`)

## État réel du projet (au 2026-12-01)
> Se fier à cette section et à `MEMORY.md` avant de redémarrer une feature : beaucoup a été construit depuis septembre.
- ✅ Fait : schéma (70 tables), auth JWT + 8 rôles, 40 modules backend, FSD frontend, moteur de documents (modèles, règles, signature, PDF figés, demandes des familles), notifications dans l'application, chat + visio (cloud uniquement), tests backend (Vitest + Supertest, la CI les exécute).
- ✅ Hors-ligne : **serveur local par école** avec synchronisation dans les deux sens, demandes de modification, historique, bandeau d'état, sauvegardes, paquet Windows (ADR-010 à 015). Le mode « IndexedDB dans le navigateur » d'ADR-003 n'est plus prévu.
- ❌ Pas encore fait : Mobile Money, SMS, i18n swahili, tests du frontend (seule la logique de la page de passage de fin d'année en a), application de bureau qui installe le serveur (et son test sur Windows), clôture des périodes de notes, changement de mot de passe, déploiement du backend (secret Render manquant). Liste complète : `MEMORY.md`.
- Bilan détaillé : @docs/BILAN.md

## Structure
@STRUCTURE.md

## Mémoire & décisions
@MEMORY.md

## Règles de code
@.cursor/rules/code.mdc

## PRD
@docs/PRD.md

## ADR (décisions d'architecture)
@docs/ADR.md

## Vocabulaire du domaine (CONTEXT.md — concept Matt Pocock)
@CONTEXT.md

## Skills Matt Pocock
- Avant chaque feature : @.claude/skills/matt-pocock/grill-with-docs.md
- Pour coder avec tests : @.claude/skills/matt-pocock/tdd.md
- Pour debugger : @.claude/skills/matt-pocock/diagnose.md

## Cowork / Claude
- Plugin activé : **Engineering** (standup, code-review, architecture, incident-response, tech-debt...).
- Avant de proposer une nouvelle feature ou de rouvrir un chantier listé "non fait" ci-dessus, vérifier l'état réel dans `docs/BILAN.md` plutôt que de se fier uniquement à `MEMORY.md`.
