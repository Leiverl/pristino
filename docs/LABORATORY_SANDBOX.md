# Laboratorio sandbox

El sandbox reproduce el contrato operativo de un laboratorio: expediente
estructurado, identificacion y acreditacion ficticias, muestra, metodo,
cronologia, limites analiticos, hash del certificado, nonce y firma HMAC.

La evidencia se guarda con `environment=SANDBOX`. Aunque la firma sea valida,
el semaforo, los reportes y los clientes nunca la tratan como evidencia
analitica productiva. En produccion el endpoint solo se habilita temporalmente
con una confirmacion explicita y un secreto independiente.

## Configuracion local

En el entorno del API:

```env
LAB_SANDBOX_ENABLED=true
LAB_SANDBOX_WEBHOOK_SECRET=use-at-least-32-random-characters
```

Para una prueba remota temporal en Railway tambien se requiere:

```env
LAB_SANDBOX_PRODUCTION_CONFIRMATION=I_ACCEPT_FICTITIOUS_SANDBOX_DATA
```

Al terminar, cambia `LAB_SANDBOX_ENABLED=false` y elimina el secreto y la
confirmacion del sandbox.

Para enviar un resultado ficticio a una inspeccion local:

```powershell
$env:LAB_SANDBOX_WEBHOOK_SECRET='use-at-least-32-random-characters'
$env:LAB_SANDBOX_INSPECTION_ID='inspection-id'
npm.cmd run lab:sandbox:send
```

Opcionales: `LAB_SANDBOX_METABISULFITE_PPM` y
`LAB_SANDBOX_WSSV_DETECTED=true`. Un destino remoto exige la confirmacion
explicita indicada por el script.

```powershell
$env:LAB_SANDBOX_API_BASE_URL='https://api.example.com'
$env:LAB_SANDBOX_REMOTE_CONFIRMATION='I_UNDERSTAND_SANDBOX_DATA_WILL_BE_CREATED'
```

Una inspeccion usada por el sandbox debe considerarse descartable: la
evidencia firmada es inmutable y no se promociona a produccion. Para una prueba
productiva posterior se debe crear una inspeccion nueva y recibir un webhook
del laboratorio real con `LAB_WEBHOOK_SECRET`.

## Integracion productiva futura

El laboratorio real usa `POST /webhooks/lab-result`, firma los bytes exactos de
`<timestamp>.<nonce>.<raw-json-body>` y debe presentar una acreditacion incluida
en `LAB_ALLOWED_ACCREDITATIONS`, por ejemplo `SAE:SAE-LEN-0000`. Nunca se debe
reutilizar el secreto sandbox como secreto productivo.
