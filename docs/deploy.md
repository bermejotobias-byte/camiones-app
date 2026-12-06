# Poner la app a andar fuera de la red local

El backend son dos piezas: **la API** (chica) y **GraphHopper** (el peso). El
geocoder y los tiles ya son servicios públicos, así que no hay nada que hostear
de ese lado.

| Pieza | Tamaño | Memoria |
|---|---|---|
| GraphHopper + grafo del rectángulo de servicio | 46 MB (jar) + 110 MB (grafo) | 674 MB medidos con un procesador |
| API + SQLite | pocos MB | ~100 MB |

El país entero son 337 MB de grafo y 1.073 MB de memoria. El recorte
(`routing/crop-servicio.ps1`, 152 MB de `.pbf` contra 408 MB) va del AMBA a
Misiones, y medido el 04/11/2026 con los topes de la imagen (`-Xmx1g`, un solo
procesador, en un i5-11400H) da:

| Pedido por la API, con alternativas | Tiempo |
|---|---|
| Bernardo de Irigoyen → General Paz, 1.263 km | 7,1 a 8,6 s (6 pedidos) |
| Posadas → General Paz, 987 km | 6,6 s |
| Paso de los Libres → General Paz, 663 km | 4,4 s |
| Retiro → Mataderos, en CABA | 0,3 s |

La importación tarda 19 s en esa máquina y entra en `-Xmx3g`. **Dos procesadores no
aceleran un pedido** (9,2 a 10,6 s contra 9,5 a 11,3 s, medido con el factor de
exploración de fábrica) y suben la memoria a 1.100 MB: un pedido corre en un hilo. Lo que
cuesta en un viaje largo son las alternativas (2,8 s sin ellas), y por eso los viajes que
salen de CABA piden `max_exploration_factor` 1,07 (AD-64). **Falta medirlo en la VM de
verdad**: un vCPU barato puede ser más lento que este; el tope del pedido es de 60 s.

> El recorte usa el **mismo rectángulo** con el que el geocoder acota sus
> resultados. Mantener esa coincidencia garantiza que todo lo que el buscador
> encuentra se puede rutear. Si ampliás uno, ampliá el otro.

---

## Opción 1 · Túnel desde tu máquina (para demostrar ya)

```powershell
./demo-up.ps1                                    # imprime la URL pública
./build-apk.ps1 -ApiUrl <esa URL> -Push          # APK apuntando ahí, e instala
```

`demo-up.ps1` levanta GraphHopper, la API y un túnel de Cloudflare. El teléfono
llega desde cualquier red, con datos móviles o WiFi ajeno.

**Se expone sólo la API.** GraphHopper queda en `localhost`: la app nunca lo
consulta directo, así que no hay motivo para publicarlo.

Para bajar todo: `./demo-down.ps1`.

### Lo que hay que saber

- **Tu máquina tiene que quedar prendida** mientras dure la demo.
- **La URL cambia en cada arranque del túnel**, porque un túnel rápido de
  Cloudflare no pide cuenta ni dominio y a cambio da un nombre al azar. Por eso
  `build-apk.ps1` acepta `-ApiUrl`: reescribe `DefaultBaseUrl` y compila, sin
  editar código a mano. La alternativa sin recompilar es pegar la URL en
  *Configurar servidor* desde el teléfono, pero es larga y molesta de tipear.
- Para una URL fija hace falta un túnel con nombre, que sí pide cuenta de
  Cloudflare y dominio propio. Si vas a repetir la demo, conviene ir directo a la
  opción 2.

### Si la URL no responde desde tu máquina

Pasó durante la puesta a punto: el túnel estaba arriba y el teléfono contestaba
**HTTP 200**, pero desde la notebook el hostname daba "No such host is known".
Los subdominios de `trycloudflare.com` se crean recién al abrir el túnel, y
algunos resolvedores tardan en verlos o directamente no resuelven los nuevos.

