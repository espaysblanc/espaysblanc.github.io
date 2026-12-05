# Site de l'ES Pays Blanc

Site public du club, hébergé gratuitement par GitHub Pages.

- **Scores, classements, calendrier** : relus sur le site du District (epreuves.fff.fr) toutes les 10 minutes par le robot `scripts/district.mjs` (GitHub Actions, `.github/workflows/site.yml`). Résultat dans `data/district.json`.
- **Affiches, documents, buteurs** : publiés depuis l'Espace club (`/admin/`) par les personnes autorisées, stockés chez Supabase, visibles tout de suite sur le site.
- **Audience** : GoatCounter, sans cookie.

## Mise en route

1. **Supabase** : créer un projet, ouvrir *SQL Editor*, coller `supabase.sql` (après avoir mis l'adresse e-mail du responsable tout en bas), cliquer *Run*.
   Dans *Authentication > URL Configuration*, mettre l'adresse du site dans *Site URL* et ajouter `https://<compte>.github.io/admin/` dans *Redirect URLs*.
2. **config.js** : renseigner `supabaseUrl` et `supabaseAnonKey` (Supabase > Project Settings > API) et le code GoatCounter.
3. **GitHub** : Settings > Pages > Source : *GitHub Actions*.

## Donner l'accès à un bénévole

Espace club > onglet *Accès* : ajouter son adresse e-mail et cocher Affiches, Documents ou Buteurs. Il se connecte ensuite sur `/admin/` avec un lien reçu par e-mail.
