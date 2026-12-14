const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const SESSION_KEY = "remontada_supabase_session";

function headers(token) {
  return {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// رفع صورة على التخزين وترجيع رابطها — الصور مش بتتحفظ جوه مستند المتجر (كان بيخليه 8.7 ميجا)
export async function uploadImageToStorage(session, dataUrl, folder = "products") {
  if (!session?.access_token) throw new Error("سجّل دخول الإدارة لرفع الصور");
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("إعدادات Supabase غير مكتملة");
  const match = /^data:([^;]+);base64,([\s\S]*)$/.exec(String(dataUrl || ""));
  if (!match) throw new Error("صيغة الصورة غير مفهومة");
  const mime = match[1] || "image/jpeg";
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/product-images/${path}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": mime,
      "x-upsert": "false",
    },
    body: bytes,
  });
  if (!response.ok) {
    let reason = "";
    try { reason = await response.text(); } catch { reason = ""; }
    throw new Error(reason || "تعذر رفع الصورة على التخزين");
  }
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}

export function readAdminSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function saveSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

async function request(path, options = {}, token = null) {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("إعدادات Supabase غير مكتملة");
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: { ...headers(token), ...(options.headers || {}) },
  });
  const body = await response.text();
  let data = null;
  try { data = body ? JSON.parse(body) : null; } catch { data = body; }
  if (!response.ok) {
    const message = data?.msg || data?.message || data?.error_description || data?.error || "تعذر الاتصال بقاعدة البيانات";
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

const CUSTOMER_SESSION_KEY = "remontada_customer_session";

export function readCustomerSession() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveCustomerSession(session) {
  if (session) localStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(CUSTOMER_SESSION_KEY);
}

export async function signInCustomerWithGoogle() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("إعدادات تسجيل الدخول غير مكتملة");
  const redirectTo = window.location.origin + window.location.pathname;
  const authorizeUrl = new URL(`${SUPABASE_URL}/auth/v1/authorize`);
  authorizeUrl.searchParams.set("provider", "google");
  authorizeUrl.searchParams.set("redirect_to", redirectTo);
  window.location.assign(authorizeUrl.toString());
}

export async function signInCustomerWithPassword(email, password) {
  const session = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  saveCustomerSession(session);
  return session;
}

export async function signUpCustomerWithPassword(email, password) {
  const data = await request("/auth/v1/signup", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (data?.access_token) saveCustomerSession(data);
  return data;
}

export async function getCurrentCustomer(session) {
  if (!session?.access_token) throw new Error("لا توجد جلسة عميل");
  let activeSession = session;

  const refreshCustomerSession = async () => {
    if (!activeSession.refresh_token) throw new Error("انتهت جلسة الدخول؛ سجّل الدخول بحساب Google مرة أخرى");
    const refreshed = await request("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: activeSession.refresh_token }),
    });
    activeSession = {
      ...activeSession,
      ...refreshed,
      expires_at: refreshed.expires_at || Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600),
    };
    saveCustomerSession(activeSession);
  };

  const expiresAt = Number(activeSession.expires_at || 0);
  if (activeSession.refresh_token && expiresAt && expiresAt <= Math.floor(Date.now() / 1000) + 60) {
    await refreshCustomerSession();
  }

  try {
    const user = await request("/auth/v1/user", { method: "GET" }, activeSession.access_token);
    return { user, session: activeSession };
  } catch (error) {
    // Retry once with the rotating refresh token if the access token was rejected.
    if (![400, 401].includes(error?.status) || !activeSession.refresh_token) throw error;
    await refreshCustomerSession();
    const user = await request("/auth/v1/user", { method: "GET" }, activeSession.access_token);
    return { user, session: activeSession };
  }
}

export async function signOutCustomer(session) {
  try {
    if (session?.access_token) await request("/auth/v1/logout", { method: "POST" }, session.access_token);
  } finally {
    saveCustomerSession(null);
  }
}

export async function signInAdmin(email, password) {
  const session = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const user = await request("/auth/v1/user", { method: "GET" }, session.access_token);
  if (user?.app_metadata?.role !== "admin") {
    await request("/auth/v1/logout", { method: "POST" }, session.access_token).catch(() => {});
    throw new Error("الحساب غير مصرح له بدخول لوحة الإدارة");
  }
  saveSession({ ...session, signed_in_at: Date.now() });
  return { session: { ...session, signed_in_at: Date.now() }, user };
}

