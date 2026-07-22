# Gobernanza regulatoria de reglas de mercado

Pristino separa configuracion, revision y aprobacion. Una regla precargada es un **candidato operativo no aprobado** hasta que un administrador competente ateste una revision de la version y las fuentes aplicables al producto concreto.

## Defaults configurados

| Mercado | Umbral interno actual | Fuente candidata | Interpretacion del sistema |
| --- | ---: | --- | --- |
| China | 100 ppm como SO2 | [GB 2760-2024, NHC](https://www.nhc.gov.cn/sps/c100088/202403/bda120e678df4a49a8beb90852559d7c.shtml) | Categoria declarada en el seed; requiere verificar producto, parte y vigencia |
| Union Europea | 150 ppm como SO2 | [Reglamento (CE) 1333/2008, EUR-Lex](https://eur-lex.europa.eu/eli/reg/2008/1333) | Compuerta conservadora; la norma distingue 150/200/300 mg/kg por unidades por kg |
| Estados Unidos | 10 ppm | [FDA Seafood HACCP, capitulo 19](https://www.fda.gov/food/seafood-guidance-documents-regulatory-information/fish-and-fishery-products-hazards-and-controls) | Compuerta para sulfitos no declarados; no es un maximo universal de producto correctamente etiquetado |
| Japon | 100 ppm como SO2 | [MHLW Notification No. 370](https://www.mhlw.go.jp/stf/newpage_37701.html) | Referencia a porcion pelada; traduccion y version aplicable deben revisarse |

Los valores de la tabla describen la configuracion del repositorio, no una opinion juridica. Antes de aprobar, verifica la ultima version consolidada, especie, presentacion, calibre, parte analizada, unidad, base, metodo y fecha efectiva.

`wssvRequired=true` es una politica conservadora interna. La [WOAH](https://www.woah.org/en/disease/white-spot-disease/) remite a su Codigo y Manual Acuatico para comercio y diagnostico; Pristino no presenta WSSV como un limite alimentario universal de los cuatro mercados.

## Estados

| Estado | Significado |
| --- | --- |
| `UNAPPROVED` | No puede sostener GREEN |
| `APPROVED` | Existe revision inmutable coincidente con la regla actual |
| `INVALIDATED` | Una edicion material dejo obsoleta la revision anterior |
| `REVOKED` | Un administrador retiro explicitamente la aprobacion |

## Flujo de aprobacion

1. Verificar la fuente primaria y la version vigente.
2. Confirmar que la regla corresponde al producto y base analitica.
3. Registrar las fuentes HTTPS. El API limita hosts por mercado:
   - China: `nhc.gov.cn`.
   - Union Europea: `eur-lex.europa.eu`.
   - Estados Unidos: `fda.gov` y `ecfr.gov`.
   - Japon: `mhlw.go.jp`.
   - Evidencia WSSV compartida: `woah.org`.
4. Escribir una justificacion de al menos 20 caracteres.
5. Confirmar la atestacion exacta `I_CONFIRM_AUTHORITATIVE_REGULATORY_REVIEW`.
6. El API normaliza fuentes, congela la instantanea y calcula SHA-256.
7. La base conserva revisor, decision, fecha, justificacion y snapshot inmutables.
8. La aprobacion caduca a los 365 dias. Al vencer, Pristino mantiene el historial pero vuelve a tratar la regla como no apta para sostener `GREEN` hasta una nueva revision.

## Invalidacion y revocacion

Editar limite, WSSV, version, fuente, vigencia, notas relevantes o activacion invalida la aprobacion. La revocacion requiere justificacion. Ambos casos fuerzan una nueva evaluacion y superseden reportes que ya no representan la evidencia/regla vigente.

No edites ni borres `MarketRuleReview` para cambiar el historial.

## Condiciones para GREEN

GREEN solo es posible cuando:

- La regla esta activa, `APPROVED`, no esta vencida y coincide con su snapshot aprobado.
- Existe evidencia confiable para los analitos requeridos.
- WSSV no es adverso cuando la politica lo exige.
- Metabisulfito esta dentro del umbral configurado.
- La evidencia no es sandbox, manual no verificada ni modelo no validado.

La ausencia de evidencia, regla no aprobada o confianza insuficiente produce YELLOW. Una evidencia adversa puede producir RED aunque su procedencia sea de cribado, como medida conservadora.

## Checklist de revision

- Fuente primaria accesible y archivada segun politica interna.
- Version consolidada y fecha efectiva verificadas.
- Producto, especie, presentacion y calibre cubiertos.
- Parte de muestra y base de concentracion compatibles.
- Unidades convertidas de forma documentada.
- Requisitos de etiquetado diferenciados de limites maximos.
- Politica WSSV justificada por bioseguridad/comercio aplicable.
- Revisor competente, justificacion y caducidad definidas.

La aprobacion de Pristino demuestra trazabilidad de una revision interna. No sustituye asesoria juridica, certificado sanitario, resultado de laboratorio ni decision de la autoridad de destino.
