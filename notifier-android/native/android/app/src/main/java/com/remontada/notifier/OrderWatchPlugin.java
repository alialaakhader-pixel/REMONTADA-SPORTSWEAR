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

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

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

    // قراءة الأوردرات من جوه التطبيق نفسه (من غير متصفح) عشان مفيش قيود CORS على أصل مختلف
    @PluginMethod
    public void fetchFeed(PluginCall call) {
        final String url = call.getString("url", "");
        final String token = call.getString("token", "");
        if (url.isEmpty() || token.isEmpty()) { call.reject("missing url or token"); return; }
        new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setRequestMethod("GET");
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("authorization", "Bearer " + token);
                    c.setRequestProperty("accept", "application/json");
                    int code = c.getResponseCode();
                    InputStream is = (code >= 200 && code < 300) ? c.getInputStream() : c.getErrorStream();
                    StringBuilder sb = new StringBuilder();
                    if (is != null) {
                        BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                        br.close();
                    }
                    JSObject r = new JSObject();
                    r.put("status", code);
                    r.put("body", sb.toString());
                    call.resolve(r);
                } catch (Exception e) {
                    call.reject("network: " + e.getMessage());
                } finally {
                    if (c != null) c.disconnect();
                }
            }
        }).start();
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

    // وقف رنين الإشعارات لما المستخدم يفتح البرنامج
    @PluginMethod
    public void clearAlerts(PluginCall call) {
        OrderWatchService.clearAlertsStatic();
        call.resolve();
    }

    // إرسال JSON للموقع من جوه التطبيق (تغيير حالة أوردر)
    @PluginMethod
    public void postJson(PluginCall call) {
        final String url = call.getString("url", "");
        final String token = call.getString("token", "");
        final String body = call.getString("body", "");
        if (url.isEmpty() || token.isEmpty()) { call.reject("missing url or token"); return; }
        new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setRequestMethod("POST");
                    c.setDoOutput(true);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("authorization", "Bearer " + token);
                    c.setRequestProperty("content-type", "application/json");
                    c.setRequestProperty("accept", "application/json");
                    java.io.OutputStream os = c.getOutputStream();
                    os.write(body.getBytes("UTF-8"));
                    os.flush(); os.close();
                    int code = c.getResponseCode();
                    InputStream is = (code >= 200 && code < 300) ? c.getInputStream() : c.getErrorStream();
                    StringBuilder sb = new StringBuilder();
                    if (is != null) {
                        BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
                        String line; while ((line = br.readLine()) != null) sb.append(line);
                        br.close();
                    }
                    JSObject r = new JSObject();
                    r.put("status", code);
                    r.put("body", sb.toString());
                    call.resolve(r);
                } catch (Exception e) {
                    call.reject("post: " + e.getMessage());
                } finally { if (c != null) c.disconnect(); }
            }
        }).start();
    }
}
