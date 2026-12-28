package io.github.acosmiccake.worldwoodshed;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/* Why the app closed, for the report the page shows when it opens again (ExitPlugin, src/ui/exitreport.js).
   Android keeps the reasons its last processes ended (Android 11 and later: a crash, out of memory, stopped by the
   system, not responding), with how important the app was then (on screen, playing in the background, cached).
   The app adds its own notes: a Java crash's stack, which Android doesn't keep, and the page's process ending. */
final class ExitLog {
    private static final String FILE = "exit-notes.txt";
    private static final int KEEP = 8000; // characters of notes kept

    private ExitLog() {}

    /* every Java crash writes its stack before Android closes the app */
    static void watch(Context ctx) {
        final Context app = ctx.getApplicationContext();
        final Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        if (before instanceof Watcher) return;
        Thread.setDefaultUncaughtExceptionHandler(new Watcher(app, before));
    }

    private static final class Watcher implements Thread.UncaughtExceptionHandler {
        final Context app; final Thread.UncaughtExceptionHandler before;
        Watcher(Context app, Thread.UncaughtExceptionHandler before) { this.app = app; this.before = before; }
        @Override public void uncaughtException(Thread t, Throwable e) {
            try {
                StringWriter w = new StringWriter();
                e.printStackTrace(new PrintWriter(w));
                note(app, "Java crash on " + t.getName() + ": " + w);
            } catch (Throwable ignored) { /* never in the way of the crash */ }
            if (before != null) before.uncaughtException(t, e);
        }
    }

    static synchronized void note(Context ctx, String text) {
        try {
            File f = new File(ctx.getFilesDir(), FILE);
            String old = f.exists() ? read(f) : "";
            String all = old + System.currentTimeMillis() + " " + text + "\n";
            if (all.length() > KEEP) all = all.substring(all.length() - KEEP);
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(all.getBytes(StandardCharsets.UTF_8)); }
        } catch (Exception e) { Log.w("WorldWoodshed", "exit note", e); }
    }

    private static String read(File f) throws java.io.IOException {
        try (FileInputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static String notes(Context ctx) {
        try {
            File f = new File(ctx.getFilesDir(), FILE);
            return f.exists() ? read(f) : "";
        } catch (Exception e) { return ""; }
    }

    /* Android's reasons, newest first: { t, reason, why, importance, pss, rss, trace } */
    static JSONArray exits(Context ctx, int max) {
        JSONArray list = new JSONArray();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return list;
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            for (ApplicationExitInfo x : am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, max)) {
                JSONObject o = new JSONObject();
                o.put("t", x.getTimestamp());
                o.put("reason", x.getReason());
                o.put("why", x.getDescription() == null ? "" : x.getDescription());
                o.put("importance", x.getImportance());
                o.put("process", x.getProcessName());
                o.put("pss", x.getPss());
                o.put("rss", x.getRss());
                o.put("status", x.getStatus());
                String trace = "";
                int r = x.getReason();
                if (r == ApplicationExitInfo.REASON_ANR || r == ApplicationExitInfo.REASON_CRASH_NATIVE) {
                    try (InputStream in = x.getTraceInputStream()) {
                        if (in != null) {
                            byte[] buf = new byte[6000];
                            int n = in.read(buf);
                            if (n > 0) trace = new String(buf, 0, n, StandardCharsets.UTF_8);
                        }
                    } catch (Exception ignored) { /* no trace */ }
                }
                o.put("trace", trace);
                list.put(o);
            }
        } catch (Exception e) { Log.w("WorldWoodshed", "exit reasons", e); }
        return list;
    }
}
