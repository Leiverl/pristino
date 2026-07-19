# Gobernanza regulatoria de reglas de mercado

Pristino distingue entre configurar una regla y aprobarla. Editar limites,
fuentes, vigencia, alcance o activacion invalida automaticamente cualquier
aprobacion anterior y supersede reportes afectados.

## Fuentes operativas incluidas

- China: GB 2760-2024, categorias 09.01 y 09.02, 100 mg/kg como residuo de SO2
  para el alcance aplicable de camaron/cangrejo marino.
- Union Europea: Reglamento (CE) 1333/2008, anexo II, categoria 09.1.2. La
  norma tiene niveles de 150, 200 y 300 mg/kg segun unidades por kg. Pristino
  usa 150 mg/kg como umbral conservador hasta modelar el calibre del lote.
- Estados Unidos: guia FDA Seafood HACCP, capitulo 19. El umbral operativo de
  10 ppm controla sulfitos no declarados y no se presenta como un maximo
  universal para camaron correctamente etiquetado.
- Japon: estandar de uso MHLW para camaron, menos de 0.10 g/kg como SO2 en la
  porcion pelada.

`wssvRequired` es una politica conservadora de bioseguridad de Pristino. No se
presenta como un limite alimentario universal impuesto por esos cuatro
mercados.

## Flujo de aprobacion

1. Un administrador revisa version, fuente oficial, fecha y alcance.
2. En el dashboard registra una justificacion de al menos 20 caracteres y usa
   `Aprobar version`.
3. El API acepta solo fuentes HTTPS de autoridades permitidas para el mercado,
   calcula un SHA-256 de la instantanea y guarda revisor, fecha y justificacion.
4. La base exige una revision inmutable coincidente antes de confirmar una
   regla como `APPROVED`.
5. Editar o revocar la regla devuelve semaforos derivados a `YELLOW` y
   supersede reportes vigentes hasta recalcular.

El historial puede consultarse en `GET /market-rules/:market/reviews`. La
aprobacion de Pristino demuestra una revision interna trazable; no sustituye
asesoria juridica, certificados oficiales ni decisiones de la autoridad de
destino.
