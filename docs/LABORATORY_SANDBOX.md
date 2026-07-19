# Laboratorio sandbox

El sandbox interno reproduce un expediente de laboratorio completo con
identificacion ficticia, muestras, metodos, cronologia, limites analiticos,
hash SHA-256 del certificado y trazabilidad inmutable.

No requiere variables, secretos ni servicios externos. Un usuario `ADMIN` o
`SUPERVISOR` abre **Evidencia** en el dashboard y pulsa **Generar resultado
ficticio** sobre una inspeccion sin evidencia estructurada.

El API autentica al usuario, verifica que pueda acceder a la empresa de la
inspeccion y genera valores ficticios realistas para metabisulfito y WSSV. La
evidencia queda almacenada con `environment=SANDBOX` y referencias que indican
expresamente que no esta acreditada.

Aunque el expediente sea tecnicamente completo, nunca se considera evidencia
analitica productiva, no puede habilitar GREEN y se muestra como **SANDBOX
FICTICIO - no certificable** en dashboard, mobile, reportes y visor publico.
La evidencia es inmutable; una inspeccion usada para simulacion debe tratarse
como descartable.

## Integracion productiva futura

El laboratorio real usara `POST /webhooks/lab-result`, firma HMAC sobre los
bytes exactos de `<timestamp>.<nonce>.<raw-json-body>` y presentara una
acreditacion incluida en `LAB_ALLOWED_ACCREDITATIONS`. Hasta configurar
`LAB_WEBHOOK_SECRET` y la lista de acreditaciones, ese canal permanece cerrado
sin impedir el arranque ni el uso del sandbox interno.
