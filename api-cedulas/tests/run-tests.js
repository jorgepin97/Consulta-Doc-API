'use strict';
/**
 * Pruebas de extremo a extremo. Levanta la API en un puerto libre con datos temporales
 * y valida todos los casos de la especificación.   Uso:  npm test
 * Para probar contra una URL ya publicada:  BASE_URL=https://... API_TOKEN=... npm test
 */
const os = require('os');
const path = require('path');
const fs = require('fs');

const TOKEN = process.env.API_TOKEN || 'token-de-prueba-local';
let BASE = process.env.BASE_URL;

let pass = 0, fail = 0;
function check(nombre, cond, extra) {
  if (cond) { pass++; console.log('  ✔ ' + nombre); }
  else { fail++; console.log('  ✘ ' + nombre + (extra ? '  → ' + JSON.stringify(extra) : '')); }
}

async function req(method, url, { token = TOKEN, body, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch (e) {}
  return { status: r.status, data };
}

const KEYS = ['cedula', 'estado', 'activo', 'autorizado', 'mensaje'];
const sameShape = (d) => d && KEYS.every((k) => k in d) && Object.keys(d).length === KEYS.length;

(async () => {
  let server;
  if (!BASE) {
    process.env.API_TOKEN = TOKEN;
    process.env.DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'api-ced-')), 'usuarios.json');
    const app = require('../src/server');
    server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
    BASE = 'http://127.0.0.1:' + server.address().port;
  }
  console.log('Probando ' + BASE + '\n');

  console.log('Autenticación');
  let r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000001', { token: null });
  check('Sin token → 401', r.status === 401 && sameShape(r.data), r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000001', { token: 'malo' });
  check('Token incorrecto → 401', r.status === 401, r);
  r = await req('POST', '/api/v1/usuarios/consultar', { token: 'malo', body: { cedula: '100000001' } });
  check('POST con token incorrecto → 401', r.status === 401, r);

  console.log('\nGET');
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000001');
  check('100000001 activo → 200', r.status === 200 && sameShape(r.data) && r.data.estado === 'activo' && r.data.activo === true && r.data.autorizado === true && r.data.mensaje === 'Usuario activo. Puede acceder al servicio.', r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000002');
  check('100000002 inactivo → 200', r.status === 200 && r.data.estado === 'inactivo' && r.data.activo === false && r.data.autorizado === false && r.data.mensaje === 'Usuario inactivo. No tiene autorización de acceso.', r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000003');
  check('100000003 suspendido → 200', r.status === 200 && r.data.estado === 'suspendido' && r.data.autorizado === false, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000004');
  check('100000004 activo → 200', r.status === 200 && r.data.autorizado === true, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000005');
  check('100000005 no registrado → 404', r.status === 404 && sameShape(r.data) && r.data.estado === 'no_registrado' && r.data.mensaje === 'Usuario no encontrado.', r);
  r = await req('GET', '/api/v1/usuarios/consultar');
  check('Sin cédula → 400', r.status === 400 && sameShape(r.data), r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=');
  check('Cédula vacía → 400', r.status === 400, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=%20%20');
  check('Cédula solo espacios → 400', r.status === 400, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=12ab');
  check('Cédula no numérica → 400', r.status === 400, r);

  console.log('\nPOST');
  r = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: '100000001' } });
  check('100000001 → 200 activo', r.status === 200 && r.data.activo === true, r);
  r = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: 100000002 } });
  check('Cédula numérica 100000002 → 200 inactivo', r.status === 200 && r.data.cedula === '100000002' && r.data.estado === 'inactivo', r);
  const g = await req('GET', '/api/v1/usuarios/consultar?cedula=100000003');
  const p = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: '100000003' } });
  check('GET y POST devuelven exactamente el mismo JSON', JSON.stringify(g.data) === JSON.stringify(p.data), { g: g.data, p: p.data });
  r = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: '100000005' } });
  check('No registrado → 404', r.status === 404 && r.data.estado === 'no_registrado', r);
  r = await req('POST', '/api/v1/usuarios/consultar', { body: {} });
  check('Body sin cédula → 400', r.status === 400, r);
  r = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: '' } });
  check('Cédula vacía → 400', r.status === 400, r);
  r = await req('POST', '/api/v1/usuarios/consultar', { raw: '{"cedula": ' });
  check('JSON malformado → 400', r.status === 400 && sameShape(r.data), r);

  console.log('\nAdministración (CRUD)');
  r = await req('POST', '/api/v1/admin/usuarios', { body: { cedula: '100000009', estado: 'activo', autorizado: true, nombre: 'Nuevo' } });
  check('Crear 100000009 → 201', r.status === 201, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000009');
  check('Consulta refleja el alta → activo', r.status === 200 && r.data.activo === true, r);
  r = await req('PUT', '/api/v1/admin/usuarios/100000009', { body: { estado: 'suspendido', autorizado: true } });
  check('Modificar a suspendido → 200 y autorizado forzado a false', r.status === 200 && r.data.autorizado === false, r);
  r = await req('POST', '/api/v1/usuarios/consultar', { body: { cedula: '100000009' } });
  check('Consulta refleja la modificación', r.data.estado === 'suspendido' && r.data.autorizado === false, r);
  r = await req('DELETE', '/api/v1/admin/usuarios/100000009');
  check('Eliminar → 200', r.status === 200, r);
  r = await req('GET', '/api/v1/usuarios/consultar?cedula=100000009');
  check('Consulta tras eliminar → 404', r.status === 404, r);
  r = await req('POST', '/api/v1/admin/usuarios', { body: { cedula: '100000001', estado: 'activo' } });
  check('Crear duplicado → 409', r.status === 409, r);
  r = await req('POST', '/api/v1/admin/usuarios', { body: { cedula: '100000010', estado: 'raro' } });
  check('Estado inválido → 400', r.status === 400, r);
  r = await req('GET', '/api/v1/admin/usuarios', { token: 'malo' });
  check('Admin sin token válido → 401', r.status === 401, r);
  r = await req('POST', '/api/v1/admin/reset');
  check('Reset → 4 usuarios', r.status === 200 && r.data.total === 4, r);

  console.log(`\nResultado: ${pass} correctas, ${fail} fallidas`);
  if (server) server.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
