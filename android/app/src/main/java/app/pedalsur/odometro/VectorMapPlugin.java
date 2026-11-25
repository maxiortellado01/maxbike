package app.pedalsur.odometro;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "VectorMap")
public class VectorMapPlugin extends Plugin {

    private final Object rafLock = new Object();
    private final Map<String, RandomAccessFile> openFiles = new HashMap<>();
    private final AtomicBoolean downloadCancelled = new AtomicBoolean(false);
    private volatile boolean downloadInProgress = false;

    private File getMapsDir() {
        File dir = new File(getContext().getFilesDir(), "maps");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeName(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "argentina.pmtiles";
        }
        return new File(raw.trim()).getName();
    }

    private void closeRaf(String safeName) {
        synchronized (rafLock) {
            RandomAccessFile raf = openFiles.remove(safeName);
            if (raf != null) {
                try {
                    raf.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (rafLock) {
            for (RandomAccessFile raf : openFiles.values()) {
                try {
                    raf.close();
                } catch (IOException ignored) {
                }
            }
            openFiles.clear();
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getMapStatus(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "argentina.pmtiles"));
        File dir = getMapsDir();
        File target = new File(dir, safeName);
        File part = new File(dir, safeName + ".part");

        JSObject ret = new JSObject();
        ret.put("fileName", safeName);
        ret.put("exists", target.exists() && target.length() > 0);
        ret.put("sizeBytes", target.exists() ? target.length() : 0L);
        ret.put("modifiedAt", target.exists() ? target.lastModified() : 0L);
        ret.put("partialBytes", part.exists() ? part.length() : 0L);
        ret.put("downloading", downloadInProgress);
        call.resolve(ret);
    }

    @PluginMethod
    public void deleteMap(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "argentina.pmtiles"));
        closeRaf(safeName);
        File dir = getMapsDir();
        File target = new File(dir, safeName);
        File part = new File(dir, safeName + ".part");
        boolean deleted = false;
        if (target.exists()) {
            deleted = target.delete();
        }
        if (part.exists()) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
        }
        JSObject ret = new JSObject();
        ret.put("deleted", deleted);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        downloadCancelled.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadMap(PluginCall call) {
        final String urlStr = call.getString("url");
        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("Falta la URL de descarga del mapa.");
            return;
        }
        if (downloadInProgress) {
            call.reject("Ya hay una descarga de mapa vectorial en curso.");
            return;
        }

        final String safeName = sanitizeName(call.getString("fileName", "argentina.pmtiles"));
        downloadCancelled.set(false);
        downloadInProgress = true;

        Thread worker = new Thread(() -> {
            HttpURLConnection conn = null;
            InputStream in = null;
            FileOutputStream out = null;
            try {
                closeRaf(safeName);
                File dir = getMapsDir();
                File targetFile = new File(dir, safeName);
                File partFile = new File(dir, safeName + ".part");
                long existingBytes = partFile.exists() ? partFile.length() : 0L;

                String currentUrl = urlStr.trim();
                int redirects = 0;
                int statusCode = 0;

                while (redirects < 8) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "MaxBike-Android/1.0");
                    if (existingBytes > 0) {
                        conn.setRequestProperty("Range", "bytes=" + existingBytes + "-");
                    }
                    conn.connect();
                    statusCode = conn.getResponseCode();

                    if (
                        statusCode == HttpURLConnection.HTTP_MOVED_PERM ||
                        statusCode == HttpURLConnection.HTTP_MOVED_TEMP ||
                        statusCode == HttpURLConnection.HTTP_SEE_OTHER ||
                        statusCode == 307 ||
                        statusCode == 308
                    ) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            throw new IOException("Redirección sin destino válido.");
                        }
                        currentUrl = new URL(url, location).toString();
                        redirects++;
                        continue;
                    }
                    break;
                }

