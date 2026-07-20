# Estado De Implementacion

Actualizado: 20 de julio de 2026.

## Alcance Actual

El codigo esta preparado para un piloto controlado de trazabilidad, captura,
evidencia, reportes y consulta publica. No constituye todavia una autorizacion
de exportacion ni una validacion cientifica. Las reglas incluyen fuentes
oficiales, pero permanecen `UNAPPROVED` hasta la atestacion auditable de un
administrador, por lo que antes de esa revision no pueden producir GREEN.

## Completado

- Monorepo npm + Turborepo.
- API NestJS con validacion global, Helmet, CORS y rate limiting.
- JWT de acceso, refresh rotativo, principal canonico contra base de datos y roles.
- Empresas, usuarios, lotes, fotos, inspecciones y reglas de mercado.
- Semaforo conservador con precedencia de laboratorio y procedencia de evidencia.
- Reglas sin aprobacion controlada quedan en amarillo; los cambios invalidan
  automaticamente una aprobacion previa.
- Aprobacion y revocacion regulatoria con revisor, justificacion, fecha,
  instantanea SHA-256 e historial inmutable.
- Expediente analitico estructurado e inmutable enlazado al webhook HMAC, con
  certificado, muestra, metodo, limites, incertidumbre y resultados.
- Procedencia firmada separada de entradas manuales no verificadas; los
  resultados historicos sin expediente se degradan y no se tratan como firmados.
- Laboratorio sandbox con datos ficticios realistas, firma HMAC y separacion
  `SANDBOX`; nunca habilita GREEN ni evidencia productiva.
- PDF, QR, snapshot inmutable, hash del PDF y visor publico.
- Disclaimer cientifico versionado en snapshot, PDF y visor ES/EN/JA/ZH.
- Trazabilidad sanitaria privada y resumen publico anonimizado.
- PoESig Ed25519 verificable con clave publica y anclaje Polygon configurable.
- Supabase PostgreSQL con esquema y reglas iniciales.
- Supabase Storage privado con URLs firmadas y verificacion de configuracion.
- Dashboard administrativo con detalle historico de lote, evidencia, sanidad,
  reportes y anclajes.
- Mobile Expo con camara, expediente de lectura y cola SQLite durable, aislada
  por usuario, empresa y origen del API.
- Worker de mantenimiento desplegado con readiness y limpieza observable.
- Cribado WSSV on-device operativo para demo con YOLO11n TFLite, preprocesamiento
  `512x512`, NMS, procedencia de modelo, edición manual y cola offline.
- CI en GitHub Actions.
- Configuracion Railway.

## Requiere Insumo Externo

### Validacion Futura De Modelos

La implementación WSSV está completa para presentar y probar el negocio. La app
ejecuta el modelo en el dispositivo, muestra el resultado y conserva el flujo manual
cuando el resultado es inconcluso o el runtime no está disponible. Toda predicción
queda marcada como `MODEL_UNVALIDATED`, por lo que no habilita confianza analítica ni
reemplaza la confirmación del laboratorio.

Para una futura declaración científica o despliegue comercial quedan pendientes:

- Dataset WSSV versionado, trazable y separado por individuo, lote y finca.
- Sensibilidad, especificidad, matriz de confusión y evaluación de cohorte externa.
- Paridad entre pesos fuente y TFLite, además de pruebas en teléfonos representativos.
- Pesos fuente, manifiesto de entrenamiento y fingerprint reproducible del dataset.
- Revisión de la licencia AGPL-3.0 declarada en la metadata del artefacto recibido.
- Metabisulfito con fotografías y ppm confirmados por laboratorio antes de modelarlo.

La app mantiene entrada manual y el laboratorio sandbox para demostrar el recorrido
completo sin presentar datos ficticios o predicciones como evidencia acreditada.

### Reglas Y Laboratorio Productivo

- Las fuentes, versiones y vigencias iniciales ya estan configuradas. Un
  administrador debe revisar el alcance y aprobar cada version desde el
  dashboard; la aplicacion no autoaprueba decisiones regulatorias.
- La integracion productiva final necesita un laboratorio acreditado, credenciales
  propias, alcance contractual y validacion de certificados/muestras.
- El sandbox permite validar ahora el contrato tecnico completo sin presentar
  sus resultados ficticios como evidencia real.

### Supabase Storage

Debe verificarse en Railway:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET`

El bucket `pristino-files` fue creado con `public: false`, limite de 10 MiB y
MIME restringidos. El API rechaza operaciones si Supabase informa que el
bucket es publico.

### Migracion De Integridad

La migracion esta versionada en
`backend/libs/prisma/migrations/20260717000000_integrity_hardening/migration.sql`.
Fue aplicada a Supabase y registrada en `_prisma_migrations` el 17 de julio de
2026. Prisma confirma que el esquema remoto no tiene diferencias pendientes.

La configuracion privada del bucket se versiona en
`backend/libs/prisma/migrations/20260717001000_private_storage_bucket/migration.sql`
y tambien fue aplicada a Supabase.

La migracion baseline `20260716000000_baseline` permite reconstruir el esquema
desde cero. `npm run prisma:verify:fresh` fue ejecutado correctamente contra un
esquema temporal aislado y confirmo cero diferencias con Prisma.

Los reportes anteriores sin `snapshot` y `pdfHash` quedan marcados como legado
no verificable; no se reconstruyen con datos vivos.

La migracion
`20260718000000_structured_laboratory_evidence` fue aplicada y degrada
confirmaciones historicas sin expediente estructurado para impedir que conserven
confianza firmada.

La migracion
`20260719000000_regulatory_governance_and_lab_sandbox` versiona la gobernanza
regulatoria y la separacion del laboratorio sandbox. Esta pendiente de
aplicacion en los entornos desplegados.

### Railway

El API esta publicado en `https://pristino-production.up.railway.app`, el
dashboard en `https://pristino-dashboard.vercel.app` y el worker en
`https://pristino-worker-production.up.railway.app`.

El smoke E2E exige `SMOKE_API_BASE_URL` y confirmacion explicitas. Debe
ejecutarse primero en staging. Todavia no se ejecuto contra produccion para esta
revision porque crea filas y objetos reales y requiere autorizacion expresa.

### Polygon

Para activarlo:

- `BLOCKCHAIN_METHOD=POLYGON`
- `POLYGON_RPC_URL`
- `POLYGON_PRIVATE_KEY`
- saldo POL en la wallet

Por defecto se usa `POESIG`, sin gas.

PoESig requiere un par Ed25519 codificado en base64:

- `POESIG_PRIVATE_KEY_BASE64`
- `POESIG_PUBLIC_KEY_BASE64`

## Criterio De Honestidad

Pristino no presenta el cribado visual de metabisulfito como medicion quimica. El reporte debe mantener esta declaracion en demos, pilotos y produccion.
