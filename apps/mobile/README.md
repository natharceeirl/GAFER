# GAFER Mobile — Aplicación de Campo (Android)

Aplicación móvil offline-first para técnicos operadores de GAFER Saneamiento Ambiental E.I.R.L. Desarrollada con **React Native** y **Expo (SDK 57)** sobre la Nueva Arquitectura.

---

## Arquitectura

- **Feature-Sliced Design (FSD):** Capas de `features/` (`auth`, `agenda`, `operaciones`) y `shared/` (`api`, `storage`, `ui`).
- **Contratos compartidos:** Consume esquemas Zod directamente desde `@gafer/contracts`.
- **Offline-First & Outbox:** Toda operación en campo se persiste localmente y se encola en `OutboxQueue` con `operation_id` único para sincronización idempotente con el backend.
- **Manejo de estado:** Zustand (`useAuthStore`, `useAgendaStore`, `useBorradorStore`) para sesiones y borradores locales.

---

## Usuarios de ejemplo para pruebas locales

El repositorio **no guarda ninguna contraseña**. Los usuarios los crea el seed de datos de ejemplo (`pnpm db:seed:demo`, ver el README de la raíz), que genera una clave **aleatoria** para cada uno y la imprime **una sola vez** en la consola (o, si defines `GAFER_SEED_CLAVE`, usa esa misma clave legible para todos). Cópiala en ese momento; si la pierdes, regenérala con `pnpm db:seed:demo --regenerar-claves`.

| Usuario | Rol / Cargo | Dónde puede ingresar |
| :--- | :--- | :--- |
| `tecnico1`, `tecnico2`, `tecnico3` | TECNICO_OPERADOR | Solo la app móvil (`cliente: 'mobile'`) |
| `supervisor` | SUPERVISOR | Web y app móvil |
| `admin` | ADMINISTRADOR | Web y app móvil |

Los nombres de usuario no distinguen mayúsculas, pero las claves sí.

> [!NOTE]
> Según la Decisión C10 / Spec §16, el rol `TECNICO_OPERADOR` solo tiene acceso autorizado a través de la app móvil; la web rechaza el inicio de sesión con 403 Forbidden.

---

## Cómo ejecutar en desarrollo

### Requisitos previos
1. **Node.js** y **pnpm**.
2. **Java JDK 17** (si compilas con Android Studio).
3. Backend levantado: `pnpm --filter @gafer/api start:dev`.

### 1. Iniciar servidor de desarrollo (Metro)
Desde la raíz del monorepo:
```bash
pnpm --filter @gafer/mobile start
```

### 2. Configurar la URL de la API (obligatorio)
La app **no trae ninguna URL escrita en el código**. La toma de `EXPO_PUBLIC_API_URL`, que Expo inserta al empaquetar:

| Dónde corre | De dónde sale la URL | Reglas |
| :--- | :--- | :--- |
| Desarrollo (Metro / Expo Go / dev client) | `apps/mobile/.env` (copiar de `.env.example`; no se versiona) | Se acepta `http://` |
| APK de preview, APK de entrega y AAB de producción (EAS) | Variable del entorno EAS del perfil (`preview` o `production`), en el proyecto de Expo | Solo `https://` y nunca el dominio de ejemplo |

Ejemplo de `apps/mobile/.env`:
```bash
# Teléfono físico en la misma Wi-Fi: IP de tu PC en la red local
EXPO_PUBLIC_API_URL=http://192.168.1.50:3000
# Emulador de Android Studio: la PC se ve como 10.0.2.2
# EXPO_PUBLIC_API_URL=http://10.0.2.2:3000
```
Después de cambiar el `.env`, reinicia Metro con caché limpia: `cd apps/mobile && npx expo start --clear`.

Si la URL falta, no es válida, es `http://` en un build release o sigue siendo el dominio de ejemplo, la app muestra la pantalla **"La aplicación no tiene servidor configurado"** con el motivo, y no deja iniciar sesión.

### 3. Probar en un celular físico con Expo Go
1. Instala **Expo Go** desde Google Play Store.
2. Conecta tu teléfono a la misma red Wi-Fi de tu computadora y configura el `.env` como arriba.
3. Escanea el código QR que muestra la terminal en Expo Go.

> [!NOTE]
> Skia, Reanimated y otros módulos nativos pueden no coincidir con la versión de Expo Go. Para probar con fidelidad usa el **dev client** (perfil `development`) o el APK de preview.

### 4. Probar en Emulador de Android Studio
1. Abre tu AVD (Android Virtual Device) desde Android Studio.
2. Usa `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` en el `.env`.
3. Presiona la tecla `a` en la terminal de Metro.

---

## Generar el APK para pruebas (EAS Build)

