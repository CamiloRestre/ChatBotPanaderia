# Bot de WhatsApp — Panadería Molinos

Bot de WhatsApp creado para **Panadería Molinos**.

## ¿Qué puede hacer?

- Mostrar el menú y los precios.
- Responder preguntas frecuentes.
- Informar horarios y opciones de pago.
- Recibir pedidos a domicilio.
- Consultar barrios y datos de entrega.
- Derivar conversaciones a atención humana.
- Responder preguntas libres con ayuda de IA.

El bot combina respuestas programadas con inteligencia artificial para ofrecer
una atención rápida y sencilla a los clientes de la panadería.

### Pedidos en lenguaje natural

El cliente puede iniciar el pedido desde un mensaje libre. El bot conserva el
consentimiento de datos, reconoce productos del catálogo y datos de entrega que
se indiquen claramente, pregunta solo por la información faltante y solicita
confirmar el resumen antes de registrar un pedido directo. Si hay varias
presentaciones posibles, pide elegir una; el menú y el flujo guiado siguen
disponibles. La extracción se valida con el catálogo y las tarifas existentes,
sin inventar precios.

## Estado

Proyecto personal en producción.

## Panel administrativo de transferencias

El panel privado está disponible en `/admin`. En Render Free, los pedidos y
suscripciones push se guardan en Supabase para no depender del sistema de
archivos efímero. Al recibir una foto de transferencia, el sistema guarda solo
el estado del comprobante; la imagen permanece en WhatsApp y no se descarga ni
se almacena. El repositorio JSON sigue disponible para desarrollo local o
instalaciones con almacenamiento persistente.

La sección **Historial** permite consultar pedidos de todos los estados,
filtrarlos por transferencia o efectivo y buscar por número, cliente o
teléfono. Es una vista de solo lectura y no cambia la cola de impresión ni el
estado de pago.

Los pedidos en efectivo conservan su cola de impresión actual. Los pedidos por
transferencia quedan con `estado: "pendiente_pago"` y no aparecen en
`GET /pedidos/pendientes` hasta que el encargado confirme el pago. Al confirmar,
el backend habilita la cola existente; el agente Windows imprime una sola vez y
marca el pedido como impreso. La confirmación/rechazo, el usuario, la fecha y
el historial quedan guardados con el pedido. El rechazo solicita al cliente
un nuevo comprobante. La recepción registra el estado y la fecha, pero no
guarda la imagen.

### Configurar Supabase para Render Free

1. Crea un proyecto Supabase y, en **SQL Editor**, ejecuta el contenido de
   `supabase/migrations/20261128000000_admin_panel.sql`. Esto crea las tablas
   privadas y conserva el bucket privado usado por comprobantes almacenados con
   versiones anteriores.
2. En Render, agrega estas variables privadas en **Environment**:
   - `DATA_BACKEND=supabase`
   - `SUPABASE_URL`: URL del proyecto Supabase.
   - `SUPABASE_SERVICE_ROLE_KEY`: clave `service_role` del proyecto.
3. Configura `PUBLIC_APP_URL` con la URL HTTPS pública de Render. Puede ser la
   misma URL configurada en `RENDER_URL`.
4. Despliega o reinicia el servicio para que cargue las variables.

La clave `SUPABASE_SERVICE_ROLE_KEY` debe configurarse únicamente en el
servidor de Render; nunca la incluyas en el frontend, el repositorio ni en
mensajes. El servidor usa esa clave para acceder a las tablas y al bucket
privado. No se necesita un Persistent Disk de Render. `ORDERS_DATA_DIR` solo
aplica cuando `DATA_BACKEND=json`; ese modo puede perder datos en Render Free.
El servicio mantiene eventos SSE en memoria, por lo que debe ejecutarse en una
sola instancia para que las actualizaciones en tiempo real se distribuyan a
todos los navegadores conectados.

