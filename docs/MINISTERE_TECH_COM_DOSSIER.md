# DOSSIER TECHNIQUE ET OPÉRATIONNEL MINISTÉRIEL
**À l'attention de :** Ministère des Technologies de la Communication — République Tunisienne  
**Projet :** Plateforme Souveraine de Mobilité, Commerce et Livraison Eagle TN (`The-Eagletn`)  
**Date :** 15 décembre 2026  

---

## 1. Vision Souveraine & Architecture Monorepo (`@eagle/client`, `@eagle/livreur`, `@eagle/partner`, `@eagle/admin`)
La plateforme **Eagle TN** est conçue comme une infrastructure numérique unifiée de mobilité, de commerce local et de logistique du dernier kilomètre adaptée aux réalités opérationnelles et réglementaires de la Tunisie. Structurée en monorepo (**Turborepo** et **pnpm workspaces**) avec **React 19**, **TypeScript**, **Vite**, **Tailwind CSS v4**, **Capacitor 8**, **Framer Motion**, **Zustand** et **TanStack React Query**, l'architecture mutualise les règles métier et le typage tout en isolant strictement les surfaces applicatives :
* **`@eagle/client` :** Application destinée aux usagers et consommateurs pour la passation de commandes, le suivi d'exécution et la validation sécurisée de la réception par code PIN à 4 chiffres.
* **`@eagle/livreur` :** Application opérationnelle dédiée aux livreurs terrain, intégrant la gestion des courses en temps réel, le contrôle des plafonds de caisse, la validation du PIN client et la synchronisation instantanée.
* **`@eagle/partner` :** Interface dédiée aux commerçants, restaurants et partenaires locaux pour la gestion des catalogues, la préparation des commandes (KDS) et le suivi des règlements.
* **`@eagle/admin` :** Console d'administration et de supervision centrale pour le pilotage opérationnel, la régulation des plafonds de caisse et l'audit des transactions.

## 2. Ingénierie Financière & Conformité Fiscale Tunisienne
Dans l'écosystème numérique tunisien, où le paiement à la livraison (**Cash-on-Delivery — COD**) demeure central, la fiabilité comptable constitue un impératif économique et fiscal :
* **Grand livre comptable en partie double :** Chaque opération financière (encaissement COD, commissions, reversements partenaires, régularisations de caisse) s'inscrit dans une comptabilité en partie double (débit/crédit) garantissant l'équilibre des écritures et l'auditabilité complète des soldes.
* **Précision au millime (TND) :** Tous les montants monétaires et seuils de risque sont manipulés et affichés en Dinars Tunisiens (**TND**) avec une précision de trois décimales (`0.000 DT`), éliminant toute approximation d'arrondi.
* **Intégration de la TVA à 19 % et du Timbre Fiscal :** Le moteur financier intègre nativement le calcul de la TVA au taux de **19 %** sur les prestations de service ainsi que la prise en compte du **Timbre Fiscal** selon les règles fiscales applicables en Tunisie.
* **Gestion du COD et plafonds de risque :** Le système contrôle en temps réel l'encours espèces du livreur (`max_cash_threshold`), bloquant automatiquement toute nouvelle prise en charge au-delà du plafond autorisé jusqu'à régularisation auprès de l'administration.

## 3. Sécurité Transactionnelle & Protection des Données
* **Fonctions PostgreSQL `SECURITY DEFINER` RPC :** Les transitions sensibles d'état des commandes sont orchestrées via des procédures stockées atomiques (`update_order_status_safe`) sur Supabase PostgreSQL, interdisant toute manipulation directe depuis le client.
* **Contrôle d'accès strict par rôle (RLS) :** L'accès aux données est cloisonné selon les rôles (`client`, `livreur`, `partner`, `admin`).
* **Validation obligatoire par code PIN à 4 chiffres :** Le passage au statut `delivered` exige un code PIN client à 4 chiffres vérifié côté serveur avant clôture de la course et écriture comptable.
* **Conformité Loi Organique n° 2004-63 (INPDP) :** Minimisation des données collectées, géolocalisation strictement encadrée au périmètre de la course et isolement des clés cryptographiques hors des dépôts de code source.

## 4. Validation Terrain & Résilience Mobile
* **Déploiement mobile natif (Capacitor 8 Android) :** Applications encapsulées pour Android avec gestion fine des permissions réseau, GPS et retours haptiques.
* **Validation pilote (El Omrane Supérieur / Cité Ibn Khaldoun & Grand Tunis) :** Tests de proximité en conditions réelles validant la résilience sur réseaux 3G/4G, la sécurité des remises COD par PIN et la réactivité opérationnelle.

## 5. Feuille de Route de Déploiement National (Q1–Q4 2027)

| Horizon | Axes techniques & opérationnels | Création de valeur nationale |
| :--- | :--- | :--- |
| **Q1 2027** | Consolidation des migrations Supabase, pipelines de signature Android et tests d'intégration sur les flux COD. | Socle technique auditable, sécurisé et reproductible. |
| **Q2 2027** | Extension au-delà du Grand Tunis vers les principaux pôles urbains et onboarding structuré des commerçants et livreurs. | Opportunités d'activité et digitalisation du commerce local. |
| **Q3 2027** | Automatisation des rapprochements comptables en partie double (TVA 19 %, Timbre Fiscal) et pistes d'audit exportables. | Transparence financière et conformité fiscale renforcée. |
| **Q4 2027** | Évaluation d'impact national, conformité continue INPDP et interconnexion avec l'écosystème de paiement numérique tunisien. | Contribution durable à l'économie numérique souveraine. |
