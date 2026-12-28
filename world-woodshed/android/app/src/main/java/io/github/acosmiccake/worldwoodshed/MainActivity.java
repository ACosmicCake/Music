package io.github.acosmiccake.worldwoodshed;

import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImmersivePlugin.class); // full screen for Sight-reading
        registerPlugin(PlaybackPlugin.class); // sound that keeps playing in the background
        registerPlugin(ExitPlugin.class); // why the app last closed, shown when it opens again
        ExitLog.watch(this);
        super.onCreate(savedInstanceState);
        if (bridge == null) return;
        // On a 3-inch screen (the Jelly Star's 480 x 854) the page scales itself up to fit (src/ui/fit.js), text and
        // all, so Android's own text size on top of that would push words out of their buttons. Settings has a text size.
        DisplayMetrics screen = getResources().getDisplayMetrics();
        if (Math.min(screen.widthPixels, screen.heightPixels) <= 500) bridge.getWebView().getSettings().setTextZoom(100);
        // The page runs in its own process, which Android may end when the phone is short of memory (most
        // often while the app is in the background) or which may crash. Left alone, that closes the whole
        // app. Instead, throw the dead page away and start it again: progress is saved on the device as you go.
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                String how = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && detail.didCrash() ? "crashed" : "out of memory";
                Log.w("WorldWoodshed", "The page's process ended (" + how + "); starting it again");
                ExitLog.note(MainActivity.this, "page process ended (" + how + "), started again");
                if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                recreate();
                return true;
            }
        });
    }
}
