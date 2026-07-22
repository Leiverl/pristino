# Runbook regulatorio y de laboratorio en Railway

## Capacidades sin variables nuevas

La edicion/aprobacion de reglas y el laboratorio sandbox usan autenticacion y base de datos existentes. No necesitan secretos adicionales y no deben impedir el arranque del API.

La migracion `20260719000000_regulatory_governance_and_lab_sandbox` debe estar aplicada. Verificala en el predeploy Railway y en `_prisma_migrations`.

## Activar un laboratorio real

Solo cuando exista proveedor, contrato y acreditacion revisada:

```env
LAB_WEBHOOK_SECRET=<secreto-aleatorio-de-32-o-mas-caracteres>
LAB_ALLOWED_ACCREDITATIONS=SAE:SAE-LEN-0000
```

Varias identidades se separan por comas. La coincidencia es exacta con `BODY:NUMBER`.

El laboratorio firma los bytes exactos de:

```text
<timestamp>.<nonce>.<raw-json-body>
```

Headers:

```text
x-webhook-timestamp: <epoch-seconds>
x-webhook-nonce: <uuid>
x-webhook-signature: sha256=<hmac-hex>
```

El API rechaza timestamp fuera de cinco minutos, nonce invalido, firma incorrecta, acreditacion no permitida, expedientes incompatibles o reuso conflictivo.

## Activar una regla

1. `ADMIN` revisa mercado, version, fuente, vigencia, umbral, alcance y politica WSSV.
2. Actualiza la regla si es necesario; esto invalida la aprobacion anterior.
3. Adjunta entre 1 y 8 fuentes HTTPS de hosts autorizados.
4. Registra una justificacion de 20 a 1000 caracteres.
5. Confirma `I_CONFIRM_AUTHORITATIVE_REGULATORY_REVIEW`.
6. Aprueba la version y revisa el hash de la instantanea.
7. Regenera los reportes afectados.

La aprobacion es una atestacion interna de Pristino, no un acto de la autoridad.

## Rollback

- Para cerrar el canal real, elimina `LAB_WEBHOOK_SECRET` y la allowlist y redeploya.
- Para retirar una regla, usa la revocacion con justificacion; no edites el historial.
- La revocacion devuelve estados derivados a YELLOW y supersede reportes afectados.
- Nunca conviertas evidencia sandbox existente en productiva.
