# ModSphere — backend (Google OAuth + favoris)

## 1. Créer les identifiants Google OAuth
1. https://console.cloud.google.com/ → crée un projet (ou utilise un existant)
2. "APIs & Services" → "OAuth consent screen" → configure-le (type "External", ajoute ton email en testeur si l'app n'est pas encore publiée)
3. "APIs & Services" → "Credentials" → "Create Credentials" → "OAuth client ID" → type "Web application"
   - **Authorized redirect URI** : `https://TON-BACKEND.onrender.com/auth/google/callback`
4. Note le **Client ID** et le **Client Secret**

## 2. Créer la base Postgres sur Render
1. Render → "New" → "PostgreSQL" (plan Free)
2. Une fois créée, copie l'**Internal Database URL** (ou External si besoin en local)
3. Connecte-toi à la base (Shell Render, ou `psql "TON_URL"` en local) et exécute `schema.sql`

## 3. Déployer le backend sur Render
1. Push ce dossier (`modsphere-backend/`) sur un repo GitHub
2. Render → "New" → "Web Service" → connecte le repo
3. Build command : `npm install` — Start command : `npm start`
4. Dans "Environment", ajoute les variables (voir `.env.example`) :
   - `DATABASE_URL` → l'URL Postgres de l'étape 2
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` → étape 1
   - `SESSION_SECRET` → une longue chaîne aléatoire (ex: générée avec `openssl rand -hex 32`)
   - `BACKEND_URL` → l'URL Render de ce service une fois déployé
   - `FRONTEND_URL` → l'URL où ton site (index.html) est hébergé

## 4. Configurer le frontend
Dans `ms-auth.js`, mets à jour :
```js
window.MS_API_BASE = "https://TON-BACKEND.onrender.com";
```
Héberge `index.html` + `ms-auth.js` où tu veux (Render Static Site, Netlify, Vercel, etc.) — l'important est que `FRONTEND_URL` côté backend corresponde exactement à cette URL (schéma + domaine, sans slash final).

## Notes
- Aucun mot de passe n'est jamais stocké : Google gère l'authentification, ton backend ne reçoit qu'un identifiant Google + email + nom + avatar.
- Le plan gratuit Render Postgres expire après 90 jours d'inactivité de compte — pense à vérifier ce point si le projet doit durer.
- Le plan gratuit Render "Web Service" se met en veille après un peu d'inactivité (le premier appel après veille peut prendre ~30s).
