# Running Planner

Plateforme Next.js de génération de plans d'entraînement course à pied
(10 km, semi, marathon, distance custom), avec séances adaptées au nombre de
séances/semaine disponibles, export des séances en fichiers **.FIT** (Garmin)
et suivi de la progression.

## Décision stratégique — V1 sans API Garmin officielle

L'accès à l'API Garmin (Training API, Activity API, Health API) nécessite une
validation du Garmin Connect Developer Program. La V1 contourne ça :

- Les séances sont générées et exportées en fichiers **.FIT**, que
  l'utilisateur importe manuellement dans Garmin Connect (web/mobile) —
  Garmin Connect accepte l'import manuel de fichiers .FIT sans passer par
  l'API.
- Le modèle de données prévoit déjà l'import de résultats (`SessionResult`,
  champ `source`: `GPX_IMPORT` / `TCX_IMPORT` / `MANUAL` / `GARMIN_API`),
  mais l'import GPX/TCX n'est pas encore implémenté (voir Prochaines étapes).
- Bascule vers l'API officielle prévue en V2 (OAuth PKCE, push/pull
  automatique) — le modèle `GarminConnection` est déjà prêt pour ça.

## Stack technique

- **Framework** : Next.js 16 (App Router), Server Actions + Route Handlers
- **Base de données** : PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`)
- **Style** : Tailwind CSS
- **Génération de fichiers Garmin** : encodeur .FIT maison (`lib/fit-encoder.ts`), sans dépendance externe
- **Auth** : pas encore implémentée (V1 identifie l'utilisateur par email uniquement)

## Structure du projet

```
prisma/schema.prisma      Modèle de données (User, TrainingPlan, TrainingWeek, Session, SessionResult, GarminConnection)
lib/plan-generator.mjs    Algorithme de génération de plan (pur JS, sans dépendance, testable seul)
lib/fit-encoder.ts        Encodeur .FIT (workout Garmin) : header, définitions/données, CRC-16
lib/actions.ts            Server Action de création de plan (validation + persistance Prisma)
lib/prisma.ts             Client Prisma singleton (driver adapter pg)
app/page.tsx               Formulaire de création de plan
app/plans/[id]/page.tsx    Affichage du plan généré (semaines, séances, export .FIT)
app/api/sessions/[id]/fit  Route Handler de téléchargement du fichier .FIT d'une séance
scripts/test-plan-generator.mjs   Tests du générateur de plan (node scripts/test-plan-generator.mjs)
```

## Générateur de plan

`lib/plan-generator.mjs` découpe la durée totale du plan en 3 phases :
**base** (~55%), **build** (le reste), **taper** (2-3 semaines, ~15% du
total), avec progressivité du volume hebdomadaire et une semaine de décharge
tous les 4 blocs. La répartition des types de séance dépend du nombre de
séances/semaine (2 à 6), via `sessionTemplate()`.

Tester le générateur indépendamment de Next.js :

```bash
npm run test:plan-generator
```

## Limitation connue — encodeur .FIT

`lib/fit-encoder.ts` a été écrit à partir de la mémoire du protocole FIT
(SDK Garmin non disponible en direct dans cet environnement de dev). La
structure du conteneur (en-tête, messages de définition/données, CRC-16) a
été vérifiée manuellement (taille des données cohérente, CRC valide). Les
champs les plus exposés au risque d'erreur si Garmin Connect refuse un
import sont les enums `duration_type` / `target_type` / `intensity` et
l'encodage des allures cibles (`custom_target_value_low/high`). À tester
avec un import réel dans Garmin Connect avant un usage en production.

## Développement local

Prérequis : une base PostgreSQL (locale ou hébergée).

```bash
cp .env.example .env
# éditer .env avec votre DATABASE_URL

npm install
npx prisma migrate dev --name init
npm run dev
```

## Déploiement sur Vercel

Le projet est déployable tel quel (zéro config) :

1. Provisionner une base PostgreSQL (Vercel Postgres, Neon, Supabase, etc.)
2. Dans les paramètres du projet Vercel, définir la variable d'environnement
   `DATABASE_URL`
3. Le script `build` (`prisma generate && next build`) régénère le client
   Prisma à chaque build — pas d'étape manuelle nécessaire
4. Avant le premier déploiement (ou après une modification du schéma),
   appliquer les migrations sur la base de production :
   ```bash
   DATABASE_URL="<url de prod>" npx prisma migrate deploy
   ```

## Prochaines étapes

- Authentification (NextAuth)
- Import de séances réalisées via fichiers GPX/TCX exportés depuis Garmin Connect
- Suivi de la progression (comparaison plan vs réalisé, graphiques Recharts)
- V2 : intégration API Garmin officielle (OAuth PKCE, push/pull automatique)