// جلسة الإدارة بتتجدد بالـrefresh token بدل ما تطلب الباسورد كل شوية:
// الـaccess token بيخلص بعد ساعة، والـrefresh token بيعيش فترة طويلة. بنجدد قبل الانتهاء
// وبنحفظ الجلسة الجديدة في المتصفح، فاليوزر يفضل مسجل دخول لحد ما الـrefresh token نفسه يخلص.
export async function refreshAdminSession(session: any) {
  if (!session?.refresh_token) return null;
  const refreshed = await request("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  const next = {
    ...session,
    ...refreshed,
    expires_at: refreshed.expires_at || Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600),
  };
  saveSession(next);
  return next;
}

// بيرجّع جلسة صالحة (بيجدد لو قربت تخلص أو لو السيرفر رفض التوكن)
// الجلسة ليها سقف حوالي أسبوع من أول تسجيل دخول، بعدها بنطلب الباسورد تاني.
const ADMIN_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function ensureFreshAdminSession(session: any = readAdminSession(), skewSeconds = 300) {
  if (!session?.access_token) return null;
  if (session.signed_in_at && Date.now() - Number(session.signed_in_at) > ADMIN_SESSION_MAX_AGE_MS) {
    saveSession(null);
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Number(session.expires_at || 0);
  if (session.refresh_token && expiresAt && expiresAt <= now + skewSeconds) {
    try {
      const next = await refreshAdminSession(session);
      if (next) return next;
    } catch {
      return null;
    }
  }
  return session;
}

export async function getCurrentAdmin(session) {
  if (!session?.access_token) return null;
  let active = session;
  try {
    const fresh = await ensureFreshAdminSession(active);
    if (!fresh) return null;
    active = fresh;
    try {
      const user = await request("/auth/v1/user", { method: "GET" }, active.access_token);
      return user?.app_metadata?.role === "admin" ? user : null;
    } catch (error) {
      // لو التوكن اتقبلش رغم إنه لسه في وقته، بنجدد مرة واحدة ونحاول تاني
      if (![400, 401].includes(error?.status) || !active.refresh_token) return null;
      const renewed = await refreshAdminSession(active);
      if (!renewed) return null;
      const user = await request("/auth/v1/user", { method: "GET" }, renewed.access_token);
      return user?.app_metadata?.role === "admin" ? user : null;
    }
  } catch {
    return null;
  }
}

export async function signOutAdmin(session) {
  try {
    if (session?.access_token) await request("/auth/v1/logout", { method: "POST" }, session.access_token);
  } finally {
    saveSession(null);
  }
}

export async function changeAdminPassword(session, password) {
  if (!session?.access_token) throw new Error("سجّل الدخول مرة أخرى");
  await request("/auth/v1/user", {
    method: "PUT",
    body: JSON.stringify({ password }),
  }, session.access_token);
}

// آخر نسخة من صف المتجر اتقرأت — بتُستخدم لمنع إن كتابة قديمة تمسح تعديل أحدث اتحفظ من جهاز تاني.
let storeRowVersion = null;
// نسخة آخر قراءة من public_state — بنستخدمها عشان نعرف إنت غيّرت إيه بالظبط لو حد تاني حفظ بعدك
let storeLoadedSnapshot = null;

// بصمة المنتج من غير الكميات (الكميات مكانها جدول المخزون المركزي، مش المستند)
function productSignature(product) {
  try {
    const clone = JSON.parse(JSON.stringify(product || {}));
    clone.variants = (clone.variants || []).map((variant) => {
      const copy = { ...variant };
      delete copy.stockQty;
      delete copy.lowStockThreshold;
      return copy;
    });
    return JSON.stringify(clone);
  } catch {
    return JSON.stringify(product || {});
  }
}

// دمج تعديلات الإدارة فوق أحدث نسخة من السيرفر: المنتجات اللي إنت غيّرتها تاخد نسختك،
// وأي منتج جديد حد تاني ضافه (زي الكاشير) يفضل موجود
function mergeProducts(baseState, localState, freshState) {
  const base = new Map(((baseState && baseState.products) || []).map((p) => [String(p.id), productSignature(p)]));
  const fresh = new Map(((freshState && freshState.products) || []).map((p) => [String(p.id), p]));
  const local = (localState && localState.products) || [];
  const out = [];
  const used = new Set();
  for (const product of local) {
    const id = String(product.id);
    used.add(id);
    const before = base.get(id);
    const changed = before === undefined || before !== productSignature(product);
    if (changed) out.push(product);
    else out.push(fresh.get(id) || product);
  }
  for (const [id, product] of fresh) {
    if (used.has(id)) continue;
    out.push(product); // منتج جديد من مكان تاني (زي الكاشير) — نسيبه، عمرنا ما نمسح شغل حد
  }
  return out;
}

export async function loadStoreState(session = null) {
  // Public visitors must never request the private_state column.
  const columns = session?.access_token
    ? "id,public_state,private_state,updated_at"
    : "id,public_state,updated_at";
  const rows = await request(
    `/rest/v1/store_state?id=eq.1&select=${columns}`,
    { method: "GET" },
    session?.access_token || null
  );
  const row = rows?.[0] || null;
  storeRowVersion = row?.updated_at || null;
  storeLoadedSnapshot = row?.public_state ? JSON.parse(JSON.stringify(row.public_state)) : null;
  if (!row?.public_state) return row;
  try {
    const stockRows = await request(
      "/rest/v1/inventory_public_stock?select=product_id,variant_id,quantity,sku",
      { method: "GET" },
      session?.access_token || null
    );
    const stock = new Map((stockRows || []).map((item) => [
      String(item.product_id) + ":" + String(item.variant_id), Number(item.quantity || 0)
    ]));
    row.public_state = {
      ...row.public_state,
      products: (row.public_state.products || []).map((product) => ({
        ...product,
        variants: (product.variants || []).map((variant) => ({
          ...variant,
          // لو الصنف لسه مااتسجلش في جدول المخزون المركزي (منتج جديد من الكاشير أو من الإدارة)،
          // نعرض الكمية المحفوظة في بيانات المنتج نفسه بدل ما يظهر «نفد» بالغلط
          stockQty: stock.get(String(product.id) + ":" + String(variant.id)) ?? Math.max(0, Math.floor(Number(variant.stockQty) || 0)),
        })),
      })),
    };
  } catch (error) {
    console.warn("تعذر تحميل المخزون المركزي، سيتم عرض بيانات المتجر المحفوظة مؤقتاً:", error);
  }
  return row;
}

// لما تضيف مقاس/لون جديد من موقع الإدارة: بيتعمل له صف في المخزون المركزي بالكمية اللي كتبتها،
// بس لو مفيش صف ليه أصلًا — عمرنا ما بنكتب فوق كمية موجودة
let lastEnsuredInventory = 0;
export async function ensureProductInventoryRows(session, product) {
  if (!session?.access_token || !product?.id) return 0;
  const now = Date.now();
  if (now - lastEnsuredInventory < 4000) return 0;
  lastEnsuredInventory = now;
  const rows = await request(
    `/rest/v1/inventory_stock?product_id=eq.${encodeURIComponent(String(product.id))}&select=variant_id,quantity`,
    { method: "GET" },
    session.access_token
  );
  const have = new Set((rows || []).map((row) => String(row.variant_id)));
  let created = 0;
  for (const variant of product.variants || []) {
    if (have.has(String(variant.id))) continue;
    const qty = Math.max(0, Math.floor(Number(variant.stockQty) || 0));
    if (qty <= 0) continue;
    try {
      await request("/rest/v1/rpc/inventory_adjust_stock", {
        method: "POST",
        body: JSON.stringify({
          p_product_id: String(product.id),
          p_variant_id: String(variant.id),
          p_product_title: String(product.title || ""),
          p_variant_label: `${variant.size || ""} / ${variant.colorName || ""}`,
          p_sku: variant.sku || variant.variantCode || null,
          p_quantity_delta: qty,
          p_movement_type: "restock",
          p_note: "رصيد افتتاحي من لوحة إدارة الموقع",
        }),
      }, session.access_token);
      created += 1;
    } catch (error) {
      console.warn("تعذر إنشاء صف مخزون للمقاس الجديد:", error);
    }
  }
  return created;
}

export async function setInventoryVariantStock(session, product, variant, quantity, lowStockThreshold) {
  if (!session?.access_token) throw new Error("سجّل دخول الإدارة لتعديل المخزون");
  const currentRows = await request(
    `/rest/v1/inventory_stock?product_id=eq.${encodeURIComponent(String(product.id))}&variant_id=eq.${encodeURIComponent(String(variant.id))}&select=quantity`,
    { method: "GET" },
    session.access_token
  );
  const currentQty = Number(currentRows?.[0]?.quantity || 0);
  const nextQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const delta = nextQty - currentQty;
  if (delta !== 0) {
    await request("/rest/v1/rpc/inventory_adjust_stock", {
      method: "POST",
      body: JSON.stringify({
        p_product_id: String(product.id),
        p_variant_id: String(variant.id),
        p_product_title: String(product.title || ""),
        p_variant_label: `${variant.size || ""} / ${variant.colorName || ""}`,
        p_sku: variant.sku || null,
        p_quantity_delta: delta,
        p_movement_type: delta > 0 ? "restock" : "adjustment",
        p_note: "تعديل مباشر من لوحة إدارة الموقع",
      }),
    }, session.access_token);
  }
  if (nextQty > 0 || currentRows?.length) {
    await request(
      `/rest/v1/inventory_stock?product_id=eq.${encodeURIComponent(String(product.id))}&variant_id=eq.${encodeURIComponent(String(variant.id))}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ low_stock_threshold: Math.max(0, Math.floor(Number(lowStockThreshold) || 0)) }),
      },
      session.access_token
    );
  }
  return nextQty;
}

export async function reserveOnlineInventory(orderId, items, orderData = null) {
  return request("/rest/v1/rpc/inventory_reserve_online_order", {
    method: "POST",
    body: JSON.stringify({
      p_order_id: String(orderId),
      p_items: items.map((item) => ({
        product_id: String(item.productId),
        variant_id: String(item.variantId),
        quantity: Number(item.qty),
        product_title: String(item.productTitle || ""),
      })),
      p_order_data: orderData,
    }),
  });
}

export async function saveStoreState(store, session) {
  if (!session?.access_token) throw new Error("يلزم تسجيل دخول الإدارة لحفظ التغييرات");
  const publicState = {
    theme: store.theme,
    settings: store.settings,
    sports: store.sports,
    categories: store.categories,
    governorates: store.governorates,
    banners: store.banners || [],
    products: store.products,
    promotions: store.promotions,
    coupons: store.coupons,
    reviews: (store.reviews || []).filter((review) => review.isApproved === true),
  };
  const privateState = {
    deliveryAgents: store.deliveryAgents || [],
    orders: store.orders || [],
    customerProfile: store.customerProfile || {},
    reviews: store.reviews || [],
  };
  // قفل تفاؤلي: التعديل يتحفظ بس لو الصف لسه بنفس النسخة اللي اتقرأت.
  // لو حد تاني حفظ قبلك، بنقرا أحدث نسخة ونحط تعديلاتك إنت فوقها بدل ما نضيعها.
  const write = (state, version) => request(
    version
      ? `/rest/v1/store_state?id=eq.1&updated_at=eq.${encodeURIComponent(version)}`
      : "/rest/v1/store_state?id=eq.1",
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ public_state: state, private_state: privateState, updated_at: new Date().toISOString() }),
    },
    session.access_token
  );
  // لو مفيش أي تغيير حقيقي عن آخر نسخة محفوظة، مفيش داعي نكتب على قاعدة البيانات.
  // الكتابة الزايدة كانت بتخلي حفظين يتصادموا من غير سبب وتطلع رسالة خطأ للادمن.
  try {
    if (storeLoadedSnapshot && JSON.stringify(storeLoadedSnapshot) === JSON.stringify(publicState)) {
      return { merged: false, skipped: true };
    }
  } catch { /* لو المقارنة فشلت لأي سبب، نكمل ونحفظ عادي */ }
  let stateToWrite = publicState;
  let version = storeRowVersion;
  let saved = [];
  let merged = false;
  // قفل تفاؤلي مع إعادة محاولة: لو حد تاني حفظ في نفس اللحظة، بنقرا أحدث نسخة
  // ونحط تعديلاتك إنت فوقها ونحاول تاني — بدل ما نرمي خطأ من أول تعارض
  for (let attempt = 0; attempt < 3; attempt += 1) {
    saved = await write(stateToWrite, version);
    if (Array.isArray(saved) && saved.length > 0) break;
    // حد تاني (الكاشير مثلاً) حفظ بعد ما فتحت الصفحة
    const freshRows = await request(
      "/rest/v1/store_state?id=eq.1&select=public_state,updated_at",
      { method: "GET" },
      session.access_token
    );
    const fresh = freshRows?.[0];
    if (!fresh?.public_state) {
      throw new Error("تعذر قراءة أحدث نسخة من المتجر. اعمل تحديث للصفحة وحاول تاني.");
    }
    stateToWrite = { ...publicState, products: mergeProducts(storeLoadedSnapshot, publicState, fresh.public_state) };
    version = fresh.updated_at;
    merged = true;
  }
  if (!Array.isArray(saved) || saved.length === 0) {
    throw new Error("التعديل مااتحفظش: في حفظ تاني حصل في نفس اللحظة. اعمل تحديث للصفحة وحاول تاني.");
  }
  storeLoadedSnapshot = JSON.parse(JSON.stringify(stateToWrite));
  storeRowVersion = saved[0]?.updated_at || new Date().toISOString();
  return { merged };
}

export async function releaseOnlineInventory(orderId) {
  const session = readAdminSession();
  if (!session?.access_token) throw new Error("سجّل دخول الإدارة لإلغاء الطلب وتحرير المخزون");
  return request("/rest/v1/rpc/inventory_release_online_order", {
    method: "POST",
    body: JSON.stringify({ p_order_id: String(orderId) }),
  }, session.access_token);
}
