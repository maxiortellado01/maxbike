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
