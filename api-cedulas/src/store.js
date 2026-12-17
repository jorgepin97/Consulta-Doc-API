'use strict';
/**
 * Almacén de usuarios de prueba.
 * - Persiste en un archivo JSON (DATA_FILE, por defecto data/usuarios.json).
 * - Si el archivo no existe, se crea a partir de data/usuarios.seed.json.
 * - Escritura atómica (archivo temporal + rename) para no corromper datos.
 * GET y POST de consulta usan exactamente esta misma fuente.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SEED_FILE = path.join(ROOT, 'data', 'usuarios.seed.json');
const DATA_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(ROOT, 'data', 'usuarios.json');

const ESTADOS_VALIDOS = ['activo', 'inactivo', 'suspendido'];

let usuarios = new Map();

function loadSeed() {
  return JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
}

function persist() {
  const arr = [...usuarios.values()].sort((a, b) => a.cedula.localeCompare(b.cedula));
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(arr, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

function init() {
  let data;
  if (fs.existsSync(DATA_FILE)) {
    data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } else {
    data = loadSeed();
  }
  usuarios = new Map(data.map((u) => [u.cedula, u]));
  persist();
}

function list() {
  return [...usuarios.values()].sort((a, b) => a.cedula.localeCompare(b.cedula));
}

function get(cedula) {
  return usuarios.get(cedula) || null;
}

function upsert(u) {
  const now = new Date().toISOString();
  const prev = usuarios.get(u.cedula);
  const rec = {
    cedula: u.cedula,
    nombre: u.nombre || '',
    estado: u.estado,
    autorizado: u.autorizado,
    actualizado: now,
  };
  usuarios.set(u.cedula, rec);
  persist();
  return { rec, created: !prev };
}

function remove(cedula) {
  const ok = usuarios.delete(cedula);
  if (ok) persist();
  return ok;
}

function reset() {
  usuarios = new Map(loadSeed().map((u) => [u.cedula, u]));
  persist();
  return list();
}

module.exports = { init, list, get, upsert, remove, reset, ESTADOS_VALIDOS, DATA_FILE };
