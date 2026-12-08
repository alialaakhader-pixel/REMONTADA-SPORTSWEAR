import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { initLang } from "./lib/i18n";
import TabletPos from "./pos/TabletPos";

// الكتابة بالأرقام العربية (٠-٩) أو الفارسية (۰-۹) في أي حقل رقمي تتحول تلقائيًا لأرقام إنجليزية.
// المتصفح بيرفض الأرقام العربية في حقول الأرقام ويسيب الحقل فاضي من غير ما حد يفهم ليه.
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;
const toEnglishDigits = (value: string) =>
  value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const numericField = (el: HTMLInputElement) =>
  el.dataset.num === "num" || el.type === "tel" || el.inputMode === "tel" || el.inputMode === "decimal" || el.inputMode === "numeric";

// التحويل بيحصل بعد ما React يستقبل الحدث الأصلي (bubble، مش capture)، وبعدها بنبعت حدث input
// جديد عشان React يقرأ القيمة المحوّلة ويحدّث الـstate. الكتابة في الـcapture كانت بتخلي
// React يشوف القيمة الجديدة من غير ما يحدّث الـstate، فالحقل يبان مليان والتحقق يقول "اكتب الرقم".
const convertNumericInput = (el: HTMLInputElement) => {
  const raw = el.value;
  let next = ARABIC_DIGITS.test(raw) ? toEnglishDigits(raw) : raw;
  if (el.dataset.num === "num") {
    next = next.replace(/[^0-9.]/g, "");
    const firstDot = next.indexOf(".");
    if (firstDot !== -1) next = next.slice(0, firstDot + 1) + next.slice(firstDot + 1).replace(/\./g, "");
  } else if (el.type === "tel") {
    const plus = next.trim().startsWith("+");
    next = next.replace(/[^0-9]/g, "");
    if (plus) next = "+" + next;
  }
  if (next === raw) return;
  const caret = el.selectionStart ?? next.length;
  el.dataset.rmConverting = "1";
  // بنكتب بـsetter الأصلي عشان متتبع القيمة بتاع React يفضل على القيمة القديمة،
  // وبكده React يشوف تغيير ويعمل onChange بالقيمة المحوّلة (لو كتبنا el.value مباشرة React بيسيب الحدث).
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  if (nativeSetter) nativeSetter.call(el, next);
  else el.value = next;
  try {
    el.setSelectionRange(Math.min(caret, next.length), Math.min(caret, next.length));
  } catch {
    /* بعض الحقول مش بتدعم تحديد النص */
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  delete el.dataset.rmConverting;
};

document.addEventListener(
  "input",
  (event) => {
    const el = event.target as HTMLInputElement | null;
    if (!el || el.tagName !== "INPUT" || !numericField(el)) return;
    if (el.dataset.rmConverting === "1") return;
    convertNumericInput(el);
  },
  false
);

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; errorMessage: string }> {
  state = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || "Unknown render error" };
  }

  componentDidCatch(error: Error) {
    console.error("REMONTADA storefront render error:", error);
  }

  resetStorefront = () => {
    try {
      localStorage.removeItem("remontada_sportswear_pro_v5");
      localStorage.removeItem("remontada_sportswear_pro_v6");
      localStorage.removeItem("remontada_supabase_session");
    } finally {
      window.location.replace("/");
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <main dir="rtl" data-render-error={this.state.errorMessage} style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#05050F", color: "#fff", fontFamily: "Cairo, sans-serif", textAlign: "center" }}>
          <section style={{ maxWidth: 420 }}>
            <h1 style={{ color: "#00D4FF", fontSize: 24, fontWeight: 900 }}>REMONTADA SPORTSWEAR</h1>
            <p style={{ margin: "16px 0", lineHeight: 1.9 }}>حصل خطأ أثناء عرض المتجر. بياناتك المحفوظة على قاعدة البيانات لم تُحذف.</p>
            <button onClick={this.resetStorefront} style={{ background: "#00D4FF", color: "#05050F", border: 0, borderRadius: 12, padding: "12px 24px", fontWeight: 900, cursor: "pointer" }}>إصلاح وتشغيل المتجر</button>
            <button onClick={() => window.location.reload()} style={{ display: "block", margin: "12px auto 0", background: "transparent", color: "#fff", border: "1px solid #454550", borderRadius: 12, padding: "10px 20px", cursor: "pointer" }}>إعادة المحاولة فقط</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const isPosPath = window.location.pathname.startsWith("/pos-tablet");
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(isPosPath ? "/pos-sw.js" : "/store-sw.js").then((registration) => {
      if (isPosPath) return;
      // Keep the open storefront on the newest deploy: check for a new worker, and
      // reload once when a new one takes control.
      const checkForUpdate = () => registration.update().catch(() => {});
      window.setInterval(checkForUpdate, 60000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") checkForUpdate();
      });
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        window.dispatchEvent(new Event("rm:update-available"));
      });
    }).catch((error) => console.warn("Offline cache unavailable:", error));
  });
}

