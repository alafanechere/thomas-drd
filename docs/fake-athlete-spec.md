# Spec — Fake Athlete (MVP)

Source de vérité produit : `GLOSSARY.md` + ADRs `docs/adr/0001`–`0004`. Les termes du glossaire restent en anglais.

---

## 1. Overview

Fake Athlete génère la vie d’entraînement d’un athlète synthétique (identité utilisateur, pas un compte Strava). Un **Reference Profile** Strava public est scrapé pour produire un **Activity Archive** (physiologie/style, zones géo, routes). Un **Coach Agent** externe lit cet historique, interprète un **Goal** en texte libre, et écrit un plan + une **Synthetic Timeline** (avec **Life Events** automatiques) dans le **Shared State Repo**. Le **Local Viewer** (app web locale) consomme ce dépôt : chaque activité a un **FIT Artifact** comme source de vérité (carte, courbes) et des **Activity Photos** issues d’une banque locale. Pas d’upload Strava/Garmin ; pas de génération d’images IA en v1.

**Sports MVP** : trail, running, hiking, cycling.

**i18n** : FR + EN (UI Local Viewer).

**Repos séparés** (ADR 0001) : code de l’app ≠ Shared State Repo (données athlète).

---

## 2. Actors

| Acteur | Rôle |
|--------|------|
| Utilisateur | Crée l’**Athlete Identity**, fournit l’URL du Reference Profile, définit/modifie le Goal et le Present Cursor, consulte le Local Viewer, sync git du Shared State Repo. |
| App locale (scrape + viewer) | Scrape Playwright → Activity Archive ; génère/consomme FIT + photos ; affiche Local Viewer. Ne contient pas le LLM Coach. |
| Coach Agent (externe, ex. Cursor) | Lit/écrit le Shared State Repo : plan d’entraînement, Synthetic Timeline, Life Events. Pas d’API LLM in-app (v1). |
| Collaborateur | Clone/pull le même Shared State Repo (workflow à 2 personnes, pas de comptes multi-user). |

---

## 3. Happy path

1. Init d’un **Athlete Workspace** (Shared State Repo git) ; créer un dossier Fake Athlete.
2. Saisir **Athlete Identity** (name, photo, bio, …) — rédigée par l’utilisateur, indépendante du Reference Profile.
3. Fournir l’URL publique du **Reference Profile** → scrape Playwright → écrire **Activity Archive** dans le repo.
4. **Local Viewer** déverrouillé dès que l’Activity Archive est présent (ADR 0004) : browse archive / identité même avant génération complète.
5. Saisir un **Goal** (texte libre) + éventuellement un **Present Cursor** (date « aujourd’hui » éditable).
6. Lancer le **Coach Agent** (hors app) : lit archive + Goal + Present Cursor → écrit plan + Synthetic Timeline (activités + Life Events) dans le repo.
7. Pour chaque activité synthétique : produire un **FIT Artifact** (+ métadonnées dérivées) et attacher des **Activity Photos** (banque locale).
8. Local Viewer : feed, détail activité (carte/courbes depuis FIT), profil, goals/plan.
9. Sync git (LFS / convention binaires) pour partager avec un collaborateur.

---

## 4. Shared State Repo — layout

Repo dédié aux données (ADR 0001). Code app dans un autre repo. Binaires (FIT, photos) via **Git LFS** ou dossier sibling hors git léger — même convention documentée dans le repo.

```
athletes/
  <athlete-id>/
    identity.json          # Athlete Identity (name, photo ref, bio, …)
    present-cursor.json    # { "date": "YYYY-MM-DD" }
    goals/
      current.md           # Goal courant (texte libre)
      history/             # versions antérieures (optionnel MVP)
    reference/
      profile-meta.json    # URL, date scrape, sports détectés, zones
      activity-archive/    # Activity Archive structuré (JSON/Parquet/…)
        activities.json
        summary.json       # volumes, fréquences, paces agrégés
    coach/
      plan.md              # plan écrit par Coach Agent
      notes.md             # rationale / Life Events choisis
    timeline/
      activities/
        <activity-id>/
          meta.json        # sport, start, title, life-event?, photo refs
          activity.fit     # FIT Artifact (source de vérité)
          photos/          # copies ou refs vers banque locale
      life-events.json     # interruptions auto (injury, vacation, illness)
    assets/
      identity-photo.*
README.md                  # convention LFS / sibling binaries
```

- Un repo = **Athlete Workspace** : plusieurs Fake Athletes sous `athletes/` (multi-athlete accepté).
- Le Local Viewer et le Coach Agent ne communiquent que via ce filesystem/git.

---

## 5. Scrape (Playwright)

**Entrée** : URL publique Strava du Reference Profile.

**Sortie** : `reference/` (Activity Archive + meta). Ne copie pas l’identité scrapée dans Athlete Identity.

**Contenu attendu de l’archive** (au minimum) :
- Liste d’activités passées : sport, date, distance, durée, dénivelé, pace/speed, géo approximative / zones, indices de routes.
- Agrégats : volumes, fréquence, répartition sports — seed statistique et géographique pour la synthèse.

**Contraintes** :
- Playwright uniquement pour l’extraction publique nécessaire au template.
- Pas de credentials Strava utilisateur pour poster ; scrape = template, pas usurpation d’identité.
- Idempotence : re-scrape met à jour `reference/` sans écraser identity / timeline déjà validées (sauf action explicite).

