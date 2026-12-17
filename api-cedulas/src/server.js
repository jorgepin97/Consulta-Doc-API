'use strict';
/**
 * API REST de validación de usuarios por número de cédula.
 *
 *   GET  /api/v1/usuarios/consultar?cedula=100000001
 *   POST /api/v1/usuarios/consultar   { "cedula": "100000001" }
 *
 * Administración de usuarios de prueba (CRUD):
 *   GET    /api/v1/admin/usuarios
 *   POST   /api/v1/admin/usuarios            (crear)
 *   PUT    /api/v1/admin/usuarios/:cedula    (crear o modificar)
 *   DELETE /api/v1/admin/usuarios/:cedula
 *   POST   /api/v1/admin/reset               (restaurar datos iniciales)
 *
 * Interfaz web de administración: /admin
 *
 * Variables de entorno:
 *   API_TOKEN    (obligatoria) Bearer Token para las consultas.
 *   ADMIN_TOKEN  (opcional)   Bearer Token para la administración. Si no se define, se usa API_TOKEN.
 *   PORT         (opcional)   Puerto HTTP, por defecto 3000.
 *   DATA_FILE    (opcional)   Ruta del archivo JSON de datos.
 */
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const store = require('./store');

const API_TOKEN = (process.env.API_TOKEN || '').trim();
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim() || API_TOKEN;
const PORT = Number(process.env.PORT) || 3000;

if (!API_TOKEN) {
  console.error('[ERROR] La variable de entorno API_TOKEN no está definida. La API no se inicia sin un token.');
  process.exit(1);
}

store.init();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// ---------------------------------------------------------------- utilidades

/** Estructura única de respuesta, igual para todos los casos (facilita el mapeo de campos). */
function respuesta(cedula, estado, activo, autorizado, mensaje) {
  return { cedula: cedula ?? null, estado, activo, autorizado, mensaje };
}

function mensajePara(u) {
  if (u.estado === 'activo' && u.autorizado) return 'Usuario activo. Puede acceder al servicio.';
  if (u.estado === 'activo') return 'Usuario activo sin autorización de acceso.';
  if (u.estado === 'inactivo') return 'Usuario inactivo. No tiene autorización de acceso.';
  if (u.estado === 'suspendido') return 'Usuario suspendido. No tiene autorización de acceso.';
  return 'Usuario sin autorización de acceso.';
}

/** Comparación en tiempo constante para evitar ataques de temporización sobre el token. */
function tokenValido(recibido, esperado) {
  const a = crypto.createHash('sha256').update(String(recibido)).digest();
  const b = crypto.createHash('sha256').update(String(esperado)).digest();
  return crypto.timingSafeEqual(a, b);
}

function extraerBearer(req) {
  const h = req.get('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

function requiereToken(esperado) {
  return (req, res, next) => {
    const token = extraerBearer(req);
    if (!token || !tokenValido(token, esperado)) {
      res.set('WWW-Authenticate', 'Bearer realm="api", error="invalid_token"');
      return res
        .status(401)
        .json(respuesta(null, 'no_autorizado', false, false, 'Token de acceso ausente o inválido.'));
    }
    next();
  };
}

/** Normaliza y valida la cédula. Devuelve { cedula } o { error }. */
function validarCedula(valor) {
  if (valor === undefined || valor === null) return { error: 'El parámetro "cedula" es obligatorio.' };
  if (typeof valor !== 'string' && typeof valor !== 'number') {
    return { error: 'El parámetro "cedula" debe ser texto o número.' };
  }
  const cedula = String(valor).trim();
  if (!cedula) return { error: 'El parámetro "cedula" no puede estar vacío.' };
  if (!/^\d{3,15}$/.test(cedula)) {
    return { cedula, error: 'El parámetro "cedula" debe contener solo dígitos (entre 3 y 15).' };
  }
  return { cedula };
}

function consultar(valorCedula, res) {
  const v = validarCedula(valorCedula);
  if (v.error) {
    return res.status(400).json(respuesta(v.cedula ?? null, 'solicitud_invalida', false, false, v.error));
  }
  const u = store.get(v.cedula);
  if (!u) {
    return res.status(404).json(respuesta(v.cedula, 'no_registrado', false, false, 'Usuario no encontrado.'));
  }
  const activo = u.estado === 'activo';
  return res.status(200).json(respuesta(u.cedula, u.estado, activo, Boolean(u.autorizado), mensajePara(u)));
}

// ---------------------------------------------------------------- middlewares

// CORS: permite que plataformas externas y herramientas web prueben la API.
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '10kb' }));

