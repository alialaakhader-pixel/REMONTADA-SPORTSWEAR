package com.remontada.notifier;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// جلسة الأدمن: توكن التجديد بيتخزن مشفّر بمفتاح جوه Android Keystore، والباسورد مش بيتحفظ خالص.
// التوكن بيتجدد لوحده، فصاحب الشغل بيدخل مرة واحدة بس.
// الصلاحية الحقيقية بتتأكد على السيرفر عند Supabase قبل أي كتابة، مش هنا.
public class AdminSession {
    static final String SB_BASE = "https://fkywyxiazbcbzqhlaqfm.supabase.co";
    static final String SB_ANON = "sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6";

    private static final String PREF = "remontada_notifier";
    private static final String K_CT = "admin_rt_enc";
    private static final String K_EMAIL = "admin_email";
    private static final String KEY_ALIAS = "remontada_admin_v1";

    private static String accessToken = "";
    private static long accessExp = 0;
    private static String who = null;

    static class Res {
        final int status;
        final String body;
        Res(int s, String b) { status = s; body = b; }
    }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREF, Context.MODE_PRIVATE); }

    static Res http(String method, String url, String bearer, String jsonBody, String apikey) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestMethod(method);
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            c.setRequestProperty("accept", "application/json");
            if (apikey != null) c.setRequestProperty("apikey", apikey);
            if (bearer != null) c.setRequestProperty("authorization", "Bearer " + bearer);
            if (jsonBody != null) {
                c.setDoOutput(true);
                c.setRequestProperty("content-type", "application/json");
                OutputStream os = c.getOutputStream();
                os.write(jsonBody.getBytes("UTF-8"));
                os.flush();
                os.close();
            }
            int code = c.getResponseCode();
            InputStream is = (code >= 200 && code < 300) ? c.getInputStream() : c.getErrorStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) {
                BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
            }
            return new Res(code, sb.toString());
        } catch (Exception e) {
            return new Res(0, "network: " + (e.getMessage() == null ? "" : e.getMessage()));
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static SecretKey storeKey(Context ctx) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.SecretKeyEntry e = (KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null);
            if (e != null) return e.getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    static void saveRefresh(Context ctx, String refresh, String email) {
        if (refresh == null || refresh.isEmpty()) return;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, storeKey(ctx));
            byte[] iv = c.getIV();
            byte[] ct = c.doFinal(refresh.getBytes("UTF-8"));
            byte[] all = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, all, 0, iv.length);
            System.arraycopy(ct, 0, all, iv.length, ct.length);
            prefs(ctx).edit()
                    .putString(K_CT, Base64.encodeToString(all, Base64.NO_WRAP))
                    .putString(K_EMAIL, email == null ? "" : email)
                    .apply();
        } catch (Exception ignored) { }
    }

    static String readRefresh(Context ctx) {
        try {
            String b64 = prefs(ctx).getString(K_CT, "");
            if (b64 == null || b64.isEmpty()) return "";
            byte[] all = Base64.decode(b64, Base64.NO_WRAP);
            if (all.length < 13) return "";
            byte[] iv = new byte[12];
            System.arraycopy(all, 0, iv, 0, 12);
            byte[] ct = new byte[all.length - 12];
            System.arraycopy(all, 12, ct, 0, ct.length);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, storeKey(ctx), new GCMParameterSpec(128, iv));
            return new String(c.doFinal(ct), "UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    static void clear(Context ctx) {
        accessToken = "";
        accessExp = 0;
        who = null;
        prefs(ctx).edit().remove(K_CT).remove(K_EMAIL).apply();
    }

    static boolean signedIn(Context ctx) { return !readRefresh(ctx).isEmpty(); }

    static String email(Context ctx) { return prefs(ctx).getString(K_EMAIL, ""); }

    private static String authError(int status, JSONObject d) {
        String raw = d.optString("error_description", d.optString("msg", d.optString("error", "")));
        String low = raw.toLowerCase();
        if (low.contains("invalid login") || low.contains("invalid_grant") || low.contains("credentials")) return "الإيميل أو الباسورد غلط";
        if (low.contains("email not confirmed")) return "الإيميل مش متأكد على الموقع";
        if (low.contains("rate limit") || low.contains("too many")) return "محاولات كتير — استنى شوية وجرب تاني";
        if (status == 0) return "مفيش اتصال بالسيرفر";
        return raw.isEmpty() ? "تعذر تسجيل الدخول" : raw;
    }

    // تسجيل دخول الأدمن — بيرجع {ok, email} أو {ok:false, error}
    static synchronized JSONObject login(Context ctx, String emailIn, String password) {
        JSONObject out = new JSONObject();
        try {
            JSONObject body = new JSONObject();
            body.put("email", emailIn == null ? "" : emailIn.trim());
            body.put("password", password == null ? "" : password);
            Res r = http("POST", SB_BASE + "/auth/v1/token?grant_type=password", null, body.toString(), SB_ANON);
            JSONObject d = new JSONObject(r.body.isEmpty() ? "{}" : r.body);
            if (r.status < 200 || r.status >= 300) {
                out.put("ok", false);
                out.put("error", authError(r.status, d));
                return out;
            }
            JSONObject user = d.optJSONObject("user");
            JSONObject meta = user == null ? null : user.optJSONObject("app_metadata");
            String role = meta == null ? "" : meta.optString("role", "");
            if (!"admin".equals(role)) {
                out.put("ok", false);
                out.put("error", "الحساب ده مش حساب إدارة");
                return out;
            }
            accessToken = d.optString("access_token", "");
            accessExp = System.currentTimeMillis() + Math.max(60L, d.optLong("expires_in", 3600L) - 60L) * 1000L;
            who = user.optString("email", emailIn == null ? "" : emailIn.trim());
            saveRefresh(ctx, d.optString("refresh_token", ""), who);
            out.put("ok", true);
            out.put("email", who);
            return out;
        } catch (Exception e) {
            try { out.put("ok", false); out.put("error", "تعذر تسجيل الدخول"); } catch (Exception ignored) { }
            return out;
        }
    }

    static synchronized boolean refresh(Context ctx) {
        String rt = readRefresh(ctx);
        if (rt.isEmpty()) return false;
        try {
            JSONObject body = new JSONObject();
            body.put("refresh_token", rt);
            Res r = http("POST", SB_BASE + "/auth/v1/token?grant_type=refresh_token", null, body.toString(), SB_ANON);
            JSONObject d = new JSONObject(r.body.isEmpty() ? "{}" : r.body);
            if (r.status < 200 || r.status >= 300) {
                // 400/401 معناها الجلسة اتلغت فعلًا. أي حاجة تانية (نت) منمسحش حاجة.
                if (r.status == 400 || r.status == 401 || r.status == 403) clear(ctx);
                return false;
            }
            accessToken = d.optString("access_token", "");
            accessExp = System.currentTimeMillis() + Math.max(60L, d.optLong("expires_in", 3600L) - 60L) * 1000L;
            String newRt = d.optString("refresh_token", "");
            saveRefresh(ctx, newRt.isEmpty() ? rt : newRt, who != null ? who : email(ctx));
            return !accessToken.isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    // توكن صالح للاستخدام دلوقتي (بيجدد لوحده لو قرب يخلص). فاضي = محتاج دخول.
    static synchronized String token(Context ctx) {
        if (!accessToken.isEmpty() && System.currentTimeMillis() < accessExp) return accessToken;
        if (refresh(ctx)) return accessToken;
        return "";
    }
}
