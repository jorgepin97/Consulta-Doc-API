# API de validación de usuarios por cédula

API REST de pruebas que indica si un usuario está **activo / autorizado** a partir de su número de cédula.
Soporta **GET** y **POST**, autenticación **Bearer Token**, base de datos de prueba editable e interfaz web de administración.

---

## 1. Datos de acceso

| Elemento | Valor |
|---|---|
| URL base | `{BASE_URL}/api/v1` — en Render: `https://api-validacion-cedulas.onrender.com/api/v1` (el subdominio exacto lo asigna Render al publicar) |
| Endpoint GET | `{BASE_URL}/api/v1/usuarios/consultar?cedula=100000001` |
| Endpoint POST | `{BASE_URL}/api/v1/usuarios/consultar` |
| Interfaz de administración | `{BASE_URL}/admin` |
| Bearer Token de prueba | `e8de7426c7343dc1461b9e752936fcde65ed55cdcdd0fbfd` (se configura como variable de entorno `API_TOKEN`) |
| Estado del servicio (sin token) | `{BASE_URL}/health` |

> El token **no está en el código**. Se lee de la variable de entorno `API_TOKEN`. Si la variable no existe, la API no arranca.
> Opcionalmente, `ADMIN_TOKEN` define un token distinto para la administración; si no se define, se usa el mismo `API_TOKEN`.

---

## 2. Autenticación

Todas las rutas bajo `/api/v1/` exigen el encabezado:

```
Authorization: Bearer <TOKEN>
```

- Encabezado ausente, mal formado o token incorrecto → **HTTP 401** (incluye `WWW-Authenticate: Bearer`).
- La comparación del token se hace en tiempo constante (evita ataques de temporización).

---

## 3. Consulta de usuario

### 3.1 GET `/api/v1/usuarios/consultar`

| Tipo | Nombre | Obligatorio | Descripción |
|---|---|---|---|
| Header | `Authorization` | Sí | `Bearer <TOKEN>` |
| Query | `cedula` | Sí | Solo dígitos, 3 a 15 caracteres. Se eliminan espacios al inicio y al final. |

```bash
curl -s "{BASE_URL}/api/v1/usuarios/consultar?cedula=100000001" \
  -H "Authorization: Bearer e8de7426c7343dc1461b9e752936fcde65ed55cdcdd0fbfd"
```

### 3.2 POST `/api/v1/usuarios/consultar`

| Tipo | Nombre | Obligatorio | Descripción |
|---|---|---|---|
| Header | `Authorization` | Sí | `Bearer <TOKEN>` |
| Header | `Content-Type` | Sí | `application/json` |
| Body | `cedula` | Sí | Texto o número. Mismas reglas que en GET. |

```bash
curl -s -X POST "{BASE_URL}/api/v1/usuarios/consultar" \
  -H "Authorization: Bearer e8de7426c7343dc1461b9e752936fcde65ed55cdcdd0fbfd" \
  -H "Content-Type: application/json" \
  -d '{"cedula":"100000001"}'
```

GET y POST consultan la **misma fuente de datos** y devuelven **exactamente el mismo JSON**.

### 3.3 Estructura de respuesta (siempre la misma)

| Campo | Tipo | Descripción |
|---|---|---|
| `cedula` | string \| null | Cédula consultada (null si no se pudo leer). |
| `estado` | string | `activo`, `inactivo`, `suspendido`, `no_registrado`, `solicitud_invalida`, `no_autorizado`, `error`. |
| `activo` | boolean | `true` solo si `estado = activo`. |
| `autorizado` | boolean | Campo recomendado para decidir el acceso al servicio. |
| `mensaje` | string | Texto legible para mostrar al usuario. |

Las respuestas de error (400, 401, 404, 500) usan los mismos cinco campos, de modo que una plataforma externa puede mapear siempre `autorizado` sin lógica adicional.

### 3.4 Ejemplos de respuesta

