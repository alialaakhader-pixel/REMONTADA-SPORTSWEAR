package com.remontada.notifier;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

// خدمة دائمة: بتسأل الموقع عن الأوردرات كل ٣٠ ثانية وتطلع إشعار بصوت، وبتفضل شغالة والتطبيق في الخلفية
public class OrderWatchService extends Service {
    private static final String CH_SERVICE = "remontada_service";
    private static final String CH_ORDERS = "remontada_orders";
    private static final int NOTIF_SERVICE = 1001;
    private static final int NOTIF_ORDER = 2000;
    private static final int NOTIF_ALERT = 2001;
    private static final int NOTIF_TEST = 2002;
    private static final long INTERVAL_MS = 30000;

    private Handler handler;
    private Runnable loop;
    private String feedUrl = "";
    private boolean authFailedNotified = false;
    private static OrderWatchService INSTANCE = null;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("remontada_notifier", Context.MODE_PRIVATE); }
    static String readLastSeen(Context c) { return prefs(c).getString("lastSeen", ""); }
    static void writeLastSeen(Context c, String v) { prefs(c).edit().putString("lastSeen", v).apply(); }

    @Override
    public void onCreate() {
        super.onCreate();
        INSTANCE = this;
        createChannels();
        handler = new Handler(Looper.getMainLooper());
    }

    static void clearAlertsStatic() { if (INSTANCE != null) INSTANCE.clearAlerts(); }

    private void clearAlerts() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.cancel(NOTIF_ALERT);
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            if (intent.getStringExtra("feedUrl") != null) feedUrl = intent.getStringExtra("feedUrl");
            String ls = intent.getStringExtra("lastSeen");
            if (ls != null && !ls.isEmpty()) writeLastSeen(this, ls);
        }
        startForeground(NOTIF_SERVICE, serviceNotification());
        if (loop != null) handler.removeCallbacks(loop);
        loop = new Runnable() {
            @Override public void run() {
                pollOnce();
                handler.postDelayed(this, INTERVAL_MS);
            }
        };
        handler.post(loop);
        return START_STICKY;
    }

    private Notification serviceNotification() {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, pendingFlags());
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CH_SERVICE) : new Notification.Builder(this);
        return b.setContentTitle("REMONTADA — إشعارات الأوردرات")
                .setContentText("شغال في الخلفية — بيستنى أوردرات الموقع")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel svc = new NotificationChannel(CH_SERVICE, "تشغيل البرنامج في الخلفية", NotificationManager.IMPORTANCE_MIN);
        nm.createNotificationChannel(svc);
        NotificationChannel ord = new NotificationChannel(CH_ORDERS, "أوردرات جديدة", NotificationManager.IMPORTANCE_HIGH);
        ord.enableVibration(true);
        nm.createNotificationChannel(ord);
    }

    private void createChannels() { ensureChannels(this); }

    static int pendingFlags() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
    }

    // إشعار تجربة بنفس شكل إشعار الأوردر — بيتنادى من زرار «جرّب الإشعار»
    static void showTest(Context ctx) {
        ensureChannels(ctx);
        Intent open = new Intent(ctx, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, pendingFlags());
        String body = "تجربة إشعار — مش أوردر حقيقي\n"
                + "العميل: تجربة — 01000000000\n"
                + "العنوان: تجربة — تجربة\n"
                + "1× تجربة (M / أسود)\n"
                + "الإجمالي: 0 ج.م · كاش عند الاستلام";
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, CH_ORDERS) : new Notification.Builder(ctx);
        Notification n = b.setContentTitle("أوردر جديد TEST-0000")
                .setContentText("دي تجربة إشعار — مش أوردر حقيقي")
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setDefaults(Notification.DEFAULT_ALL)
                .setOnlyAlertOnce(false)
                .setVibrate(new long[]{0, 400, 250, 400})
                .build();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(NOTIF_TEST, n);
    }

    private void pollOnce() {
        if (feedUrl.isEmpty()) return;
        String token = AdminSession.token(this);
        if (token.isEmpty()) {
            if (!authFailedNotified) { notifyText("محتاج تدخل مرة واحدة", "افتح البرنامج وسجّل دخول الأدمن، وبعد كده هيفضل شغال لوحده."); authFailedNotified = true; }
            return;
        }
        HttpURLConnection c = null;
        try {
            String lastSeen = readLastSeen(this);
            String u = feedUrl + (lastSeen.isEmpty() ? "" : "?since=" + URLEncoder.encode(lastSeen, "UTF-8"));
            c = (HttpURLConnection) new URL(u).openConnection();
            c.setRequestProperty("Authorization", "Bearer " + token);
            c.setRequestProperty("Accept", "application/json");
            c.setConnectTimeout(15000);
            c.setReadTimeout(15000);
            int code = c.getResponseCode();
            if (code == 401 || code == 403) {
                // التوكن انتهى: بنجدد مرة ونحاول تاني
                if (AdminSession.refresh(this)) {
                    c.disconnect();
                    c = null;
                    String t2 = AdminSession.token(this);
                    if (!t2.isEmpty()) {
                        c = (HttpURLConnection) new URL(u).openConnection();
                        c.setRequestProperty("Authorization", "Bearer " + t2);
                        c.setRequestProperty("Accept", "application/json");
                        c.setConnectTimeout(15000);
                        c.setReadTimeout(15000);
                        code = c.getResponseCode();
                    }
                }
            }
            if (code == 401 || code == 403) {
                if (!authFailedNotified) { notifyText("محتاج تدخل مرة واحدة", "الجلسة انتهت — افتح البرنامج وسجّل دخول الأدمن."); authFailedNotified = true; }
                return;
            }
            if (code != 200) return;
            authFailedNotified = false;
            StringBuilder sb = new StringBuilder();
            BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            r.close();
            JSONObject root = new JSONObject(sb.toString());
            JSONArray orders = root.optJSONArray("orders");
            if (orders == null || orders.length() == 0) return;
            String newest = lastSeen;
            if (lastSeen.isEmpty()) {
                // أول تشغيل: بنسجل آخر أوردر من غير ما نرن ٣٠ إشعار مرة واحدة
                for (int i = 0; i < orders.length(); i++) {
                    JSONObject o = orders.optJSONObject(i);
                    if (o == null) continue;
                    String created = o.optString("created_at", "");
                    if (created.compareTo(newest) > 0) newest = created;
                }
                writeLastSeen(this, newest);
                return;
            }
            for (int i = 0; i < orders.length(); i++) {
                JSONObject o = orders.optJSONObject(i);
                if (o == null) continue;
                notifyOrder(o);
                String created = o.optString("created_at", "");
                if (created.compareTo(newest) > 0) newest = created;
            }
            writeLastSeen(this, newest);
        } catch (Exception ignored) {
            // النت قطع: منعملش حاجة، العلامة زي ما هي وبنجيب اللي فات في المرة الجاية
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private String orderBody(JSONObject o) {
        StringBuilder sb = new StringBuilder();
        sb.append("العميل: ").append(o.optString("customer_name", "—")).append(" — ").append(o.optString("customer_phone", "—")).append("\n");
        String addr = join(o.optString("governorate", ""), o.optString("city", ""), o.optString("address", ""));
        if (!addr.isEmpty()) sb.append("العنوان: ").append(addr).append("\n");
        JSONArray items = o.optJSONArray("items");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject it = items.optJSONObject(i);
                if (it == null) continue;
                if (i > 0) sb.append(" · ");
                sb.append(it.optInt("q", 1)).append("× ").append(it.optString("t", ""));
                String size = it.optString("s", ""), color = it.optString("c", "");
                if (!size.isEmpty() || !color.isEmpty()) sb.append(" (").append(join(size, color)).append(")");
            }
            sb.append("\n");
        }
        sb.append("الإجمالي: ").append(o.optString("total", "")).append(" ج.م");
        String pm = o.optString("payment_method", "");
        if (!pm.isEmpty()) sb.append(" · ").append(pm);
        return sb.toString();
    }

    private String join(String a, String b) { return join(a, b, ""); }
    private String join(String a, String b, String c) {
        StringBuilder sb = new StringBuilder();
        for (String p : new String[]{a, b, c}) if (p != null && !p.isEmpty()) { if (sb.length() > 0) sb.append(" — "); sb.append(p); }
        return sb.toString();
    }

    private void notifyOrder(JSONObject o) {
        showOrder(o, false);
    }

    private void showOrder(JSONObject o, boolean repeat) {
        String title = "أوردر جديد " + o.optString("order_number", "");
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, pendingFlags());
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CH_ORDERS) : new Notification.Builder(this);
        Notification n = b.setContentTitle(title)
                .setContentText(o.optString("customer_name", "") + " — " + o.optString("total", "") + " ج.م")
                .setStyle(new Notification.BigTextStyle().bigText(orderBody(o)))
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setDefaults(Notification.DEFAULT_ALL)
                .setOnlyAlertOnce(false)
                .setVibrate(new long[]{0, 400, 250, 400})
                .build();
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        int id = repeat ? NOTIF_ALERT : NOTIF_ORDER + (int) (System.currentTimeMillis() % 100000);
        nm.notify(id, n);
    }

    private void notifyText(String title, String body) {
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CH_ORDERS) : new Notification.Builder(this);
        Notification n = b.setContentTitle(title).setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setAutoCancel(true).build();
        ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).notify(2999, n);
    }

    @Override
    public void onDestroy() {
        INSTANCE = null;
        if (handler != null && loop != null) handler.removeCallbacks(loop);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