Perfiles definidos en `eas.json`:

| Perfil | Resultado | Uso |
| :--- | :--- | :--- |
| `development` | APK con dev client (se conecta a Metro) | Desarrollo con módulos nativos reales |
| `preview` | APK release, distribución interna, valores de demostración | Pruebas y demostraciones |
| `entrega` | **APK release con los valores de producción** | **Instalar la app en los teléfonos de los técnicos** |
| `production` | AAB release (no se instala directamente) | Publicar en Google Play |

`entrega` hereda todo de `production` (entorno EAS `production` y sus variables) y solo cambia el formato a APK. Todos los
perfiles usan el mismo paquete (`pe.gafer.campo`) y la misma clave de firma de la cuenta de Expo dueña del proyecto.

La versión visible es `expo.version` y el número interno es `expo.android.versionCode` en `app.json` (`appVersionSource: local`). **Incrementa `versionCode` en cada APK/AAB que entregues**; Android no instala encima una versión con el mismo número o menor.

### Primera vez (una sola vez por proyecto)
```bash
npm install -g eas-cli
cd apps/mobile
eas login          # cuenta de Expo de la empresa
eas init           # crea el proyecto en Expo y agrega extra.eas.projectId en app.json (hay que commitearlo)
```

### Antes de cada build
1. En el proyecto de Expo, **Environment variables**, define `EXPO_PUBLIC_API_URL` (visibilidad *Plain text*) con el dominio HTTPS real de la API, sin `/api`: en el entorno `production` para `entrega` y `production`, y en `preview` para `preview`. Compruébalo con `eas env:list --environment production`. Sin ella, la app instalada muestra la pantalla de servidor no configurado.
2. Sube `versionCode` en `app.json`.

### Compilar
```bash
cd apps/mobile
eas build -p android --profile entrega      # APK para los técnicos; o: pnpm --filter @gafer/mobile build:entrega
eas build -p android --profile preview      # APK de pruebas; o: pnpm --filter @gafer/mobile build:apk
```
EAS sube el monorepo completo, instala con pnpm desde la raíz y ejecuta el script `eas-build-post-install` de `apps/mobile/package.json`, que compila `@gafer/contracts` (la app importa su `dist/`, que no se versiona). La primera vez EAS ofrece generar el keystore de firma: acéptalo y **no lo pierdas** (queda guardado en la cuenta de Expo).

Al terminar, EAS muestra un enlace y un código QR para descargar el `.apk`.

### Alternativa: build local (sin cuenta de EAS)
Requiere Android SDK y JDK 17.
```bash
pnpm --filter @gafer/contracts build
cd apps/mobile
npx expo prebuild --platform android --clean     # genera android/ (no se versiona)
cd android
EXPO_PUBLIC_API_URL=https://api.dominio-real.pe ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```
Este APK queda firmado con la clave de depuración: sirve para pruebas internas, no para Google Play.

### Instalar en el teléfono
- **Con enlace de EAS:** abre el enlace o escanea el QR desde el teléfono, descarga el `.apk` y ábrelo. Android pedirá permitir "Instalar apps desconocidas" para el navegador o el gestor de archivos.
- **Con cable (adb):** activa la depuración USB y ejecuta `adb install -r app-release.apk`.
- Si aparece "La app no se instaló", desinstala primero la versión anterior (por ejemplo, una firmada con otra clave) o sube el `versionCode`.

### Lista de verificación en un teléfono real
- [ ] La app abre con el ícono y la pantalla de inicio de GAFER, sin la pantalla de servidor no configurado.
- [ ] Inicio de sesión con un técnico contra la API HTTPS.
- [ ] Agenda del día y apertura de un servicio.
- [ ] **Mapa murino (Skia/Reanimated):** el plano carga, el zoom y el desplazamiento son fluidos, se pueden colocar y mover estaciones, y los colores de ícono y aura coinciden con lo registrado.
- [ ] **Fotos:** la cámara pide permiso con el texto en español, la foto sale con la **marca de agua** legible y también funciona elegir desde la galería.
- [ ] **Firmas:** el trazo se dibuja sin cortes, se puede borrar y queda guardado en el informe.
- [ ] **Sin conexión:** con modo avión, registrar un servicio completo (fotos, firmas, estaciones); cerrar y volver a abrir la app sin perder datos; al volver la señal, se sincroniza solo y el informe aparece en la web.
- [ ] Enviar la app a segundo plano o recibir una llamada a mitad de un formulario no pierde lo registrado.

---

## Tests
Para correr los tests unitarios de la app móvil:
```bash
pnpm --filter @gafer/mobile test
```
Para verificación de tipos TypeScript:
```bash
pnpm --filter @gafer/mobile typecheck
```