// Registro mínimo de solicitudes (sin exponer el token).
app.use((req, res, next) => {
  const t0 = Date.now();
  res.on('finish', () => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t0} ms)`);
  });
  next();
});

// ---------------------------------------------------------------- rutas públicas

app.get('/', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  res.json({
    servicio: 'API de validación de usuarios por cédula',
    version: '1.0.0',
    endpoints: {
      get: `${base}/api/v1/usuarios/consultar?cedula={cedula}`,
      post: `${base}/api/v1/usuarios/consultar`,
      admin_ui: `${base}/admin`,
    },
    autenticacion: 'Authorization: Bearer <token>',
  });
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/admin', express.static(path.join(__dirname, '..', 'public'), { index: 'admin.html' }));

// ---------------------------------------------------------------- consulta

const consulta = express.Router();
consulta.use(requiereToken(API_TOKEN));
consulta.get('/consultar', (req, res) => consultar(req.query.cedula, res));
consulta.post('/consultar', (req, res) => consultar(req.body ? req.body.cedula : undefined, res));
app.use('/api/v1/usuarios', consulta);

// ---------------------------------------------------------------- administración

const admin = express.Router();
admin.use(requiereToken(ADMIN_TOKEN));

function validarUsuario(body, cedulaRuta) {
  const v = validarCedula(cedulaRuta !== undefined ? cedulaRuta : body.cedula);
  if (v.error) return { error: v.error };
  const estado = String(body.estado || '').trim().toLowerCase();
  if (!store.ESTADOS_VALIDOS.includes(estado)) {
    return { error: `"estado" debe ser uno de: ${store.ESTADOS_VALIDOS.join(', ')}.` };
  }
  let autorizado = body.autorizado;
  if (autorizado === undefined) autorizado = estado === 'activo';
  if (typeof autorizado === 'string') autorizado = autorizado.toLowerCase() === 'true';
  if (typeof autorizado !== 'boolean') return { error: '"autorizado" debe ser true o false.' };
  // Regla de consistencia: un usuario no activo nunca queda autorizado.
  if (estado !== 'activo') autorizado = false;
  const nombre = body.nombre === undefined ? '' : String(body.nombre).trim().slice(0, 120);
  return { usuario: { cedula: v.cedula, estado, autorizado, nombre } };
}

admin.get('/usuarios', (req, res) => res.json({ total: store.list().length, usuarios: store.list() }));

admin.get('/usuarios/:cedula', (req, res) => {
  const u = store.get(req.params.cedula);
  if (!u) return res.status(404).json({ error: 'Usuario no encontrado.' });
  res.json(u);
});

admin.post('/usuarios', (req, res) => {
  const v = validarUsuario(req.body || {});
  if (v.error) return res.status(400).json({ error: v.error });
  if (store.get(v.usuario.cedula)) {
    return res.status(409).json({ error: 'Ya existe un usuario con esa cédula. Use PUT para modificarlo.' });
  }
  const { rec } = store.upsert(v.usuario);
  res.status(201).json(rec);
});

admin.put('/usuarios/:cedula', (req, res) => {
  const v = validarUsuario(req.body || {}, req.params.cedula);
  if (v.error) return res.status(400).json({ error: v.error });
  const { rec, created } = store.upsert(v.usuario);
  res.status(created ? 201 : 200).json(rec);
});

admin.delete('/usuarios/:cedula', (req, res) => {
  if (!store.remove(req.params.cedula)) return res.status(404).json({ error: 'Usuario no encontrado.' });
  res.json({ eliminado: req.params.cedula });
});

admin.post('/reset', (req, res) => res.json({ total: store.reset().length, usuarios: store.list() }));

app.use('/api/v1/admin', admin);

// ---------------------------------------------------------------- errores

app.use((req, res) => {
  res.status(404).json(respuesta(null, 'ruta_no_encontrada', false, false, `Ruta no encontrada: ${req.method} ${req.path}`));
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(respuesta(null, 'solicitud_invalida', false, false, 'El cuerpo de la solicitud no es un JSON válido.'));
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json(respuesta(null, 'solicitud_invalida', false, false, 'El cuerpo de la solicitud es demasiado grande.'));
  }
  console.error(err);
  res.status(500).json(respuesta(null, 'error', false, false, 'Error interno del servidor.'));
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`API escuchando en el puerto ${PORT} · datos: ${store.DATA_FILE}`));
}

module.exports = app;
