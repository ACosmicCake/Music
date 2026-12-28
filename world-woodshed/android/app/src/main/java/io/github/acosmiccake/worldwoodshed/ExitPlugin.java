package io.github.acosmiccake.worldwoodshed;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/* The page asks why the app last closed (src/ui/exitreport.js): Android's reasons and the app's own notes */
@CapacitorPlugin(name = "LastExit")
public class ExitPlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        JSObject r = new JSObject();
        r.put("exits", ExitLog.exits(getContext(), 6));
        r.put("notes", ExitLog.notes(getContext()));
        call.resolve(r);
    }
}
