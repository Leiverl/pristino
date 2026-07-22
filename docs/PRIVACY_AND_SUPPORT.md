# Privacidad, soporte y retencion

## Datos tratados

Pristino puede tratar datos de usuarios, empresa, lotes, fotos de evidencia, hallazgos, registros sanitarios de personal, resultados de laboratorio y reportes. Los datos del sandbox deben seguir marcados como ficticios y no deben mezclarse con evidencia real.

## Controles minimos

- Acceso por cuenta, sesion revocable, rol y empresa.
- Objetos de evidencia en almacenamiento privado; entregar solo URLs firmadas de corta duracion.
- Minimo privilegio: `IMPORTER` consulta, `SUPERVISOR` opera su empresa y `ADMIN` administra el alcance global.
- No registrar secretos, contrasenas, JWT, llaves de laboratorio ni URLs firmadas en tickets o capturas.
- Revisar usuarios y sesiones activas al menos una vez al mes.

## Retencion y solicitudes

Antes del piloto, definir por contrato: responsable del tratamiento, pais de alojamiento, plazo de retencion por tipo de dato, exportacion, correccion, eliminacion y tratamiento de evidencia legalmente retenida. Una solicitud de eliminacion no debe modificar un reporte inmutable; se resuelve con una politica aprobada, supersesion cuando aplique y registro de la decision.

## Soporte

Cada ticket debe incluir: fecha/hora, ambiente, usuario afectado, empresa, dispositivo o navegador, lote sin datos sensibles innecesarios, pasos de reproduccion, conectividad, captura de error y nivel de impacto. Prioridad sugerida: P1 disponibilidad o posible fuga; P2 operacion bloqueada; P3 defecto sin bloqueo; P4 consulta o mejora.