**200 – activo** (`100000001`, `100000004`)
```json
{ "cedula": "100000001", "estado": "activo", "activo": true, "autorizado": true,
  "mensaje": "Usuario activo. Puede acceder al servicio." }
```

**200 – inactivo** (`100000002`)
```json
{ "cedula": "100000002", "estado": "inactivo", "activo": false, "autorizado": false,
  "mensaje": "Usuario inactivo. No tiene autorización de acceso." }
```

**200 – suspendido** (`100000003`)
```json
{ "cedula": "100000003", "estado": "suspendido", "activo": false, "autorizado": false,
  "mensaje": "Usuario suspendido. No tiene autorización de acceso." }
```

**404 – no registrado** (`100000005`)
```json
{ "cedula": "100000005", "estado": "no_registrado", "activo": false, "autorizado": false,
  "mensaje": "Usuario no encontrado." }
```

**400 – cédula ausente, vacía o inválida / JSON malformado**
```json
{ "cedula": null, "estado": "solicitud_invalida", "activo": false, "autorizado": false,
  "mensaje": "El parámetro \"cedula\" es obligatorio." }
```

**401 – token ausente o incorrecto**
```json
{ "cedula": null, "estado": "no_autorizado", "activo": false, "autorizado": false,
  "mensaje": "Token de acceso ausente o inválido." }
```

**500 – error interno**
```json
{ "cedula": null, "estado": "error", "activo": false, "autorizado": false,
  "mensaje": "Error interno del servidor." }
```

### 3.5 Códigos HTTP

| Código | Cuándo |
|---|---|
| 200 | Usuario encontrado (activo, inactivo o suspendido). |
| 400 | Falta la cédula, está vacía, no es numérica o el JSON es inválido. |
| 401 | Token ausente o incorrecto. |
| 404 | Cédula no registrada (o ruta inexistente). |
| 500 | Error inesperado del servidor. |

> Nota para la integración: un usuario inactivo responde **200** (la consulta fue exitosa) con `autorizado: false`. La decisión de acceso debe basarse en el campo `autorizado`, no en el código HTTP.

---

## 4. Base de datos de prueba

| Cédula | Estado | Autorizado |
|---|---|---|
| 100000001 | activo | true |
| 100000002 | inactivo | false |
| 100000003 | suspendido | false |
| 100000004 | activo | true |

Se guarda en `data/usuarios.json` (se crea desde `data/usuarios.seed.json` en el primer arranque).
Regla de consistencia: si el estado no es `activo`, `autorizado` se fuerza a `false`.

### 4.1 Administración (agregar, modificar, eliminar)

Interfaz web: **`{BASE_URL}/admin`** — pegar el token, y desde ahí crear, editar, eliminar, restaurar datos iniciales y probar GET/POST.

API de administración (requiere `ADMIN_TOKEN`, o `API_TOKEN` si no se definió):

| Método | Ruta | Body | Resultado |
|---|---|---|---|
| GET | `/api/v1/admin/usuarios` | — | Lista de usuarios |
| GET | `/api/v1/admin/usuarios/{cedula}` | — | Un usuario |
| POST | `/api/v1/admin/usuarios` | `{"cedula","estado","autorizado","nombre"}` | 201 creado · 409 si ya existe |
| PUT | `/api/v1/admin/usuarios/{cedula}` | `{"estado","autorizado","nombre"}` | 200 modificado · 201 creado |
| DELETE | `/api/v1/admin/usuarios/{cedula}` | — | 200 eliminado · 404 |
| POST | `/api/v1/admin/reset` | — | Restaura los 4 usuarios iniciales |

```bash
# Agregar
curl -s -X POST "{BASE_URL}/api/v1/admin/usuarios" -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" -d '{"cedula":"100000006","estado":"activo","autorizado":true,"nombre":"Prueba 6"}'
# Modificar
curl -s -X PUT "{BASE_URL}/api/v1/admin/usuarios/100000006" -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" -d '{"estado":"inactivo"}'
# Eliminar
curl -s -X DELETE "{BASE_URL}/api/v1/admin/usuarios/100000006" -H "Authorization: Bearer <TOKEN>"
```