---

## 6. Coach Agent (externe via repo)

Conformément à ADR 0003 : processus externe (ex. Cursor). Pas d’appel LLM embarqué dans le Local Viewer en v1.

**Lit** : Activity Archive, Goal, Present Cursor, identity (contexte), timeline existante avant Present Cursor.

**Écrit** : `coach/plan.md`, Synthetic Timeline (activités futures / à partir du Present Cursor), `life-events.json`, notes.

**Contrat** :
- Traite l’Activity Archive comme l’historique du Fake Athlete.
- Produit un plan réaliste aligné MVP Sports.
- Insère des **Life Events** automatiquement (pas de pause manuelle v1).
- Le Local Viewer ne fait que consommer plan + timeline.

---

## 7. Goal change + Present Cursor regen

- **Goal** : texte libre (course, KOM, temps cible, …). Modifiable après coup.
- **Present Cursor** : date « aujourd’hui » éditable par Fake Athlete.

**Règle de régénération** (glossaire + ADR 0004) :
1. Activités / segments de timeline **strictement avant** Present Cursor : **conservés**.
2. Plan + Synthetic Timeline **à partir de** Present Cursor : **régénérés** par re-run Coach Agent.
3. L’Activity Archive (seed) n’est pas réécrit opaque ; il reste la base statistique.
4. Après changement de Goal : déclencher Coach Agent ; divergence = Present Cursor (pas rewrite total sans rétention).

Mode v1 : **batch + regenerate**, pas de simulation live jour-par-jour.

---

## 8. Synthetic Timeline + Life Events

- Historique généré d’activités training/race jusqu’à complétion du Goal (ou horizon planifié).
- Coach Agent choisit et place les **Life Events** (injury, vacation, illness, …) → trous / adaptations dans le plan.
- Spans régénérés après Goal change ou update coaching (voir §7).
- Local Viewer ouvrable dès Activity Archive présent, avant génération complète.

Chaque entrée timeline pointe vers un dossier `timeline/activities/<id>/` avec FIT + meta.

---

## 9. FIT comme source de vérité

ADR 0002 : chaque activité synthétique **produit un FIT Artifact**. Le Local Viewer lit le FIT pour carte et courbes. Pas de stub JSON parallèle comme store primaire.

- `meta.json` : index léger (sport, timestamps, liens photos, life-event) — dérivé / companion, pas substitut du FIT.
- FIT téléchargeable pour usage ultérieur (hors scope upload Strava v1).

---

## 10. Activity Photos (banque locale)

- Images stock / placeholder locales attachées aux activités dans le Local Viewer.
- **Pas de génération IA** en v1.
- Banque locale versionnée ou sibling ; refs dans `meta.json` / `photos/`.
- Pas de médias Strava scrapés comme obligation v1 (photos = banque outil).

---

## 11. Local Viewer — écrans

App web locale privée. Données jamais uploadées vers Strava/Garmin/etc.

| Écran | Contenu |
|-------|---------|
| **Feed** | Liste chronologique des activités (archive et/ou timeline selon dispo), filtres sport MVP. |
| **Detail** | Une activité : carte + courbes depuis FIT ; photos ; métadonnées ; download FIT. |
| **Profile** | Athlete Identity (name, photo, bio) + stats dérivées archive/timeline. |
| **Goals / Plan** | Goal courant, Present Cursor éditable, plan Coach (`coach/plan.md`), Life Events visibles. |

Déverrouillage : dès `reference/activity-archive/` présent. États vides/partiels OK (timeline absente → message « en attente Coach »).

---

## 12. i18n

- Local Viewer : **FR** et **EN** (sélecteur ou locale système).
- Contenu généré (titres d’activités, plan.md) : langue pilotée par config workspace / Goal (défaut FR si utilisateur FR) — pas bloquant pour MVP UI bilingue.
- Termes glossaire affichés tels quels en anglais dans la doc ; UI peut les traduire en labels UX sans renommer les concepts fichiers.

---

## 13. MVP Sports

Génération et affichage limités à :
- trail
- running
- hiking
- cycling

Autres sports du Reference Profile : ignorés ou stockés en archive sans synthèse v1.

---

## 14. Out of scope (v1)

- Upload / posting vers Strava, Garmin, ou tout réseau sportif.
- Compte « bot » ou faux profil Strava en ligne.
- Génération d’**Activity Photos** par IA.
- LLM / Coach Agent embarqué dans l’app (API in-app).
- Simulation live day-by-day ; multi-tenant cloud ; DB obligatoire.
- Pause / Life Event manuelle (v1 = automatique via Coach).
- Sports hors MVP.
- GPX-only ou stub JSON comme source primaire Viewer (FIT requis).

---

## 15. Références ADR

| ADR | Décision retenue |
|-----|------------------|
| 0001 | Shared State Repo git séparé du code ; LFS ou sibling pour FIT/photos. |
| 0002 | FIT Artifact = source de vérité Viewer. |
| 0003 | Coach Agent externe ; I/O uniquement via Shared State Repo. |
| 0004 | Viewer dès Activity Archive ; regen Goal depuis point de divergence / Present Cursor. |
