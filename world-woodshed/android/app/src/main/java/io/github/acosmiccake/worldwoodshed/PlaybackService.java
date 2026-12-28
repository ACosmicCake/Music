package io.github.acosmiccake.worldwoodshed;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/* Keeps the app alive while it plays continuous sound (a rhythm, the metronome, the band, a drone) with the
   app in the background or the screen off. Without a foreground service, Android ends an app that keeps
   working in the background after a few minutes, which closed the whole app mid-rhythm. The notification
   says what is playing; its Stop button stops the sound (PlaybackPlugin tells the page), a tap opens the app. */
public class PlaybackService extends Service {
    static final String CHANNEL = "playing";
    static final String ACTION_STOP = "io.github.acosmiccake.worldwoodshed.STOP_SOUND";
    static final String EXTRA_TITLE = "title";
    private static final int ID = 4107;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            PlaybackPlugin.stopFromNotification();
            stopSelfNow();
            return START_NOT_STICKY;
        }
        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        if (title == null || title.isEmpty()) title = "Playing";
        channel();
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int imm = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent tap = PendingIntent.getActivity(this, 0, open, imm);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, PlaybackService.class).setAction(ACTION_STOP), imm);
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_playing)
            .setContentTitle(title)
            .setContentText("Still playing. Tap to go back, or stop it here.")
            .setContentIntent(tap)
            .addAction(0, "Stop", stop)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
        try {
            ServiceCompat.startForeground(this, ID, n, Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
        } catch (Exception e) {
            // Android refused: the sound still plays, only without the protection. Started with startService,
            // stopping it here is safe (PlaybackPlugin.start)
            ExitLog.note(this, "playing notification refused: " + e);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void channel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Playing in the background", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Shown while a rhythm, the metronome, the band or a drone plays with the app out of sight");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private void stopSelfNow() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /* Swiping the app away from the recent apps ends the sound with it */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelfNow();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
