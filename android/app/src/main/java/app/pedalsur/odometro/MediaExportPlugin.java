package app.pedalsur.odometro;

import android.Manifest;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

@CapacitorPlugin(
    name = "MediaExport",
    permissions = {
        @Permission(
            alias = "storage",
            strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }
        )
    }
)
public class MediaExportPlugin extends Plugin {

    private File getExportsDir() {
        File dir = new File(getContext().getCacheDir(), "exports");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeName(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "maxbike-archivo";
        }
        return new File(raw.trim()).getName().replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    private String cleanMimeType(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "application/octet-stream";
        }
        int semi = raw.indexOf(';');
        return (semi >= 0 ? raw.substring(0, semi) : raw).trim().toLowerCase();
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "export.bin"));
        String dataBase64 = call.getString("dataBase64", "");
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));

        try {
            File target = new File(getExportsDir(), safeName);
            byte[] bytes = Base64.decode(dataBase64, Base64.DEFAULT);
            try (FileOutputStream fos = new FileOutputStream(target, append)) {
                fos.write(bytes);
            }
            JSObject ret = new JSObject();
            ret.put("sizeBytes", target.length());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("No se pudo preparar el archivo para exportar: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void saveToGallery(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "export.bin"));
        String cleanMime = cleanMimeType(call.getString("mimeType", "application/octet-stream"));

        File src = new File(getExportsDir(), safeName);
        if (!src.exists() || src.length() == 0) {
            call.reject("El archivo exportado no existe o está vacío.");
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            if (
                ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissionForAlias("storage", call, "saveToGalleryPermissionCallback");
                return;
            }
        }

        executeSaveToGallery(call, src, safeName, cleanMime);
    }

    @PermissionCallback
    private void saveToGalleryPermissionCallback(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "export.bin"));
        String cleanMime = cleanMimeType(call.getString("mimeType", "application/octet-stream"));
        File src = new File(getExportsDir(), safeName);

        if (getPermissionState("storage") == PermissionState.GRANTED) {
            executeSaveToGallery(call, src, safeName, cleanMime);
        } else {
            call.reject("Permiso de almacenamiento denegado para guardar en la galería.");
        }
    }

    private void executeSaveToGallery(PluginCall call, File src, String safeName, String cleanMime) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                SavedEntry saved = saveViaMediaStoreQ(src, safeName, cleanMime);
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("fileName", safeName);
                ret.put("folder", saved.folderLabel);
                ret.put("uri", saved.uri);
                call.resolve(ret);
            } else {
                String folderLabel = saveLegacyPublicStorage(src, safeName, cleanMime);
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("fileName", safeName);
                ret.put("folder", folderLabel);
                call.resolve(ret);
            }
        } catch (Exception ex) {
            call.reject("No se pudo guardar en la galería: " + ex.getMessage());
        }
    }

    private static final class SavedEntry {
        final String folderLabel;
        final String uri;

        SavedEntry(String folderLabel, String uri) {
            this.folderLabel = folderLabel;
            this.uri = uri;
        }
    }

    private SavedEntry saveViaMediaStoreQ(File src, String safeName, String cleanMime) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        boolean isVideo = cleanMime.startsWith("video/");
        boolean isImage = cleanMime.startsWith("image/");

        Uri collection;
        String relPath;
        String folderLabel;

        if (isVideo) {
            collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            relPath = Environment.DIRECTORY_MOVIES + "/MaxBike";
            folderLabel = "Movies/MaxBike";
        } else if (isImage) {
            collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            relPath = Environment.DIRECTORY_PICTURES + "/MaxBike";
            folderLabel = "Pictures/MaxBike";
        } else {
            collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            relPath = Environment.DIRECTORY_DOWNLOADS + "/MaxBike";
            folderLabel = "Downloads/MaxBike";
        }

        Uri itemUri = tryInsertMediaStore(resolver, collection, safeName, cleanMime, relPath);

        // Some OEM Android builds reject video/webm in Video.Media; fall back to Downloads/MaxBike cleanly
        if (itemUri == null && isVideo) {
            collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            relPath = Environment.DIRECTORY_DOWNLOADS + "/MaxBike";
            folderLabel = "Downloads/MaxBike";
            itemUri = tryInsertMediaStore(resolver, collection, safeName, cleanMime, relPath);
        }

        if (itemUri == null) {
            throw new IOException("MediaStore no devolvió URI de destino.");
        }

        try {
            try (
                InputStream in = new FileInputStream(src);
                OutputStream out = resolver.openOutputStream(itemUri, "w")
            ) {
                if (out == null) {
                    throw new IOException("No se pudo abrir flujo de escritura.");
                }
                byte[] buf = new byte[65536];
                int read;
                while ((read = in.read(buf)) != -1) {
                    out.write(buf, 0, read);
                }
                out.flush();
            }

            ContentValues doneValues = new ContentValues();
            doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(itemUri, doneValues, null, null);
            return new SavedEntry(folderLabel, itemUri.toString());
        } catch (IOException ex) {
            resolver.delete(itemUri, null, null);
            throw ex;
        }
    }

    private Uri tryInsertMediaStore(
        ContentResolver resolver,
        Uri collection,
        String safeName,
        String cleanMime,
        String relPath
    ) {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, cleanMime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        try {
            return resolver.insert(collection, values);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    @SuppressWarnings("deprecation")
    private String saveLegacyPublicStorage(File src, String safeName, String cleanMime) throws IOException {
        String envDir;
        String folderLabel;
        if (cleanMime.startsWith("video/")) {
            envDir = Environment.DIRECTORY_MOVIES;
            folderLabel = "Movies/MaxBike";
        } else if (cleanMime.startsWith("image/")) {
            envDir = Environment.DIRECTORY_PICTURES;
            folderLabel = "Pictures/MaxBike";
        } else {
            envDir = Environment.DIRECTORY_DOWNLOADS;
            folderLabel = "Downloads/MaxBike";
        }

        File root = Environment.getExternalStoragePublicDirectory(envDir);
        File appDir = new File(root, "MaxBike");
        if (!appDir.exists() && !appDir.mkdirs()) {
            throw new IOException("No se pudo crear la carpeta " + folderLabel);
        }

        File dest = new File(appDir, safeName);
        if (dest.exists()) {
            String base = safeName;
            String ext = "";
            int dot = safeName.lastIndexOf('.');
            if (dot > 0) {
                base = safeName.substring(0, dot);
                ext = safeName.substring(dot);
            }
            dest = new File(appDir, base + "-" + System.currentTimeMillis() + ext);
        }

        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[65536];
            int read;
            while ((read = in.read(buf)) != -1) {
                out.write(buf, 0, read);
            }
            out.flush();
        }

        MediaScannerConnection.scanFile(
            getContext(),
            new String[] { dest.getAbsolutePath() },
            new String[] { cleanMime },
            null
        );
        return folderLabel;
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String safeName = sanitizeName(call.getString("fileName", "export.bin"));
        String cleanMime = cleanMimeType(call.getString("mimeType", "application/octet-stream"));
        String title = call.getString("title", "Compartir archivo MaxBike");
        String text = call.getString("text", "");

        File src = new File(getExportsDir(), safeName);
        if (!src.exists() || src.length() == 0) {
            call.reject("El archivo para compartir no existe o está vacío.");
            return;
        }

        try {
            String authority = getContext().getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(getContext(), authority, src);

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(cleanMime);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            if (title != null && !title.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            }
            if (text != null && !text.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_TEXT, text);
            }
            shareIntent.setClipData(ClipData.newRawUri("", contentUri));
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            getActivity().runOnUiThread(() -> {
                getActivity().startActivity(chooser);
                JSObject ret = new JSObject();
                ret.put("shared", true);
                call.resolve(ret);
            });
        } catch (Exception ex) {
            call.reject("No se pudo abrir el menú de compartir: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String title = call.getString("title", "MaxBike");
        String text = call.getString("text", "");

        if (text == null || text.trim().isEmpty()) {
            call.reject("No hay texto para compartir.");
            return;
        }

        try {
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType("text/plain");
            if (title != null && !title.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            }
            shareIntent.putExtra(Intent.EXTRA_TEXT, text);

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            getActivity().runOnUiThread(() -> {
                getActivity().startActivity(chooser);
                JSObject ret = new JSObject();
                ret.put("shared", true);
                call.resolve(ret);
            });
        } catch (Exception ex) {
            call.reject("No se pudo abrir el menú de compartir: " + ex.getMessage());
        }
    }
}
