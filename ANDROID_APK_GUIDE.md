# Cómo generar el APK de MaxBike para Android (GPS con pantalla bloqueada)

El proyecto ya incluye **Capacitor 8**, la carpeta nativa `android/` configurada, el plugin `@capacitor-community/background-geolocation` y todos los permisos en `AndroidManifest.xml` para seguir midiendo kilómetros, ruta y altitud con la pantalla bloqueada.

## Requisitos en tu PC
- **Node.js 20+**
- **Android Studio** (con Android SDK instalado)

## Pasos para compilar el APK

1. Descargá o cloná el proyecto en tu computadora e instalá las dependencias:
   ```bash
   npm install
   ```

2. Compilá la app web y sincronizala con el proyecto Android:
   ```bash
   npm run cap:sync
   ```

3. Abrí Android Studio o compilá el APK directo desde consola:
   - **Opción A (Android Studio)**:
     ```bash
     npx cap open android
     ```
     Luego en Android Studio: menú **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.

   - **Opción B (Consola Gradle)**:
     En Windows:
     ```bash
     cd android
     gradlew.bat assembleDebug
     ```
     En Linux / macOS:
     ```bash
     cd android
     ./gradlew assembleDebug
     ```
     El archivo generado quedará en `android/app/build/outputs/apk/debug/app-debug.apk`.

## Permisos recomendados en el teléfono
- Al iniciar el primer recorrido en el APK, aceptá **Ubicación todo el tiempo ("Permitir siempre")** y **Notificaciones** (para mostrar el servicio en primer plano mientras el celular está bloqueado).
- En teléfonos Xiaomi, Samsung o Motorola, desactivá la restricción de ahorro de batería para **MaxBike** en Ajustes -> Aplicaciones -> Batería -> Sin restricciones.

## Inicio de sesión nativo con Google en el APK (paso único en Firebase Console)
El APK usa inicio de sesión nativo de Android (`@capgo/capacitor-social-login` + Firebase Auth) y se firma siempre con la misma clave fija (`android/app/maxbike-debug.keystore`) para que cada build de GitHub Actions mantenga exactamente la misma huella SHA-1.

Para que Google Play Services autorice el inicio de sesión en el APK (se hace **una sola vez**):
1. Abrí Firebase Console -> Configuración del proyecto:
   `https://console.firebase.google.com/project/maxbike-779ab/settings/general`
2. En **Tus apps**, tocá **Agregar app -> Android** (si ya existe `app.pedalsur.odometro`, solo abrila y agregá las huellas).
3. Completá:
   - **Nombre del paquete Android**: `app.pedalsur.odometro`
   - **SHA-1**: `3E:4C:59:4E:35:29:B5:F8:49:70:C4:A8:77:E8:F5:EE:41:EF:1E:5C`
   - **SHA-256** (opcional recomendado): `99:1C:43:8D:63:0D:11:58:C8:1D:15:1E:5A:28:89:93:C3:C2:E7:7B:5B:FD:E8:F3:62:AC:3D:1D:05:D1:0D:7C`
4. Guardá los cambios (no hace falta descargar `google-services.json`).
5. Si ya tenías una versión vieja del APK instalada con firma aleatoria, desinstalala antes de instalar el nuevo APK compilado por GitHub Actions.