                // 416 Range Not Satisfiable usually means .part is already invalid/complete -> restart cleanly
                if (statusCode == 416 && existingBytes > 0) {
                    conn.disconnect();
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                    existingBytes = 0L;
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "MaxBike-Android/1.0");
                    conn.connect();
                    statusCode = conn.getResponseCode();
                }

                if (statusCode < 200 || statusCode >= 300) {
                    throw new IOException("Error HTTP " + statusCode + " al descargar el mapa.");
                }

                boolean append = (statusCode == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0);
                if (!append && partFile.exists()) {
                    existingBytes = 0L;
                }

                long contentLength = conn.getContentLengthLong();
                long totalBytes = contentLength > 0 ? existingBytes + contentLength : -1L;

                in = new BufferedInputStream(conn.getInputStream(), 65536);
                out = new FileOutputStream(partFile, append);

                byte[] buffer = new byte[65536];
                long downloaded = existingBytes;
                long lastEmitMs = 0L;
                int read;

                while ((read = in.read(buffer)) != -1) {
                    if (downloadCancelled.get()) {
                        out.flush();
                        emitProgress("cancelled", safeName, downloaded, totalBytes);
                        JSObject cancelRes = new JSObject();
                        cancelRes.put("cancelled", true);
                        cancelRes.put("bytesDownloaded", downloaded);
                        call.resolve(cancelRes);
                        return;
                    }
                    out.write(buffer, 0, read);
                    downloaded += read;

                    long now = System.currentTimeMillis();
                    if (now - lastEmitMs >= 250) {
                        lastEmitMs = now;
                        emitProgress("downloading", safeName, downloaded, totalBytes);
                    }
                }

                out.flush();
                out.close();
                out = null;
                in.close();
                in = null;

                if (targetFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetFile.delete();
                }
                if (!partFile.renameTo(targetFile)) {
                    throw new IOException("No se pudo finalizar el archivo del mapa.");
                }

                emitProgress("completed", safeName, targetFile.length(), targetFile.length());
                JSObject res = new JSObject();
                res.put("cancelled", false);
                res.put("fileName", safeName);
                res.put("sizeBytes", targetFile.length());
                call.resolve(res);
            } catch (Exception ex) {
                emitProgress("error", safeName, 0L, -1L);
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Error descargando mapa.");
            } finally {
                downloadInProgress = false;
                if (out != null) {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
                if (in != null) {
                    try {
                        in.close();
                    } catch (IOException ignored) {
                    }
                }
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }, "MaxBikeMapDownloader");
        worker.setDaemon(true);
        worker.start();
    }

    private void emitProgress(String status, String fileName, long bytesDownloaded, long totalBytes) {
        JSObject data = new JSObject();
        data.put("status", status);
        data.put("fileName", fileName);
        data.put("bytesDownloaded", bytesDownloaded);
        data.put("totalBytes", totalBytes);
        int pct = totalBytes > 0 ? (int) Math.min(100, Math.round((bytesDownloaded * 100.0) / totalBytes)) : 0;
        data.put("percent", pct);
        notifyListeners("downloadProgress", data);
    }

    @PluginMethod
    public void readRange(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "argentina.pmtiles"));
        long offset = call.getData().optLong("offset", 0L);
        int length = call.getData().optInt("length", 0);

        if (offset < 0 || length <= 0 || length > 32 * 1024 * 1024) {
            call.reject("Rango de lectura inválido.");
            return;
        }

        try {
            byte[] buf = new byte[length];
            int totalRead = 0;

            synchronized (rafLock) {
                RandomAccessFile raf = openFiles.get(safeName);
                if (raf == null) {
                    File file = new File(getMapsDir(), safeName);
                    if (!file.exists()) {
                        call.reject("Archivo de mapa no encontrado: " + safeName);
                        return;
                    }
                    raf = new RandomAccessFile(file, "r");
                    openFiles.put(safeName, raf);
                }

                long fileLen = raf.length();
                if (offset >= fileLen) {
                    JSObject empty = new JSObject();
                    empty.put("dataBase64", "");
                    empty.put("bytesRead", 0);
                    call.resolve(empty);
                    return;
                }

                int maxToRead = (int) Math.min(length, fileLen - offset);
                raf.seek(offset);
                while (totalRead < maxToRead) {
                    int n = raf.read(buf, totalRead, maxToRead - totalRead);
                    if (n < 0) break;
                    totalRead += n;
                }
            }

            String encoded = Base64.encodeToString(buf, 0, totalRead, Base64.NO_WRAP);
            JSObject ret = new JSObject();
            ret.put("dataBase64", encoded);
            ret.put("bytesRead", totalRead);
            call.resolve(ret);
        } catch (IOException ex) {
            closeRaf(safeName);
            call.reject("Error leyendo mosaico vectorial: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "argentina.pmtiles"));
        String dataBase64 = call.getString("dataBase64", "");
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));
        boolean finalize = Boolean.TRUE.equals(call.getBoolean("finalize", false));

        try {
            if (!append) {
                closeRaf(safeName);
            }
            File dir = getMapsDir();
            File partFile = new File(dir, safeName + ".part");
            File targetFile = new File(dir, safeName);

            byte[] bytes = Base64.decode(dataBase64, Base64.DEFAULT);
            try (FileOutputStream fos = new FileOutputStream(partFile, append)) {
                fos.write(bytes);
            }

            long sizeBytes = partFile.length();
            if (finalize) {
                closeRaf(safeName);
                if (targetFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetFile.delete();
                }
                if (!partFile.renameTo(targetFile)) {
                    throw new IOException("No se pudo guardar el archivo importado.");
                }
                sizeBytes = targetFile.length();
            }

            JSObject ret = new JSObject();
            ret.put("sizeBytes", sizeBytes);
            ret.put("finalized", finalize);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Error escribiendo archivo .pmtiles: " + ex.getMessage());
        }
    }
}