`demo-up.ps1` distingue los dos casos: si el hostname resuelve por `1.1.1.1` pero
no por tu DNS, avisa que el túnel está bien y que el teléfono probablemente
llegue igual, en vez de reportar un fallo. Para confirmarlo:

```powershell
adb shell "curl -s -m 20 https://<tu-url>.trycloudflare.com/api/health"
```

**Lo que importa es lo que ve el teléfono, no lo que ve la notebook.**

### Por qué HTTPS no es opcional

Android bloquea el tráfico sin TLS. Hoy hay una excepción en
`Platforms/Android/Resources/xml/network_security_config.xml` para
`192.168.1.60`, que existe **sólo para desarrollo**. El túnel entrega HTTPS de
verdad, así que no hace falta tocar nada — y para distribuir la app en serio hay
que borrar ese archivo junto con el atributo `android:networkSecurityConfig` del
manifest.

---

## Opción 2 · Servidor propio (para que ande sin vos)

Todo lo necesario está en `deploy/`. Tres contenedores: GraphHopper, la API y
Caddy, que consigue y renueva el certificado de Let's Encrypt solo.

> **Sin probar todavía.** La máquina de desarrollo no tiene Docker, así que estos
> archivos se escribieron pero no se ejecutaron. Esperá algún ajuste en el primer
> `docker compose up`.

### 1. La VM

Alcanza con **1 vCPU y 2 GB de RAM**. Sirve el plan más barato de Hetzner
(~4 €/mes), DigitalOcean o Vultr; el *Always Free* de Oracle Cloud lo cubre sin
costo. Distribución: cualquier Debian o Ubuntu reciente.

Abrí los puertos **80 y 443**. El 80 no es opcional: por ahí pasa la validación
del certificado.

### 2. El nombre

