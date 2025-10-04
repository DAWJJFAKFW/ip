import express from "express";
import fs from "fs";
import cors from "cors";
import bodyParser from "body-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import crypto from "crypto";

const app = express();
app.use(helmet());
app.use(cors());
app.use(bodyParser.json());

// Limita las peticiones por IP (protección básica)
app.use(rateLimit({ windowMs: 60 * 1000, max: 120 }));

const PORT = process.env.PORT || 3000;
const DATA_FILE = "./licenses.json";
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "CAMBIA_ESTE_TOKEN"; // Se configura en Render

// Funciones auxiliares
function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");
}
function loadLicenses() {
  ensureDataFile();
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return [];
  }
}
function saveLicenses(arr) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(arr, null, 2), "utf8");
}
function generateKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return crypto.randomBytes(16).toString("hex");
}

// Ruta raíz (para probar si está online)
app.get("/", (req, res) => {
  res.send("✅ Servidor de licencias MTA activo");
});

// Crear licencia (solo con token de admin)
app.post("/crear", (req, res) => {
  const token = req.headers["x-admin-token"];
  if (!token || token !== ADMIN_TOKEN) {
    return res.status(401).json({ error: "No autorizado" });
  }

  const { dueño = "Desconocido", diasValidez = 30 } = req.body;
  const licencias = loadLicenses();

  const key = generateKey();
  const now = Date.now();
  const expires = now + diasValidez * 24 * 60 * 60 * 1000;

  const nuevaLicencia = {
    key,
    dueño,
    ip: null,
    createdAt: now,
    expires,
    active: true
  };

  licencias.push(nuevaLicencia);
  saveLicenses(licencias);

  res.json({ creada: true, licencia: nuevaLicencia });
});

// Verificar licencia
app.post("/verificar", (req, res) => {
  const { key, ip } = req.body || {};
  if (!key) return res.json({ valida: false, mensaje: "Falta la clave" });

  const licencias = loadLicenses();
  const lic = licencias.find(l => l.key === key);

  if (!lic) return res.json({ valida: false, mensaje: "Licencia no encontrada" });
  if (!lic.active) return res.json({ valida: false, mensaje: "Licencia desactivada" });

  if (lic.expires && Date.now() > lic.expires) {
    lic.active = false;
    saveLicenses(licencias);
    return res.json({ valida: false, mensaje: "Licencia expirada" });
  }

  if (!lic.ip && ip) {
    lic.ip = ip;
    saveLicenses(licencias);
  }

  if (lic.ip && ip && lic.ip !== ip) {
    return res.json({ valida: false, mensaje: "IP no autorizada" });
  }

  res.json({ valida: true, dueño: lic.dueño });
});

app.listen(PORT, () => console.log(`API de licencias corriendo en puerto ${PORT}`));
