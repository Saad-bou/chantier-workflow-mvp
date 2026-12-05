# Chantier Workflow MVP — LPS Grupo

Prototype de démonstration opérationnelle pour le suivi des tâches de chantier, le chronométrage (`WORK` / `PAUSE`) et le workflow de validation à deux niveaux (**Responsable 1** & **Responsable 2**).

## Stack Technique

- **Frontend / API** : Next.js 16.5 (App Router, TypeScript, Tailwind CSS)
- **Base de données** : Supabase PostgreSQL (Server-side Admin client + RPC)

## Rôles de Démonstration (One-Click Switcher)

1. **Technicien Standard (`TECH_STANDARD`)** : Création de tâches (`Avant pause` / `Après pause`), exécution (`START` → `PAUSE` → `RESUME` → `FINISH`), modification/suppression avant démarrage.
2. **Technicien Génie Civil (`TECH_GENIE_CIVIL`)** : Même workflow dédié au périmètre Génie Civil.
3. **Responsable 1 (`RESP_1`)** : Revue tâche par tâche (`Valider`, `Demander correction`, `Rejeter` avec commentaire obligatoire).
4. **Responsable 2 (`RESP_2`)** : Validation finale de la journée (`Approuver` uniquement après revue R1 complète, ou `Demander correction`).
5. **Admin (`ADMIN`)** : Centre de contrôle global (KPIs, répartition des tâches, rapports, journaux système `system_logs`, et `Reset Demo`).

## Variables d'Environnement

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
DEMO_MODE=true
```

## Démarrage Local

```bash
npm install
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000).
La base de données s'initialise automatiquement avec les données de démonstration si elle est vide.