---

## 5. Cómo probar desde herramientas externas

**Postman / Insomnia**: importar `postman_collection.json`, editar las variables `base_url` y `token` de la colección y ejecutar las solicitudes (incluye casos 200, 400, 401 y 404).

**Manual (Postman)**:
1. Método `GET`, URL `{BASE_URL}/api/v1/usuarios/consultar`, pestaña *Params*: `cedula = 100000001`.
2. Pestaña *Authorization* → *Bearer Token* → pegar el token.
3. Para POST: método `POST`, misma URL, *Body* → *raw* → *JSON*: `{"cedula":"100000001"}`.

**PowerShell (Windows)**:
```powershell
$h = @{ Authorization = "Bearer e8de7426c7343dc1461b9e752936fcde65ed55cdcdd0fbfd" }
Invoke-RestMethod "{BASE_URL}/api/v1/usuarios/consultar?cedula=100000001" -Headers $h
Invoke-RestMethod "{BASE_URL}/api/v1/usuarios/consultar" -Method Post -Headers $h -ContentType "application/json" -Body '{"cedula":"100000002"}'
```

**Batería automática contra la URL publicada**:
```bash
BASE_URL={BASE_URL} API_TOKEN=<TOKEN> npm test
```
(29 verificaciones: autenticación, GET, POST, validaciones y CRUD. Al final restaura los datos iniciales.)

**Plataformas externas (portal cautivo, webhooks, iPaaS)**: configurar una solicitud HTTP con el header `Authorization: Bearer <TOKEN>`, enviar la cédula como `?cedula=` (GET) o `{"cedula": "..."}` (POST) y mapear `autorizado` (boolean) para permitir o negar el acceso; `mensaje` puede mostrarse al usuario final. CORS está habilitado para cualquier origen.

---

## 6. Ejecución local

```bash
npm install
API_TOKEN=mi-token npm start         # http://localhost:3000
npm test                             # pruebas locales con datos temporales
```

## 7. Publicación con HTTPS (Render, gratis)

1. Subir esta carpeta a un repositorio de GitHub (el `.gitignore` excluye `node_modules`, `.env` y los datos).
2. En <https://dashboard.render.com>: **New + → Blueprint** → elegir el repositorio. Render lee `render.yaml`.
3. Cuando pida `API_TOKEN`, pegar el token de prueba (o uno nuevo). `ADMIN_TOKEN` puede quedar vacío.
4. Al terminar el despliegue, Render entrega la URL `https://<nombre>.onrender.com` con certificado HTTPS automático. Esa es la `{BASE_URL}`.

Alternativas: cualquier servicio que ejecute Node 18+ o Docker (Railway, Fly.io, Azure App Service, una VM con Nginx + Let's Encrypt). Se incluye `Dockerfile`.

**Limitaciones del plan gratuito de Render** (a considerar para pruebas):
- La instancia se suspende tras ~15 min sin tráfico; la primera solicitud siguiente puede tardar 30–60 s.
- El disco es efímero: los cambios hechos desde la administración se pierden al reiniciar o redesplegar, y la API vuelve a los 4 usuarios iniciales. Para conservarlos, agregar un *Persistent Disk* (plan pago) y definir `DATA_FILE=/var/data/usuarios.json`.

## 8. Estructura del proyecto

```
src/server.js            API, autenticación, validaciones, rutas y manejo de errores
src/store.js             Almacén JSON con escritura atómica
data/usuarios.seed.json  Datos iniciales de prueba
public/admin.html        Interfaz de administración
tests/run-tests.js       Pruebas de extremo a extremo
postman_collection.json  Colección para Postman / Insomnia
render.yaml, Dockerfile  Despliegue
```