La selección de Supabase requiere que la migración esté aplicada y que las
tres variables (`DATA_BACKEND`, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`)
estén configuradas. Los pedidos existentes del archivo JSON no se copian
automáticamente. No cambies el backend hasta migrar por separado los pedidos
que necesites conservar o confirmar que puedes descartarlos.

### Variables para el panel y las alertas

Agrega en **Environment** de Render, sin guardar secretos en Git:

- `ADMIN_USERNAME`: usuario para la cuenta inicial.
- `ADMIN_PASSWORD`: contraseña larga y única para el encargado.
- `ADMIN_SESSION_SECRET`: clave aleatoria de al menos 32 caracteres. Se puede
  generar localmente con
  `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.
- `PUBLIC_APP_URL`: URL HTTPS completa del servicio.
- `DATA_BACKEND=supabase`, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`: base
  de datos. No configures la clave `service_role` en el cliente.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`: necesarios para
  Web Push. Genera el par con `npx web-push generate-vapid-keys`; usa como
  `VAPID_SUBJECT` un contacto `mailto:` administrado por el negocio.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_FROM` y `ADMIN_ALERT_EMAIL`: necesarios para las alertas de correo.
  `SMTP_SECURE=true` se usa cuando el proveedor requiere TLS implícito
  (normalmente puerto 465); para STARTTLS suele usarse puerto 587 y `false`.

El encargado debe abrir `/admin` en Android, iniciar sesión y pulsar
**Activar avisos** para registrar ese dispositivo para Web Push. El correo se
envía al valor de `ADMIN_ALERT_EMAIL`. Sin configurar estas variables, el panel
sigue actualizándose en tiempo real mientras está abierto, pero no se pueden
entregar avisos push/correo en segundo plano. Al tocar un aviso por comprobante
recibido se abre el chat de WhatsApp del cliente; la acción **Revisar pedido**
abre el detalle administrativo para validar el pago. El aviso de un pedido
nuevo sin comprobante sigue abriendo directamente el pedido en el panel.

### WhatsApp y comprobantes

La entrada de imágenes usa el endpoint protegido `/make` que ya recibe Make.
Configura el escenario para enviar el mensaje y el número del remitente a
`/make` con el encabezado `x-make-secret`. No hace falta enviar `image.id`:
el servidor no descarga ni almacena la foto. Solo registra que llegó, notifica
al personal y permite abrir el chat de WhatsApp para la revisión manual. Si
una persona tiene más de un pedido pendiente, puede incluir el número del
pedido en el caption para asociarlo explícitamente; sin número se asigna al
pedido pendiente más antiguo de ese WhatsApp.

### API administrativa

Las rutas `/api/admin/*` requieren sesión firmada en cookie `HttpOnly`,
`SameSite=Strict`, HTTPS en producción y protección CSRF para cambios:

- `POST /api/admin/login` y `POST /api/admin/logout`
- `GET /api/admin/orders`, `GET /api/admin/orders/history` y
  `GET /api/admin/orders/:id`
- `GET /api/admin/orders/:id/proof`
- `GET /api/admin/orders/:id/whatsapp-chat` (redirige al chat si hay un
  comprobante pendiente)
- `GET /whatsapp-chat/:phone` (valida el número y redirige a WhatsApp; se usa
  como alternativa desde el enlace del panel; las notificaciones abren el
  enlace oficial `wa.me` directamente)
- `POST /api/admin/orders/:id/confirm-payment`
- `POST /api/admin/orders/:id/reject-payment`
- `POST /api/admin/orders/:id/ready`
- `GET /api/admin/events` (SSE), `POST /api/admin/push-subscriptions` y
  `POST /api/admin/push-test` (envía una prueba directa sin crear pedidos)

La cuenta se administra por variables de entorno; no se crea una tabla de
usuarios ni se guardan contraseñas en los pedidos. Antes de activar la nueva
regla, revisa los pedidos por transferencia antiguos: los registros sin estado
de pago no se imprimirán automáticamente ni se pueden aprobar hasta que se
revise su comprobante.

## Tecnologías

- Node.js
- WhatsApp Cloud API
- Google Gemini
- Render

## Autor

Proyecto desarrollado para Panadería Molinos.

## Impresión automática de comandas a domicilio

La cola de impresión usa el flujo `chatbot -> Render -> agente Windows ->
impresora USB`. El chatbot crea automáticamente un pedido pendiente al
confirmar el pago. Render nunca intenta acceder a la impresora local: el agente
consulta la cola cada cinco segundos y confirma cada pedido solo después de
imprimirlo. Make es opcional para notificaciones; no debe crear el mismo pedido
otra vez en la cola.

### 1. Configurar el servidor en Render

1. En Render crea o usa el servicio Web existente apuntando a este repositorio.
   El comando de inicio es `npm start`.
2. Agrega `API_TOKEN` en Environment. Usa un token largo y aleatorio; el mismo
   token se usará en el chatbot y en Windows.
3. Configura `DATA_BACKEND=supabase`, `SUPABASE_URL` y
   `SUPABASE_SERVICE_ROLE_KEY` siguiendo la sección de Supabase anterior. No
   configures `ORDERS_DATA_DIR` para producción en Render Free.
4. El endpoint público será, por ejemplo,
   `https://chatbotpanaderia-5ytr.onrender.com`.

Los tres endpoints requieren `Authorization: Bearer <API_TOKEN>`:

- `POST /pedidos` crea un pedido en estado `pendiente`.
- `GET /pedidos/pendientes` devuelve los pedidos pendientes.
- `POST /pedidos/:id/impreso` cambia el estado a `impreso`.

### 2. Make (opcional)

Make se puede usar para enviar notificaciones adicionales desde el webhook. No
configures un m?dulo que haga `POST /pedidos` al finalizar la compra: el chatbot
ya crea directamente la comanda pendiente en la cola y un segundo POST puede
producir impresiones duplicadas.

### 3. Instalar el agente en Windows

En el computador conectado a la POS-58:

```powershell
cd "C:\Panaderia\printer"
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
```

Edita `.env` y conserva exactamente `PRINTER_NAME=IMPRESORA DOMICILIOS`; no se
usa la impresora predeterminada. Verifica el nombre en **Configuración >
Bluetooth y dispositivos > Impresoras y escáneres**. Ejecuta una prueba manual:

```powershell
.\.venv\Scripts\python.exe print_agent.py
```

El agente guarda sus confirmaciones en `PRINT_STATE_FILE`. Si una impresión ya
terminó pero falla Internet antes de confirmar en Render, la conserva en ese
archivo y reintenta solo la confirmación, evitando imprimirla de nuevo. Si la
impresora falla antes de completar el trabajo, el pedido no se confirma.

Para iniciar automáticamente, usa **Programador de tareas**:

1. Crear tarea (no solo tarea básica), marcar “Ejecutar tanto si el usuario
   inició sesión como si no” y “Ejecutar con los privilegios más altos”.
2. Desencadenador: “Al iniciar el equipo” o “Al iniciar sesión”.
3. Acción “Iniciar un programa”:
   - Programa:
     `C:\Panaderia\printer\.venv\Scripts\python.exe`
   - Argumentos: `C:\Panaderia\printer\print_agent.py`
   - Iniciar en: `C:\Panaderia\printer`
4. En Configuración, habilita reintento cada 1 minuto si la tarea falla.

También se puede crear un acceso directo al mismo comando en
`shell:startup`, pero el Programador de tareas es más confiable para equipos
que reinician automáticamente.

### 4. Pedido de prueba

Después de desplegar Render, ejecuta desde PowerShell o cualquier equipo con
acceso a Internet:

```powershell
$body = @{
  numero = "PRUEBA-001"
  fecha = "2026-10-09T21:12:00-05:00"
  cliente = "Ana Pérez"
  telefono = "3001234567"
  direccion = "Cra 28 A #11B-18"
  referencia = "Frente al parque"
  productos = @(
    @{ cantidad = 2; nombre = "Pan de bono grande con nombre muy largo" },
    @{ cantidad = 1; nombre = "Chocolate caliente" }
  )
  notas = "Tocar el timbre"
  metodo_pago = "Efectivo"
  total = 18000
  paga_con = 20000
} | ConvertTo-Json -Depth 5

Invoke-RestMethod `
  -Uri "https://chatbotpanaderia-5ytr.onrender.com/pedidos" `
  -Method Post `
  -Headers @{ Authorization = "Bearer EL_MISMO_API_TOKEN" } `
  -ContentType "application/json" `
  -Body $body
```

La misma prueba con `curl`:

```bash
curl -X POST "https://chatbotpanaderia-5ytr.onrender.com/pedidos" \
  -H "Authorization: Bearer EL_MISMO_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data-raw '{
    "numero": "PRUEBA-001",
    "fecha": "2026-10-09T21:12:00-05:00",
    "cliente": "Ana Pérez",
    "telefono": "3001234567",
    "direccion": "Cra 28 A #11B-18",
    "referencia": "Frente al parque",
    "productos": [
      {"cantidad": 2, "nombre": "Pan de bono grande con nombre muy largo"},
      {"cantidad": 1, "nombre": "Chocolate caliente"}
    ],
    "notas": "Tocar el timbre",
    "metodo_pago": "Efectivo",
    "total": 18000,
    "paga_con": 20000
  }'
```

El agente debe imprimir la comanda en `IMPRESORA DOMICILIOS` y luego el pedido
dejará de aparecer en `GET /pedidos/pendientes`. La salida usa ESC/POS RAW,
32 caracteres por línea, codificación `cp850`, negrita, centrado y comando de
corte; si la POS-58 no tiene cortador, las cuatro líneas finales sirven como
separación.