Sin dominio propio, [DuckDNS](https://duckdns.org) alcanza y es gratis: entrás
con una cuenta de GitHub o Google, elegís un subdominio y lo apuntás a la IP de
la VM. Queda algo como `micamion.duckdns.org`, y Let's Encrypt emite
certificados para esos dominios sin problema.

### 3. Las imágenes las construye GitHub Actions, no la VM

**La VM no compila nada.** El recorte del mapa pide 6 GB de memoria y la
importación del grafo 3 GB: una máquina gratuita no los tiene. El workflow
`.github/workflows/deploy-backend.yml` hace todo eso en un runner y publica las
dos imágenes en GHCR.

Antes de la primera corrida hay que dejarle dos cosas:

- **`servicio.pmtiles` como asset de un release con el tag `mapa-base-servicio`.** Son
  601 MB a zoom 15, que también entran en la imagen de la API; no se versionan y no se generan en CI. Sin ese archivo la API no sirve
  `/tiles` y el mapa cae al raster de OSM **en silencio**, así que el workflow
  corta si no lo encuentra.
- **`routing/config-truck.yml` commiteado apuntando a `servicio-latest.osm.pbf`.** En
  el árbol de trabajo local apunta al país entero, porque hace falta para levantar
  GraphHopper sin el recorte en disco. El workflow verifica esto y falla claro si
  el cambio local se coló en un commit.

El extract de Geofabrik, Osmosis y el jar de GraphHopper los baja el workflow; no
hay que subir nada por `scp`.

### 4. Levantar

En la VM sólo hacen falta `deploy/` y Docker:

```bash
cd /opt/trucknavigator/deploy
cp .env.ejemplo .env        # completar DOMAIN y la sección Email
docker compose pull
docker compose up -d
```

Arranca en segundos: el grafo ya viene construido adentro de la imagen. Para
actualizar, `docker compose pull && docker compose up -d` después de que termine
el workflow.

> **Cuidado con el firewall de Oracle.** Abrir 80 y 443 en la *security list* de
> la VCN no alcanza: la imagen de Ubuntu de Oracle trae iptables bloqueando todo
> menos el 22 **adentro de la propia máquina**. Sin el 80 abierto de los dos
> lados, Let's Encrypt no puede validar y Caddy no consigue el certificado.

Comprobación:

```bash
curl https://micamion.duckdns.org/api/health
curl https://micamion.duckdns.org/api/pois | head -c 200
```

### 5. Apuntar la app

Cambiá `DefaultBaseUrl` en
`src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs` al dominio nuevo y
corré `./build-apk.ps1`.

### Qué persiste y qué no

`api-data` guarda la base SQLite, así que los camiones que cargue el usuario
sobreviven a un redeploy. Los puntos de interés **no** se guardan ahí en el
sentido de quedar congelados: el seed los vuelve a sembrar desde los datasets
embebidos en cada arranque, y respeta lo que haya cargado el usuario. Ver
[pois.md](pois.md).

---

## Actualizar los datos

| Qué | Cómo |
|---|---|
| Red vial (OSM) | Volver a bajar el extract, correr `crop-servicio.ps1 -Rebuild` y reconstruir la imagen |
| Puntos de interés | `./data/fetch-caba-pois.ps1` y redeploy de la API |
| Perfiles de camión | Se cargan desde la app, no requieren deploy |

---

## Lo que este deploy no resuelve

- **Leer es anónimo a propósito** —el mapa, los lugares y los reportes se ven sin
  cuenta—, pero escribir pide sesión desde que existen las cuentas, y desde el
  29/09/2026 hay **límite de tasa** (ver abajo). Lo que sigue sin resolver es un
  ataque distribuido desde muchas direcciones: eso lo tiene que cortar el proxy.
- **Los tiles siguen saliendo de `tile.openstreetmap.org`**, cuya política de uso
  desaconseja el consumo desde aplicaciones. Ver L-4 en
  [data-sources.md](data-sources.md).
- **Photon sigue siendo la instancia pública de Komoot.** Con varios usuarios
  simultáneos conviene autohospedarlo; se alimenta con el mismo extract que ya
  usamos.
- **Fuera del AMBA no hay ruteo**, por el recorte del grafo. Es deliberado y
  reversible: apuntar `datareader.file` de vuelta a `argentina-latest.osm.pbf`,
  borrar `graph-cache` y ampliar el recorte del geocoder.

## Límite de tasa

Viene **prendido** en `Production` y apagado en `Development`. Son siete canastas
—cuentas, búsqueda, ruteo, reparto, escritura, trivia (60 escrituras por minuto) y lectura— con su propio número, y
se cuentan contra el camionero cuando hay sesión o contra la dirección cuando no.
El porqué de cada número está en **AD-50**; el de lectura salió de medir la app
arrastrando el mapa, no de una corazonada.

Lo único que hay que saber para hostearlo:

- **`RateLimit__TrustForwardedFor` tiene que estar en `true` detrás del proxy**, y
  ya viene así en `docker-compose.yml`. Sin eso, todos los pedidos llegan con la IP
  del contenedor de Caddy y **el primer abusador deja afuera a todos los demás**.
  Al revés también importa: con la API expuesta directo, sin proxy, esto va en
  `false` —que es como viene de fábrica— porque ahí la cabecera la escribe
  cualquiera y alcanzaría para cambiarse de canasta.
- Para mover un número, `RateLimit__ReadPerMinute` y compañía en `deploy/.env`
  (doble guión bajo, como el resto). Un cero **no** apaga el límite: corta el
  arranque con un mensaje claro, porque cero es "nadie pasa". Para apagarlo va
  `RateLimit__Enabled=false`.
- Cuando corta, la respuesta es un `429` con `Retry-After` y el mismo cuerpo
  `application/problem+json` que usa el resto de la API, así que la app muestra el
  motivo sin cambios.
- **El límite vive en la memoria del proceso.** Con una sola VM alcanza; el día que
  haya dos instancias, cada una cuenta la suya y la cuenta tiene que mudarse a un
  Redis.

---

## Mail: obligatorio en producción

Desde que existen las cuentas, el backend **no arranca en `Production` sin SMTP
configurado**. Es deliberado: sin envío de mail el enlace de verificación termina
en el log, y cualquiera que lo lea podría activar cuentas ajenas.

Completá la sección `Email` de `appsettings.json` —o, mejor, pasala por variables
de entorno para no versionar la contraseña—:

```json
"Email": {
  "Host": "smtp.tuproveedor.com",
  "Port": 587,
  "UseStartTls": true,
  "User": "no-responder@tudominio.com",
  "Password": "",
  "FromAddress": "no-responder@tudominio.com",
  "FromName": "Navegador de Transito Pesado"
}
```

Por variables de entorno, con el doble guion bajo como separador:

```bash
Email__Host=smtp.tuproveedor.com
Email__User=no-responder@tudominio.com
Email__Password=la-clave
```

**La contraseña no va al repositorio.** En el `docker-compose.yml` del deploy,
pasala por `environment` desde un archivo `.env` que quede fuera del control de
versiones.

El enlace de verificación se arma con el host desde el que llega el pedido, así
que detrás del túnel o del proxy tiene que llegar el `Host` original —el
`Caddyfile` del repositorio ya reenvía las cabeceras necesarias—. Si el mail llega
con un enlace a `localhost`, el problema está ahí.

## Firebase: los avisos del chat

Las notificaciones del chat (AD-62) van por **Firebase Cloud Messaging**. El
proyecto de Firebase lo crea el usuario con su cuenta —Claude no puede crear
cuentas— y de ahí salen **dos credenciales, y ninguna va al repositorio**
(el `.gitignore` tiene una red por si alguna se copia por error):

| Credencial | Qué es | Dónde va |
|---|---|---|
| `google-services.json` | El cliente: identifica a la app Android ante Firebase | `%LOCALAPPDATA%\TruckNavigator\google-services.json`, junto a la clave de firma |
| La cuenta de servicio (`…-firebase-adminsdk-….json`) | El servidor: con ella la API manda los avisos | En la máquina del servidor, fuera del repo, por `Firebase__CredencialesPath` |

**Registrar la app en Firebase**: paquete `ar.com.trucknavigator.caba`, con la
huella SHA-256 que imprime `build-apk.ps1` al terminar (la de la clave de
firma estable, AD-35).

### El cliente, en el APK

El csproj de Mobile incluye `google-services.json` **sólo si existe** en
`%LOCALAPPDATA%\TruckNavigator\`. Sin él el APK compila y la app anda igual,
**sin avisos**: no hay token, y `adb logcat -s Cascara` dice
`avisos: sin firebase`. `build-apk.ps1` avisa al compilar si falta. No hace
falta tocar nada más: con el archivo en su lugar, el próximo
`.\build-apk.ps1` lo mete.

### El servidor

Sin credenciales **no se manda nada y el aviso va al log** de la API, como el
mail en desarrollo (AD-17). En `Production` **el arranque corta** si falta
`Firebase:CredencialesPath`, como con el SMTP: sin la cuenta de servicio el
teléfono nunca se entera de un mensaje con la app cerrada, y nadie lo descubre
hasta que alguien no contesta.

```bash
Firebase__CredencialesPath=/secretos/firebase.json
```

En el `docker-compose.yml` del deploy eso es **un archivo montado de sólo
lectura** y la variable en `deploy/.env`. Por ejemplo, con la cuenta de servicio
copiada a `deploy/firebase.json` (ignorado por git):

```yaml
  api:
    volumes:
      - api-data:/data
      - ./firebase.json:/secretos/firebase.json:ro
```

> **Ojo al actualizar un servidor que ya anda**: la API de esta versión **no
> arranca en Production** hasta que tenga la cuenta de servicio. El
> `docker-compose.yml` del repo todavía no monta el archivo: hay que sumarlo al
> desplegar, después de crear el proyecto de Firebase.

Un token que FCM da por inválido (la app desinstalada) se borra solo de la
base. Los avisos llevan **sólo ids** —la charla, el número del mensaje y el
tipo—: el texto, el alias o una ubicación nunca pasan por Google.
