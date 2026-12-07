package com.remontada.notifier;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

// واجهة بين شاشة البرنامج والخدمة اللي بتشتغل في الخلفية
@CapacitorPlugin(name = "OrderWatch", permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class OrderWatchPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsCallback");
            return;
        }
        startService(call);
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        // لو رفض الإذن بنكمل من غير إشعارات نظام، الشاشة نفسها بتفضل شغالة
        startService(call);
    }

    private void startService(PluginCall call) {
        String feedUrl = call.getString("feedUrl", "");
        String token = call.getString("token", "");
        String lastSeen = call.getString("lastSeen", "");
        if (feedUrl.isEmpty() || token.isEmpty()) { call.reject("missing feedUrl or token"); return; }
        Intent i = new Intent(getContext(), OrderWatchService.class);
        i.putExtra("feedUrl", feedUrl);
        i.putExtra("token", token);
        i.putExtra("lastSeen", lastSeen);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(i);
        else getContext().startService(i);
        JSObject r = new JSObject();
        r.put("running", true);
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), OrderWatchService.class));
        JSObject r = new JSObject();
        r.put("running", false);
        call.resolve(r);
    }

    @PluginMethod
    public void lastSeen(PluginCall call) {
        JSObject r = new JSObject();
        r.put("lastSeen", OrderWatchService.readLastSeen(getContext()));
        call.resolve(r);
    }
}