// Auto-update: if a newer deploy is live, reload the open page once, so visitors
// (and the owner) never sit on an old build after a change.
const buildId = (import.meta as any).env?.VITE_BUILD_ID as string | undefined;
if (buildId && !isPosPath) {
  const RELOAD_KEY = "rm-update-reload-at";
  const checkVersion = async () => {
    try {
      const res = await fetch("/version.json", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.build || data.build === buildId) return;
      // Never reload while the visitor is in the cart or checkout, or on any page
      // other than the homepage and category pages.
      if (!(window as any).__rmAllowAutoUpdate) return;
      if (document.getElementById("rmt-checkout")) return;
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 30000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      window.dispatchEvent(new Event("rm:update-available"));
    } catch {}
  };
  window.setTimeout(checkVersion, 8000);
  window.setInterval(checkVersion, 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkVersion();
  });
}

// لغة الموقع بتتقرأ من الجهاز قبل أول رسم، عشان الصفحة تفتح عربي أو إنجليزي من غير ما ترمش
initLang();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      {isPosPath ? <TabletPos /> : <App />}
    </AppErrorBoundary>
  </StrictMode>
);

// Catch errors outside React rendering (for example, module-level and async failures)
// and show a recovery screen instead of leaving visitors with a blank page.
if (typeof window !== "undefined") {
  const showEmergencyScreen = () => {
    if (document.getElementById("remontada-emergency-screen")) return;
    const panel = document.createElement("div");
    panel.id = "remontada-emergency-screen";
    panel.dir = "rtl";
    panel.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:#05050F;color:#fff;font-family:Cairo,system-ui,sans-serif;text-align:center";
    panel.innerHTML = '<section style="max-width:440px"><h1 style="color:#00D4FF;font-size:24px;font-weight:900">REMONTADA SPORTSWEAR</h1><p style="margin:16px 0;line-height:1.9">حصل خطأ أثناء تشغيل المتجر. بيانات المنتجات والطلبات المحفوظة على قاعدة البيانات لم تُحذف.</p><button id="remontada-retry" style="background:#00D4FF;color:#05050F;border:0;border-radius:12px;padding:12px 24px;font-weight:900">إعادة تشغيل المتجر</button><button id="remontada-reset" style="display:block;margin:12px auto 0;background:transparent;color:#fff;border:1px solid #454550;border-radius:12px;padding:10px 20px">إصلاح بيانات العرض المحلية</button></section>';
    document.body.appendChild(panel);
    panel.querySelector("#remontada-retry")?.addEventListener("click", () => window.location.reload());
    panel.querySelector("#remontada-reset")?.addEventListener("click", () => {
      try {
        localStorage.removeItem("remontada_sportswear_pro_v5");
        localStorage.removeItem("remontada_sportswear_pro_v6");
      } finally {
        window.location.replace("/");
      }
    });
  };
  window.addEventListener("error", (event) => {
    console.error("REMONTADA uncaught browser error:", event.error || event.message);
    showEmergencyScreen();
  });
  window.addEventListener("unhandledrejection", (event) => {
    console.error("REMONTADA unhandled promise rejection:", event.reason);
    showEmergencyScreen();
  });
}
