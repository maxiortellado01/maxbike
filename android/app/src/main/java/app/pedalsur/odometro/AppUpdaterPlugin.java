package app.pedalsur.odometro;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String DEFAULT_MANIFEST_URL =
        "https://github.com/maxiortellado01/maxbike/releases/download/apk-latest/version.json";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final AtomicBoolean cancelled = new AtomicBoolean(false);

    private File getUpdatesDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private File getDownloadedApkFile() {
        return new File(getUpdatesDir(), "MaxBike-update.apk");
    }

    @SuppressWarnings("deprecation")
    private long getInstalledVersionCode() {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = pm.getPackageInfo(getContext().getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return info.getLongVersionCode();
            }
            return info.versionCode;
        } catch (Exception ex) {
            return 1L;
        }
    }

    private String getInstalledVersionName() {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = pm.getPackageInfo(getContext().getPackageName(), 0);
            return info.versionName != null ? info.versionName : "1.0";
        } catch (Exception ex) {
            return "1.0";
        }
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private HttpURLConnection openUrlFollowingRedirects(String rawUrl) throws IOException {
        String currentUrl = rawUrl;
        for (int hops = 0; hops < 8; hops++) {
            URL url = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "MaxBike-Android-Updater");
            conn.setRequestProperty("Cache-Control", "no-cache");
            conn.setUseCaches(false);
            conn.connect();

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Redirección sin destino.");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Demasiadas redirecciones al conectar con GitHub.");
    }

    private void launchApkInstaller(File apkFile) {
        String authority = getContext().getPackageName() + ".fileprovider";
        Uri contentUri = FileProvider.getUriForFile(getContext(), authority, apkFile);

        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        getActivity().runOnUiThread(() -> getActivity().startActivity(intent));
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("versionCode", getInstalledVersionCode());
        ret.put("versionName", getInstalledVersionName());
        ret.put("packageName", getContext().getPackageName());
        ret.put("canRequestPackageInstalls", canInstallPackages());
        call.resolve(ret);
    }

    @PluginMethod
    public void checkUpdate(PluginCall call) {
        String baseUrl = call.getString("manifestUrl", DEFAULT_MANIFEST_URL);
        if (baseUrl == null || baseUrl.trim().isEmpty()) {
            baseUrl = DEFAULT_MANIFEST_URL;
        }
        final String requestUrl = baseUrl + (baseUrl.contains("?") ? "&" : "?") + "t=" + System.currentTimeMillis();

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openUrlFollowingRedirects(requestUrl);
                int status = conn.getResponseCode();
                if (status == HttpURLConnection.HTTP_NOT_FOUND) {
                    JSObject ret = new JSObject();
                    ret.put("currentVersionCode", getInstalledVersionCode());
                    ret.put("currentVersionName", getInstalledVersionName());
                    ret.put("updateAvailable", false);
                    ret.put("releaseReady", false);
                    ret.put("canRequestPackageInstalls", canInstallPackages());
                    call.resolve(ret);
                    return;
                }
                if (status < 200 || status >= 300) {
                    call.reject("GitHub devolvió código " + status + " al consultar actualizaciones.");
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (
                    BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                    )
                ) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }

                JSONObject json = new JSONObject(sb.toString());
                long latestCode = json.optLong("versionCode", 0L);
                String latestName = json.optString("versionName", "");
                String notes = json.optString("notes", "");
                String publishedAt = json.optString("publishedAt", "");
                String apkUrl = json.optString("apkUrl", "");
                String commitSha = json.optString("commitSha", "");

                long currentCode = getInstalledVersionCode();
                String currentName = getInstalledVersionName();

                JSObject ret = new JSObject();
                ret.put("currentVersionCode", currentCode);
                ret.put("currentVersionName", currentName);
                ret.put("latestVersionCode", latestCode);
                ret.put("latestVersionName", latestName);
                ret.put("notes", notes);
                ret.put("publishedAt", publishedAt);
                ret.put("apkUrl", apkUrl);
                ret.put("commitSha", commitSha);
                ret.put("releaseReady", true);
                ret.put("updateAvailable", latestCode > currentCode && !apkUrl.isEmpty());
                ret.put("canRequestPackageInstalls", canInstallPackages());
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("No se pudo verificar si hay actualizaciones: " + ex.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String apkUrl = call.getString("apkUrl", "");
        if (apkUrl == null || apkUrl.trim().isEmpty()) {
            call.reject("Falta la URL de descarga del APK.");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("Ya hay una descarga de actualización en curso.");
            return;
        }

        cancelled.set(false);
        final String targetUrl = apkUrl.trim();

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File outFile = getDownloadedApkFile();
            File tmpFile = new File(getUpdatesDir(), "MaxBike-update.apk.part");

            try {
                if (tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }

                conn = openUrlFollowingRedirects(targetUrl);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("No se pudo descargar el APK (HTTP " + status + ").");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0L;
                long lastEmit = 0L;

                try (
                    InputStream in = conn.getInputStream();
                    FileOutputStream fos = new FileOutputStream(tmpFile)
                ) {
                    byte[] buf = new byte[32768];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelled.get()) {
                            break;
                        }
                        fos.write(buf, 0, read);
                        downloadedBytes += read;

                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120) {
                            lastEmit = now;
                            emitProgress("downloading", downloadedBytes, totalBytes);
                        }
                    }
                    fos.flush();
                }

                if (cancelled.get()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                    emitProgress("cancelled", downloadedBytes, totalBytes);
                    JSObject ret = new JSObject();
                    ret.put("cancelled", true);
                    ret.put("downloaded", false);
                    ret.put("launchedInstaller", false);
                    ret.put("needsInstallPermission", false);
                    call.resolve(ret);
                    return;
                }

                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                if (!tmpFile.renameTo(outFile)) {
                    throw new IOException("No se pudo guardar el archivo APK descargado.");
                }

                emitProgress("completed", downloadedBytes, totalBytes > 0 ? totalBytes : downloadedBytes);

                boolean allowed = canInstallPackages();
                if (!allowed) {
                    JSObject ret = new JSObject();
                    ret.put("cancelled", false);
                    ret.put("downloaded", true);
                    ret.put("launchedInstaller", false);
                    ret.put("needsInstallPermission", true);
                    call.resolve(ret);
                    return;
                }

                launchApkInstaller(outFile);
                JSObject ret = new JSObject();
                ret.put("cancelled", false);
                ret.put("downloaded", true);
                ret.put("launchedInstaller", true);
                ret.put("needsInstallPermission", false);
                call.resolve(ret);
            } catch (Exception ex) {
                //noinspection ResultOfMethodCallIgnored
                tmpFile.delete();
                emitProgress("error", 0L, -1L);
                call.reject("Error descargando actualización: " + ex.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        File apkFile = getDownloadedApkFile();
        if (!apkFile.exists() || apkFile.length() == 0) {
            call.reject("Todavía no se descargó ninguna actualización.");
            return;
        }
        if (!canInstallPackages()) {
            JSObject ret = new JSObject();
            ret.put("launchedInstaller", false);
            ret.put("needsInstallPermission", true);
            call.resolve(ret);
            return;
        }
        try {
            launchApkInstaller(apkFile);
            JSObject ret = new JSObject();
            ret.put("launchedInstaller", true);
            ret.put("needsInstallPermission", false);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("No se pudo abrir el instalador de Android: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().runOnUiThread(() -> getActivity().startActivity(intent));
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("No se pudo abrir la pantalla de permisos: " + ex.getMessage());
        }
    }

    private void emitProgress(String status, long downloaded, long total) {
        int percent = 0;
        if (total > 0) {
            percent = (int) Math.min(100, Math.round((downloaded * 100.0) / total));
        }
        JSObject ev = new JSObject();
        ev.put("status", status);
        ev.put("bytesDownloaded", downloaded);
        ev.put("totalBytes", total);
        ev.put("percent", percent);
        notifyListeners("updateDownloadProgress", ev);
    }
}
