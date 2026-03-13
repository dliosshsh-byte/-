import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";

const db = new Database("game.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS imprints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT,
    npc_name TEXT,
    affinity_level INTEGER DEFAULT 0,
    unlocked BOOLEAN DEFAULT 0,
    UNIQUE(user_email, npc_name)
  );

  CREATE TABLE IF NOT EXISTS current_loop (
    user_email TEXT PRIMARY KEY,
    mode TEXT,
    identity_id TEXT,
    identity_name TEXT,
    identity_tier TEXT,
    health INTEGER,
    max_health INTEGER,
    day INTEGER,
    location TEXT,
    state_json TEXT
  );

  CREATE TABLE IF NOT EXISTS loop_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT,
    loop_number INTEGER,
    identity_name TEXT,
    outcome TEXT,
    summary TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT,
    title TEXT,
    description TEXT,
    rarity TEXT,
    unlocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_email, title)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT,
    title TEXT,
    description TEXT,
    status TEXT DEFAULT 'ACTIVE', -- ACTIVE, COMPLETED, FAILED
    reward TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.post("/api/auth", (req, res) => {
    const { email } = req.body;
    try {
      db.prepare("INSERT OR IGNORE INTO users (email) VALUES (?)").run(email);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Database error" });
    }
  });

  app.get("/api/state/:email", (req, res) => {
    const { email } = req.params;
    const loop = db.prepare("SELECT * FROM current_loop WHERE user_email = ?").get(email);
    const imprints = db.prepare("SELECT * FROM imprints WHERE user_email = ? AND unlocked = 1").all(email);
    const achievements = db.prepare("SELECT * FROM achievements WHERE user_email = ?").all(email);
    const tasks = db.prepare("SELECT * FROM tasks WHERE user_email = ? AND status = 'ACTIVE'").all(email);
    res.json({ loop, imprints, achievements, tasks });
  });

  app.post("/api/add-task", (req, res) => {
    const { email, title, description, reward } = req.body;
    try {
      db.prepare(`
        INSERT INTO tasks (user_email, title, description, reward)
        VALUES (?, ?, ?, ?)
      `).run(email, title, description, reward);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to add task" });
    }
  });

  app.post("/api/complete-task", (req, res) => {
    const { email, title } = req.body;
    try {
      db.prepare("UPDATE tasks SET status = 'COMPLETED' WHERE user_email = ? AND title = ?").run(email, title);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to complete task" });
    }
  });

  app.post("/api/unlock-achievement", (req, res) => {
    const { email, title, description, rarity } = req.body;
    try {
      db.prepare(`
        INSERT OR IGNORE INTO achievements (user_email, title, description, rarity)
        VALUES (?, ?, ?, ?)
      `).run(email, title, description, rarity);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to unlock achievement" });
    }
  });

  app.post("/api/start-loop", (req, res) => {
    const { email, mode, identity } = req.body;
    try {
      db.prepare(`
        INSERT OR REPLACE INTO current_loop 
        (user_email, mode, identity_id, identity_name, identity_tier, health, max_health, day, location, state_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(email, mode, identity.id, identity.name, identity.tier, 100, 100, 1, "Gotham City", JSON.stringify({ affinity: {} }));
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to start loop" });
    }
  });

  app.post("/api/update-loop", (req, res) => {
    const { email, health, day, location, state_json } = req.body;
    try {
      db.prepare(`
        UPDATE current_loop 
        SET health = ?, day = ?, location = ?, state_json = ?
        WHERE user_email = ?
      `).run(health, day, location, state_json, email);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to update loop" });
    }
  });

  app.post("/api/unlock-imprint", (req, res) => {
    const { email, npc_name } = req.body;
    try {
      db.prepare(`
        INSERT INTO imprints (user_email, npc_name, affinity_level, unlocked)
        VALUES (?, ?, 100, 1)
        ON CONFLICT(user_email, npc_name) DO UPDATE SET unlocked = 1, affinity_level = 100
      `).run(email, npc_name);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to unlock imprint" });
    }
  });

  app.post("/api/end-loop", (req, res) => {
    const { email, outcome, summary } = req.body;
    try {
      const loop = db.prepare("SELECT * FROM current_loop WHERE user_email = ?").get(email);
      if (loop) {
        db.prepare(`
          INSERT INTO loop_history (user_email, identity_name, outcome, summary)
          VALUES (?, ?, ?, ?)
        `).run(email, loop.identity_name, outcome, summary);
        db.prepare("DELETE FROM current_loop WHERE user_email = ?").run(email);
      }
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to end loop" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
