require("dotenv").config();
const express = require("express");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const cors = require("cors");
const { Pool } = require("pg");

const {
  DATABASE_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  SESSION_SECRET,
  BACKEND_URL,   // ex: https://modsphere-api.onrender.com
  FRONTEND_URL,  // ex: https://tonsite.com
  PORT = 3000,
} = process.env;

if (!DATABASE_URL || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !SESSION_SECRET || !BACKEND_URL || !FRONTEND_URL) {
  console.error("Variables d'environnement manquantes. Vérifie .env / les Environment Variables sur Render.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // requis par Render Postgres
});

const app = express();
app.set("trust proxy", 1); // nécessaire derrière le proxy Render pour que les cookies "secure" fonctionnent

app.use(
  cors({
    origin: FRONTEND_URL,
    credentials: true,
  })
);
app.use(express.json());

app.use(
  session({
    store: new pgSession({ pool, tableName: "session" }),
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: true,       // le site tourne en HTTPS sur Render
      sameSite: "none",   // frontend et backend sont sur des domaines différents
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 jours
    },
  })
);

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const { rows } = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
    done(null, rows[0] || null);
  } catch (err) {
    done(err);
  }
});

passport.use(
  new GoogleStrategy(
    {
      clientID: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      callbackURL: `${BACKEND_URL}/auth/google/callback`,
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const googleId = profile.id;
        const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
        const name = profile.displayName || null;
        const avatarUrl = profile.photos && profile.photos[0] ? profile.photos[0].value : null;

        const existing = await pool.query("SELECT * FROM users WHERE google_id = $1", [googleId]);
        if (existing.rows[0]) {
          const updated = await pool.query(
            "UPDATE users SET email=$1, name=$2, avatar_url=$3 WHERE google_id=$4 RETURNING *",
            [email, name, avatarUrl, googleId]
          );
          return done(null, updated.rows[0]);
        }

        const inserted = await pool.query(
          "INSERT INTO users (google_id, email, name, avatar_url) VALUES ($1,$2,$3,$4) RETURNING *",
          [googleId, email, name, avatarUrl]
        );
        return done(null, inserted.rows[0]);
      } catch (err) {
        return done(err);
      }
    }
  )
);

function ensureAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  return res.status(401).json({ error: "Non connecté" });
}

// --- Auth routes ---
app.get("/auth/google", passport.authenticate("google", { scope: ["profile", "email"] }));

app.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: `${FRONTEND_URL}/?login=failed` }),
  (req, res) => {
    res.redirect(`${FRONTEND_URL}/?login=success`);
  }
);

app.post("/api/logout", (req, res) => {
  req.logout(() => {
    res.json({ ok: true });
  });
});

app.get("/api/me", (req, res) => {
  if (!req.isAuthenticated()) return res.status(401).json({ error: "Non connecté" });
  const { id, email, name, avatar_url } = req.user;
  res.json({ id, email, name, avatarUrl: avatar_url });
});

// --- Favorites routes ---
app.get("/api/favorites", ensureAuth, async (req, res) => {
  const { rows } = await pool.query(
    "SELECT app_id FROM favorites WHERE user_id = $1 ORDER BY created_at DESC",
    [req.user.id]
  );
  res.json(rows.map((r) => r.app_id));
});

app.post("/api/favorites", ensureAuth, async (req, res) => {
  const { appId } = req.body;
  if (!appId) return res.status(400).json({ error: "appId requis" });
  await pool.query(
    "INSERT INTO favorites (user_id, app_id) VALUES ($1,$2) ON CONFLICT (user_id, app_id) DO NOTHING",
    [req.user.id, appId]
  );
  res.json({ ok: true });
});

app.delete("/api/favorites/:appId", ensureAuth, async (req, res) => {
  await pool.query("DELETE FROM favorites WHERE user_id=$1 AND app_id=$2", [
    req.user.id,
    req.params.appId,
  ]);
  res.json({ ok: true });
});

app.get("/", (req, res) => res.send("ModSphere API en ligne."));

app.listen(PORT, () => console.log(`API démarrée sur le port ${PORT}`));
