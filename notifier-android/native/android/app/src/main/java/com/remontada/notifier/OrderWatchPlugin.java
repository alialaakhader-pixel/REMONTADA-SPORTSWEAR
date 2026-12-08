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

import org.json.JSONObject;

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
        String lastSeen = call.getString("lastSeen", "");
        if (feedUrl.isEmpty()) { call.reject("missing feedUrl"); return; }
        Intent i = new Intent(getContext(), OrderWatchService.class);
        i.putExtra("feedUrl", feedUrl);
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

    // ---- جلسة الأدمن: الدخول مرة واحدة، والتوكن في خزنة الجهاز المشفّرة ----

    @PluginMethod
    public void adminLogin(final PluginCall call) {
        final String email = call.getString("email", "");
        final String password = call.getString("password", "");
        if (email.isEmpty() || password.isEmpty()) { call.reject("missing email or password"); return; }
        new Thread(new Runnable() {
            @Override public void run() {
                JSONObject out = AdminSession.login(getContext(), email, password);
                JSObject r = new JSObject();
                r.put("ok", out.optBoolean("ok", false));
                r.put("email", out.optString("email", ""));
                r.put("error", out.optString("error", ""));
                call.resolve(r);
            }
        }).start();
    }

    @PluginMethod
    public void adminState(PluginCall call) {
        JSObject r = new JSObject();
        r.put("signedIn", AdminSession.signedIn(getContext()));
        r.put("email", AdminSession.email(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void adminLogout(PluginCall call) {
        AdminSession.clear(getContext());
        JSObject r = new JSObject();
        r.put("signedIn", false);
        call.resolve(r);
    }

    // قراءة الأوردرات بجلسة الأدمن (من جوه التطبيق، من غير متصفح ولا مفتاح مشترك)
    @PluginMethod
    public void fetchFeed(final PluginCall call) {
        final String url = call.getString("url", "");
        if (url.isEmpty()) { call.reject("missing url"); return; }
        new Thread(new Runnable() {
            @Override public void run() {
                String tok = AdminSession.token(getContext());
                if (tok.isEmpty()) { resolve(call, 401, "", true); return; }
                AdminSession.Res r = AdminSession.http("GET", url, tok, null, null);
                if (r.status == 401 || r.status == 403) {
                    if (AdminSession.refresh(getContext())) {
                        tok = AdminSession.token(getContext());
                        if (!tok.isEmpty()) r = AdminSession.http("GET", url, tok, null, null);
                    }
                }
                resolve(call, r.status, r.body, r.status == 401 || r.status == 403);
            }
        }).start();
    }

    // تغيير حالة أوردر — بيتحقق منها على السيرفر، والتطبيق مش بيحدد الصلاحية
    @PluginMethod
    public void setStatus(final PluginCall call) {
        final String url = call.getString("url", "");
        final String orderNumber = call.getString("orderNumber", "");
        final String status = call.getString("status", "");
        if (url.isEmpty() || orderNumber.isEmpty() || status.isEmpty()) { call.reject("missing args"); return; }
        new Thread(new Runnable() {
            @Override public void run() {
                String tok = AdminSession.token(getContext());
                if (tok.isEmpty()) { resolve(call, 401, "", true); return; }
                String body;
                try {
                    JSONObject b = new JSONObject();
                    b.put("orderNumber", orderNumber);
                    b.put("status", status);
                    body = b.toString();
                } catch (Exception e) { call.reject("bad body"); return; }
                AdminSession.Res r = AdminSession.http("POST", url, tok, body, null);
                if (r.status == 401 || r.status == 403) {
                    if (AdminSession.refresh(getContext())) {
                        tok = AdminSession.token(getContext());
                        if (!tok.isEmpty()) r = AdminSession.http("POST", url, tok, body, null);
                    }
                }
                resolve(call, r.status, r.body, r.status == 401 || r.status == 403);
            }
        }).start();
    }

    private void resolve(PluginCall call, int status, String body, boolean needsLogin) {
        JSObject r = new JSObject();
        r.put("status", status);
        r.put("body", body == null ? "" : body);
        r.put("needsLogin", needsLogin);
        call.resolve(r);
    }

    // فتح شاشة الاتصال بالرقم
    @PluginMethod
    public void openDialer(PluginCall call) {
        String phone = call.getString("phone", "");
        if (phone == null || phone.isEmpty()) { call.reject("missing phone"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:" + phone));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("dialer: " + e.getMessage());
        }
    }

    // فتح رابط في المتصفح
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) { call.reject("missing url"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("openUrl: " + e.getMessage());
        }
    }

    // زرار «جرّب الإشعار»: إشعار حقيقي بنفس شكل إشعار الأوردر
    @PluginMethod
    public void testNotification(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "testNotifCallback");
            return;
        }
        fireTest(call);
    }

    @PermissionCallback
    private void testNotifCallback(PluginCall call) {
        fireTest(call);
    }

    private void fireTest(PluginCall call) {
        try {
            OrderWatchService.showTest(getContext());
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("test: " + e.getMessage());
        }
    }

    // وقف رنين الإشعارات لما المستخدم يفتح البرنامج
    @PluginMethod
    public void clearAlerts(PluginCall call) {
        OrderWatchService.clearAlertsStatic();
        call.resolve();
    }
}
