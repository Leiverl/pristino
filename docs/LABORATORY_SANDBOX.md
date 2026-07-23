# Laboratorio sandbox

El sandbox reproduce el contrato operativo de un laboratorio sin depender de claves, webhooks ni proveedores externos. Sirve para presentar el negocio y probar el expediente completo con datos ficticios realistas.

## Acceso

- Roles permitidos: `ADMIN` y `SUPERVISOR`.
- Dashboard: seccion **Evidencia**, accion **Generar resultado ficticio**.
- API: `POST /webhooks/lab-result/sandbox/:inspectionId/simulate`.
- Requiere autenticacion normal, pero no variables de laboratorio.

## Datos generados

El API crea un expediente estructurado con:

- `environment=SANDBOX`.
- Laboratorio y acreditacion identificados como ficticios/no acreditados.
- Certificado, fecha y hash SHA-256.
- Muestra, parte analizada, recoleccion y recepcion.
- Metodo, codigo, version y fecha de analisis.
- Metabisulfito con valor, unidad, base, LOD, LOQ e incertidumbre.
- WSSV con resultado, muestra, gen objetivo y metodo qPCR ficticio.

Los valores opcionales enviados por el usuario permiten controlar la demostracion; si se omiten, el servicio usa valores ficticios predeterminados.

## Limites obligatorios

- Nunca se transforma en `SIGNED_WEBHOOK`.
- Nunca se considera laboratorio acreditado.
- Nunca habilita GREEN.
- Nunca debe mezclarse con una inspeccion real.
- Dashboard, mobile, PDF y visor publico deben mostrar `SANDBOX` y `FICTICIO`.
- La evidencia creada es inmutable; usa inspecciones DEMO descartables.

## Prueba recomendada

1. Crea o selecciona un lote DEMO.
2. Registra una inspeccion.
3. Genera el resultado ficticio desde Evidencia.
4. Comprueba ambos analitos en dashboard y mobile.
5. Recalcula el semaforo y confirma que no produce GREEN por el sandbox.
6. Genera un reporte nuevo.
7. Revisa la etiqueta ficticia en PDF y visor publico.
8. Conserva el lote como DEMO o eliminalo segun la politica del entorno.

## Diferencia con el laboratorio real

| Aspecto | Sandbox | Produccion futura |
| --- | --- | --- |
| Endpoint | Autenticado interno | `POST /webhooks/lab-result` publico firmado |
| Firma HMAC | No | Si |
| Acreditacion permitida | Ficticia | Debe coincidir con allowlist |
| Evidencia confiable | No | Si, si todo el expediente valida |
| Puede apoyar GREEN | No | Si, junto con regla aprobada |
| Uso | Demo y QA | Operacion contractual |

Consulta [RAILWAY_REGULATORY_LAB_DEPLOY.md](RAILWAY_REGULATORY_LAB_DEPLOY.md) antes de habilitar el canal real.

## Estado actual

Actualizado el 22 de julio de 2026: el sandbox es el flujo activo para presentaciones y pruebas DEMO. No necesita `LAB_WEBHOOK_SECRET` ni `LAB_ALLOWED_ACCREDITATIONS`; esas variables se reservan exclusivamente para el canal externo firmado de un laboratorio real.
