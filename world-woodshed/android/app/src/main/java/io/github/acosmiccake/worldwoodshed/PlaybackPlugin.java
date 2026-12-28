package io.github.acosmiccake.worldwoodshed;

import android.content.Intent;
import android.os.Build;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/* Sound in the background (src/native.js backgroundSound): start() while the app plays continuous sound,
   stop() when it ends. Runs PlaybackService, so Android keeps the app going with the screen off or another
   app in front, and keeps the page's process as important as when it is on screen, since Android otherwise
   lets the WebView's page go first when memory runs short. The notification's Stop sends "stop" to the page. */
@CapacitorPlugin(name = "Playback")
public class PlaybackPlugin extends Plugin {
    private static PlaybackPlugin current;

    @Override
    public void load() { current = this; }

    @PluginMethod
    public void start(PluginCall call) {
        Intent i = new Intent(getContext(), PlaybackService.class).putExtra(PlaybackService.EXTRA_TITLE, call.getString("title", "Playing"));
        // startService, not startForegroundService: a service started that way must call startForeground within
        // seconds and must not be stopped before it does, or Android closes the whole app ("did not then call
        // Service.startForeground"), which could happen when the screen locked just as the sound began. Started
        // plainly it only becomes a foreground service if Android allows it, and otherwise nothing happens. This
        // is allowed only while the app is on screen; from the background it is refused, and the sound plays on.
        try { getContext().startService(i); } catch (Exception e) { /* refused: play on as before */ }
        priority(true);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
        priority(false);
        call.resolve();
    }

    private void priority(boolean playing) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getBridge() == null) return;
        final WebView web = getBridge().getWebView();
        if (web == null) return;
        getActivity().runOnUiThread(() -> web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !playing));
    }

    /* the notification's Stop: the page stops its sound, then calls stop() as it always does */
    static void stopFromNotification() {
        PlaybackPlugin p = current;
        if (p != null) p.notifyListeners("stop", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
        if (current == this) current = null;
    }
}
