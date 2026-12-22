import React, { useState, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ShoppingBag, Heart, Search, Shield, Plus, Trash2, Edit3,
  Power, X, Truck, CreditCard, Wallet, Banknote, Zap,
  Package, BarChart3, Percent, Settings, ChevronLeft, Printer,
  SlidersHorizontal, Image as ImageIcon, Upload, Sparkles,
  CheckCircle2, Sun, Moon, User, Eye, Ruler, Star,
  Lock, KeyRound, Camera, CheckSquare, Copy, Download,
  AlertTriangle, Clock, Footprints, Shirt, UserCheck, FileUp,
  RotateCcw, PackageSearch, HelpCircle, MessageCircle, ZoomIn, BarChart2, Menu, MapPin, Pause, Play
} from 'lucide-react';
import { readAdminSession, signInAdmin, signOutAdmin, getCurrentAdmin, ensureFreshAdminSession, readCustomerSession, signInCustomerWithGoogle, signInCustomerWithPassword, signUpCustomerWithPassword, getCurrentCustomer, signOutCustomer, saveCustomerSession, loadStoreState, saveStoreState, changeAdminPassword, reserveOnlineInventory, releaseOnlineInventory, setInventoryVariantStock, ensureProductInventoryRows, uploadImageToStorage } from './lib/supabase';
import { t, pick, getLang, dirAttr, useLang } from './lib/i18n';
import { IMG } from './lib/img';
import TodayMatches from './TodayMatches';
import LeagueTable from './LeagueTable';

// ============================================================================
// 1. الإعدادات الافتراضية النظيفة 100% (بدون أي بيانات وهمية - بداية فارغة)
// ============================================================================

const STORAGE_KEY = 'remontada_sportswear_pro_v6';

// الأرقام العربية (٠-٩) والفارسية (۰-۹) بتتحول لأرقام إنجليزية قبل أي بحث أو مقارنة،
// لأن العميل ساعات بيكتب رقم الطلب أو الموبايل من كيبورد عربي.
const toEnDigits = (v) =>
  String(v ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const ADMIN_MODE = import.meta.env.VITE_APP_MODE === 'admin';
const API_BASE = ADMIN_MODE ? 'https://remontada-sportswear.vercel.app' : '';
const HIDE_PUBLIC_ADMIN = false;
const DEFAULT_CATEGORIES = [
  { id: 'tracksuits', name: 'ترنجات', description: '', icon: '🧥', image: '' },
  { id: 'football-kits', name: 'تيشرتات أندية ومنتخبات', description: '', icon: '⚽', image: '' },
  { id: 'tracks', name: 'تراكات', description: '', icon: '👖', image: '' },
  { id: 'shoes', name: 'أحذية رياضية', description: '', icon: '👟', image: '' },
  { id: 'equipment', name: 'أدوات رياضية', description: '', icon: '🥅', image: '' },
];
const LEGACY_CATEGORY_MAP = { hoodies: 'tracksuits', tshirts: 'football-kits', 'pants-shorts': 'tracks', accessories: 'equipment', bags: 'equipment', socks: 'equipment', jackets: 'tracksuits', kids: 'tracksuits' };


const PRODUCT_CATEGORIES = DEFAULT_CATEGORIES;

// صور أقسام جاهزة (مرفوعة من صاحب المتجر) — تُستخدم لو مفيش صورة مخصصة من لوحة الأدمن
const DEFAULT_HERO_BANNERS = [
  { id: 'banner-default-1', title: '', subtitle: '', image: 'https://raw.githubusercontent.com/alialaakhader-pixel/REMONTADA-SPORTSWEAR/main/456515738_1795534317548662.jpg', cta: 'SHOP NOW', category: 'all' },
  { id: 'banner-default-2', title: 'REMONTADA STORE', subtitle: 'تيشيرتات أندية ومنتخبات — اختار تيشيرتك', subtitleEn: 'Club and national team shirts — pick yours', image: '/hero/banner-shirts.jpg', imageMobile: '/hero/banner-shirts-m.jpg', cta: 'اكتشف التيشيرتات', ctaEn: 'Shop t-shirts', category: 'football-kits' },
  { id: 'banner-default-3', title: 'كل الأحذية في مكان واحد', titleEn: 'Every shoe in one place', subtitle: 'أحذية رياضية لكل ملعب ولكل يوم', subtitleEn: 'Sports shoes for every pitch and every day', image: '/hero/banner-shoes.jpg', imageMobile: '/hero/banner-shoes-m.jpg', cta: 'اكتشف الأحذية', ctaEn: 'Shop shoes', category: 'shoes' },
];

const DEFAULT_CATEGORY_IMAGES = {
  'football-kits': '/categories/tile-football-kits.jpg',
  tracksuits: '/categories/tile-tracksuits.jpg',
  tracks: '/categories/tile-tracks.jpg',
  shoes: '/categories/tile-shoes.jpg',
  equipment: '/categories/tile-equipment.jpg',
};

const DEFAULT_SPORTS = [
  { id: 'sport-football', name: 'كرة القدم', visible: true },
  { id: 'sport-gym', name: 'الجيم واللياقة', visible: true },
  { id: 'sport-running', name: 'الجري', visible: true },
  { id: 'sport-basketball', name: 'كرة السلة', visible: true },
  { id: 'sport-apparel', name: 'ملابس رياضية', visible: true },
  { id: 'sport-accessories', name: 'إكسسوارات', visible: true },
];

const INITIAL_STATE = {
  theme: 'dark', // 'dark' | 'light'
  settings: {
    storeName: 'REMONTADA SPORTSWEAR',
    heroTitle: 'REMONTADA SPORTSWEAR',
    heroSubtitle:
      'أداء رياضي فائق بتصميم مستقبلي — أضف منتجاتك وصورك وعروضك الخاصة من لوحة التحكم لتظهر هنا مباشرة.',
    heroCtaText: 'استكشف التشكيلة',
    customHeroImage: '',
    announcementText: 'شحن مجاني لأي أوردر أكثر من 1500 ج.م 🚛',
    announcementActive: true,
    announcementConfigured: false,
    freeShippingMin: 1500,
    whatsappNumber: '201221855469',
    storeAddress: 'محافظة المنوفية، جنزور، طريق المحطة، بجوار النادي الملكي',
    facebookUrl: 'https://www.facebook.com/share/1CprhnrTwK/',
    instagramUrl: 'https://www.instagram.com/remontada.store22',
    tiktokUrl: 'https://www.tiktok.com/@remontada.store93',
    codEnabled: true,
    cardEnabled: false,
    walletEnabled: false,
    walletNumber: '01151013904',
    instapayEnabled: true,
    instapayHandle: '',
    metaPixelId: '',
    gaMeasurementId: '',
    namePrintingFee: 70,
  },
  // تكاليف الشحن المدفوع حسب المحافظة (إلزامي > 0 ج.م - لا يوجد شحن مجاني)
  governorates: [
    { id: 'gov-cairo', name: 'القاهرة', fee: 65, active: true },
    { id: 'gov-giza', name: 'الجيزة', fee: 65, active: true },
    { id: 'gov-alex', name: 'الإسكندرية', fee: 80, active: true },
    { id: 'gov-menofia', name: 'المنوفية', fee: 75, active: true },
    { id: 'gov-dakahlia', name: 'الدقهلية', fee: 80, active: true },
    { id: 'gov-sharqia', name: 'الشرقية', fee: 80, active: true },
    { id: 'gov-upper', name: 'محافظات الصعيد', fee: 105, active: true },
  ],
  sports: DEFAULT_SPORTS,
  categories: DEFAULT_CATEGORIES,
  // تبدأ فارغة تماماً بدون أي منتجات أو عروض أو تقييمات أو طلبات أو مناديب وهميين
  products: [],
  banners: [],
  promotions: [],
  coupons: [],
  deliveryAgents: [],
  orders: [],
  reviews: [],
  customerProfile: {
    name: '',
    phone: '',
    governorateId: 'gov-cairo',
    city: '',
    address: '',
  },
};

// Normalize persisted and remote data so one malformed/older record cannot crash the storefront.
function normalizeStoreState(candidate, includePrivate = false) {
  const source = candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate : {};
  const objectArray = (value) => Array.isArray(value)
    ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    : [];
  const products = objectArray(source.products).map((product, index) => ({
    ...product,
    id: String(product.id ?? `product-${index}`),
    title: typeof product.title === 'string' ? product.title : '',
    brand: typeof product.brand === 'string' ? product.brand : '',
    basePrice: Number.isFinite(Number(product.basePrice)) ? Number(product.basePrice) : 0,
    // السعر قبل الخصم (اختياري) — بيظهر مشطوب جنب السعر الحالي في صفحة المنتج
    oldPrice: Number.isFinite(Number(product.oldPrice)) && Number(product.oldPrice) > 0 ? Number(product.oldPrice) : 0,
    titleEn: typeof product.titleEn === 'string' ? product.titleEn : '',
    descriptionEn: typeof product.descriptionEn === 'string' ? product.descriptionEn : '',
    variants: objectArray(product.variants).map((variant, variantIndex) => ({
      ...variant,
      id: String(variant.id ?? `${product.id ?? index}-variant-${variantIndex}`),
      stockQty: Number.isFinite(Number(variant.stockQty)) ? Number(variant.stockQty) : 0,
      lowStockThreshold: Number.isFinite(Number(variant.lowStockThreshold)) ? Number(variant.lowStockThreshold) : 3,
    })),
  }));
  {
    const knownCats = objectArray(source.categories).length ? objectArray(source.categories).map((c) => String(c.id ?? '')) : DEFAULT_CATEGORIES.map((c) => c.id);
    products.forEach((pr) => { if (pr.categoryId && !knownCats.includes(pr.categoryId) && LEGACY_CATEGORY_MAP[pr.categoryId] && knownCats.includes(LEGACY_CATEGORY_MAP[pr.categoryId])) pr.categoryId = LEGACY_CATEGORY_MAP[pr.categoryId]; });
  }
  const sourceSettings = source.settings && typeof source.settings === 'object' && !Array.isArray(source.settings)
    ? source.settings : {};
  const customer = source.customerProfile && typeof source.customerProfile === 'object' && !Array.isArray(source.customerProfile)
    ? source.customerProfile : {};

  return {
    ...INITIAL_STATE,
    ...source,
    theme: source.theme === 'light' ? 'light' : 'dark',
    settings: { ...INITIAL_STATE.settings, ...sourceSettings, ...(sourceSettings.announcementConfigured ? {} : { announcementText: INITIAL_STATE.settings.announcementText, announcementActive: true }), freeShippingMin: Number.isFinite(Number(sourceSettings.freeShippingMin)) ? Number(sourceSettings.freeShippingMin) : 1500, walletEnabled: sourceSettings.walletConfigured ? !!sourceSettings.walletEnabled : true, walletNumber: sourceSettings.walletNumber || INITIAL_STATE.settings.walletNumber, instapayEnabled: sourceSettings.instapayEnabled !== false, instapayHandle: String(sourceSettings.instapayHandle || ''), whatsappNumber: String(sourceSettings.whatsappNumber || '').replace(/[^0-9]/g, '') || INITIAL_STATE.settings.whatsappNumber, namePrintingFee: Number(sourceSettings.namePrintingFee) > 0 ? Number(sourceSettings.namePrintingFee) : INITIAL_STATE.settings.namePrintingFee },
    sports: objectArray(source.sports).length
      ? objectArray(source.sports).map((item) => ({ ...item, id: String(item.id ?? ''), name: String(item.name ?? '') }))
      : INITIAL_STATE.sports,
    categories: objectArray(source.categories).length
      ? objectArray(source.categories).map((item) => ({ ...item, id: String(item.id ?? ''), name: String(item.name ?? ''), nameEn: String(item.nameEn ?? ''), description: String(item.description ?? ''), icon: String(item.icon ?? ''), image: String(item.image ?? '') })).filter((item) => item.id && item.name)
      : DEFAULT_CATEGORIES,
    governorates: objectArray(source.governorates).length
      ? objectArray(source.governorates).map((item) => ({
          ...item, id: String(item.id ?? ''), name: String(item.name ?? ''),
          fee: Number.isFinite(Number(item.fee)) ? Number(item.fee) : 0,
        }))
      : INITIAL_STATE.governorates,
    products,
    banners: objectArray(source.banners).filter((b) => b && b.image).map((b) => ({
      id: String(b.id || ''),
      title: String(b.title ?? ''),
      subtitle: String(b.subtitle ?? ''),
      image: String(b.image || ''),
      imageMobile: String(b.imageMobile || ''),
      cta: String(b.cta || t("تسوق الآن")),
      titleEn: String(b.titleEn ?? ''),
      subtitleEn: String(b.subtitleEn ?? ''),
      ctaEn: String(b.ctaEn ?? ''),
      category: String(b.category || 'all'),
    })),
    promotions: objectArray(source.promotions),
    coupons: objectArray(source.coupons),
    reviews: objectArray(source.reviews),
    orders: includePrivate ? objectArray(source.orders) : [],
    deliveryAgents: includePrivate ? objectArray(source.deliveryAgents) : [],
    customerProfile: includePrivate ? { ...INITIAL_STATE.customerProfile, ...customer } : INITIAL_STATE.customerProfile,
  };
}

// ============================================================================
// 2. دوال مساعدة: ضغط الصور، التسعير بالجنيه المصري، المقاسات، والتقييمات
// ============================================================================

function formatEGP(amount) {
  const num = Number(amount || 0);
  if (getLang() === 'en') {
    return `${num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} EGP`;
  }
  return `${num.toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;
}

// اسم المحافظة + المدينة بلغة الموقع (الفاصلة العربية في العربي، وفاصلة عادية في الإنجليزي)
function placeLabel(governorate, city) {
  const gov = t(governorate || '');
  const town = String(city || '').trim();
  if (!town) return gov;
  return `${gov}${getLang() === 'en' ? ', ' : '، '}${town}`;
}

// ضغط وتصغير الصور تلقائياً عبر Canvas قبل الحفظ لتسريع المتجر وتقليل المساحة
function compressImageFile(file, maxDimension = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(t("تعذر قراءة ملف الصورة")));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error(t("صيغة الصورة غير مدعومة")));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// نفس الضغط القديم، بس الصورة بتترفع على التخزين وبنحفظ الرابط بدل base64
async function compressAndUploadImage(file, maxDimension = 960, quality = 0.78, folder = 'products') {
  const dataUrl = await compressImageFile(file, maxDimension, quality);
  const session = readAdminSession();
  if (!session?.access_token) throw new Error('سجّل دخول الإدارة الأول عشان الصور تترفع');
  return uploadImageToStorage(session, dataUrl, folder);
}

function getEffectivePrice(basePrice, productId, sportId, promotions) {
  const now = new Date();
  let bestPrice = Number(basePrice || 0);
  let activePromo = null;

  for (const promo of promotions) {
    if (!promo.isActive) continue;
    if (promo.startsAt && now < new Date(promo.startsAt)) continue;
    if (promo.endsAt && now > new Date(promo.endsAt)) continue;

    const matches =
      promo.scope === 'all' ||
      (promo.scope === 'product' && promo.targetId === productId) ||
      (promo.scope === 'sport' && sportId && promo.targetId === sportId);

    if (!matches) continue;

    const candidate =
      promo.discountType === 'percentage'
        ? Math.max(0, basePrice * (1 - Number(promo.discountValue) / 100))
        : Math.max(0, basePrice - Number(promo.discountValue));

    if (candidate < bestPrice) {
      bestPrice = candidate;
      activePromo = promo;
    }
  }

  const hasDiscount = bestPrice < basePrice && basePrice > 0;
  const discountPercent = hasDiscount ? Math.round(((basePrice - bestPrice) / basePrice) * 100) : 0;

  return {
    finalPrice: Math.round(bestPrice * 100) / 100,
    hasDiscount,
    discountPercent,
    activePromo,
  };
}

// حاسبة المقاسات المتقدمة: الملابس الرياضية (طول + وزن + قصة) + الأحذية (طول القدم سم)
function recommendApparelSize(heightCm, weightKg, fitType = 'regular') {
  const h = Number(heightCm);
  const w = Number(weightKg);
  if (!h || !w || h < 100 || h > 230 || w < 25 || w > 200) return null;

  let score = w * 0.62 + (h - 150) * 0.45;
  if (fitType === 'slim') score += 3;
  if (fitType === 'oversized') score += 6;

  let size = 'M';
  let chestRange = t("96 - 101 سم");
  let waistRange = t("81 - 86 سم");

  if (score < 46) {
    size = 'XS';
    chestRange = t("84 - 89 سم");
    waistRange = t("69 - 74 سم");
  } else if (score < 54) {
    size = 'S';
    chestRange = t("90 - 95 سم");
    waistRange = t("75 - 80 سم");
  } else if (score < 64) {
    size = 'M';
    chestRange = t("96 - 101 سم");
    waistRange = t("81 - 86 سم");
  } else if (score < 75) {
    size = 'L';
    chestRange = t("102 - 108 سم");
    waistRange = t("87 - 93 سم");
  } else if (score < 88) {
    size = 'XL';
    chestRange = t("109 - 116 سم");
    waistRange = t("94 - 101 سم");
  } else {
    size = 'XXL';
    chestRange = t("117 - 125 سم");
    waistRange = t("102 - 110 سم");
  }

  return {
    size,
    chestRange,
    waistRange,
    note:
      fitType === 'slim'
        ? t("قصة رياضية ضيقة تمنح ثباتاً عالياً أثناء الجري والتدريب")
        : fitType === 'oversized'
        ? t("قصة واسعة عصرية مريحة للحركة والاستشفاء")
        : t("قصة قياسية متوازنة لجميع التمارين اليومية"),
  };
}

function recommendFootwearSize(footLengthCm) {
  const cm = Number(footLengthCm);
  if (!cm || cm < 18 || cm > 33) return null;

  const table = [
    { maxCm: 22.5, eu: '36', advice: t("مناسب للأقدام الصغيرة بمساحة أمامية مريحة") },
    { maxCm: 23.5, eu: '37.5', advice: t("توازن مثالي للثبات الجانبي في الملاعب") },
    { maxCm: 24.2, eu: '38.5', advice: t("يوفر 0.5 سم مساحة تمدد أثناء الجري") },
    { maxCm: 25.0, eu: '40', advice: t("مقاس قياسي مريح لجوارب التدريب السميكة") },
    { maxCm: 25.8, eu: '41', advice: t("مثالي للانطلاق السريع وتغيير الاتجاه") },
    { maxCm: 26.5, eu: '42', advice: t("الأكثر ملاءمة مع مساحة كافية لأصابع القدم") },
    { maxCm: 27.3, eu: '43', advice: t("يوفر تهوية وراحة مستمرة في الجري الطويل") },
    { maxCm: 28.0, eu: '44', advice: t("دعم كامل للكعب ومشط القدم") },
    { maxCm: 28.8, eu: '45', advice: t("مقاس واسع مريح للتمارين عالية الكثافة") },
    { maxCm: 33.0, eu: '46', advice: t("أقصى ثبات وراحة للمقاسات الكبيرة") },
  ];

  const found = table.find((row) => cm <= row.maxCm) || table[table.length - 1];
  return {
    euSize: found.eu,
    cm,
    advice: found.advice,
  };
}

function getProductRatingStats(productId, reviews) {
  const productReviews = reviews.filter((r) => r.productId === productId);
  if (productReviews.length === 0) {
    return { avg: 0, count: 0, items: [] };
  }
  const sum = productReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
  const avg = Math.round((sum / productReviews.length) * 10) / 10;
  return { avg, count: productReviews.length, items: productReviews };
}

function getRemainingTimeLabel(endsAt) {
  if (!endsAt) return null;
  const diff = new Date(endsAt).getTime() - Date.now();
  if (diff <= 0) return t("انتهى العرض");
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  if (days > 0) return t('متبقي {0} يوم و {1} ساعة', days, hours);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  return t('متبقي {0} ساعة و {1} دقيقة', hours, mins);
}

// ============================================================================
// 3. شعار REMONTADA الرسمي (الوعل الهندسي Low-Poly الأزرق الكهربائي النيوني)
// ============================================================================

const RemontadaOfficialLogo = ({ variant = 'header', customImage = '', isLight = false }) => {
  const isHero = variant === 'hero';
  return (
    <div className={`inline-flex select-none items-center ${isHero ? 'flex-col' : ''}`}>
      <div
        role="img"
        aria-label="Remontada Store"
        className={`shrink-0 bg-no-repeat ${isHero ? 'h-28 w-[350px] max-w-full' : 'h-[29px] w-[118px] [--ls:0.536] min-[400px]:h-[37px] min-[400px]:w-[150px] min-[400px]:[--ls:0.682] sm:h-[54px] sm:w-[220px] sm:[--ls:1]'}`}
        style={{
          backgroundImage: "url('https://raw.githubusercontent.com/alialaakhader-pixel/REMONTADA-SPORTSWEAR/main/remontada-header-reference-1.webp')",
          backgroundSize: 'calc(768px * var(--ls, 1)) calc(110px * var(--ls, 1))',
          backgroundPosition: 'calc(-50px * var(--ls, 1)) calc(-22px * var(--ls, 1))',
          backgroundColor: 'transparent',
          borderRadius: '8px',
        }}
      />
    </div>
  );
};

// ============================================================================
// 4. التطبيق الرئيسي المتكامل
// ============================================================================

export default function App() {
  const [store, setStore] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return normalizeStoreState(parsed);
      }
    } catch (e) {
      console.error(e);
    }
    return INITIAL_STATE;
  });
  const [adminSession, setAdminSession] = useState(() => readAdminSession());
  const [customerSession, setCustomerSession] = useState(() => readCustomerSession());
  const [customerUser, setCustomerUser] = useState(null);
  const [customerAuthLoading, setCustomerAuthLoading] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [dbReady, setDbReady] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  // حالة الحفظ على الموقع: لو فشل لازم يبان مش يتكتب في الكونسول بس
  const [saveState, setSaveState] = useState({ state: 'idle', at: '', message: '' });
  // لغة الموقع: عربي (افتراضي) أو إنجليزي — الاختيار محفوظ على جهاز الزائر
  const [lang, applyLang] = useLang();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let observer = null;
    const seen = new WeakSet();
    const scan = () => {
      const targets = Array.from(document.querySelectorAll('.rm-reveal:not(.is-in)'));
      if (targets.length === 0) return;
      if (!('IntersectionObserver' in window)) {
        targets.forEach((el) => el.classList.add('is-in'));
        return;
      }
      if (!observer) {
        observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-in');
              observer.unobserve(entry.target);
            }
          });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
      }
      targets.forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        observer.observe(el);
      });
    };
    scan();
    const lateScan = window.setTimeout(scan, 500);
    // أي قسم بيتضاف بعد كده (تغيير صفحة/قسم) لازم يترصد برضه
    let mo = null;
    let pending = 0;
    if ('MutationObserver' in window) {
      // مخنوقة بـ rAF عشان ما تعملش لاج مع أي إعادة رسم
      mo = new MutationObserver(() => {
        if (pending) return;
        pending = window.requestAnimationFrame(() => {
          pending = 0;
          scan();
        });
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      window.clearTimeout(lateScan);
      if (pending) window.cancelAnimationFrame(pending);
      if (mo) mo.disconnect();
      if (observer) observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    if (!accessToken) return;
    const expiresIn = Number(params.get('expires_in') || 3600);
    const session = {
      access_token: accessToken,
      refresh_token: params.get('refresh_token') || '',
      token_type: params.get('token_type') || 'bearer',
      expires_in: expiresIn,
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    };
    saveCustomerSession(session);
    setCustomerSession(session);
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  }, []);

  useEffect(() => {
    let active = true;
    if (!customerSession?.access_token) {
      setCustomerUser(null);
      return () => { active = false; };
    }
    (async () => {
      try {
        const result = await getCurrentCustomer(customerSession);
        if (active) {
          setCustomerSession(result.session);
          setCustomerUser(result.user);
        }
      } catch (error) {
        console.error(t("تعذر استعادة جلسة العميل:"), error);
        // Keep the saved session through temporary network/server failures.
        // Clear it only when Supabase explicitly rejects the stored credentials.
        const invalidSession = [400, 401, 403].includes(error?.status);
        if (invalidSession) saveCustomerSession(null);
        if (active) {
          if (invalidSession) setCustomerSession(null);
          setCustomerUser(null);
        }
      }
    })();
    return () => { active = false; };
  }, [customerSession?.access_token]);

  useEffect(() => {
    try {
      const safeStore = {
        ...store,
        orders: [],
        deliveryAgents: [],
        customerProfile: INITIAL_STATE.customerProfile,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeStore));
    } catch (e) {
      console.error(t("تعذر الحفظ المحلي:"), e);
    }
  }, [store]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const row = await loadStoreState();
        if (active && row?.public_state) {
          setStore((prev) => normalizeStoreState({ ...prev, ...row.public_state }));
        }
      } catch (e) {
        console.error(t("تعذر تحميل بيانات المتجر من Supabase:"), e);
      } finally {
        if (active) setDbReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!adminSession?.access_token) return () => { active = false; };
    setDbReady(false);
    (async () => {
      try {
        // بنجدد الجلسة الأول لو الـaccess token قرب يخلص، عشان الفتحة الجديدة متطلبش باسورد
        const freshSession = await ensureFreshAdminSession(adminSession);
        const user = freshSession ? await getCurrentAdmin(freshSession) : null;
        if (!user || !freshSession) {
          await signOutAdmin(adminSession);
          if (active) {
            setAdminSession(null);
            setAdminUser(null);
            setAdminUnlocked(false);
          }
          return;
        }
        if (freshSession.access_token !== adminSession.access_token && active) setAdminSession(freshSession);
        const row = await loadStoreState(freshSession);
        if (active) {
          setAdminUser(user);
          if (row?.public_state) {
            setStore((prev) => normalizeStoreState({ ...prev, ...row.public_state, ...(row.private_state || {}) }, true));
          }
          setAdminUnlocked(true);
        }
      } catch (e) {
        console.error(t("تعذر استعادة جلسة الإدارة:"), e);
        if (active) {
          setAdminSession(null);
          setAdminUser(null);
          setAdminUnlocked(false);
        }
      } finally {
        if (active) setDbReady(true);
      }
    })();
    return () => { active = false; };
  }, [adminSession]);

  useEffect(() => {
    if (!dbReady || !adminSession?.access_token || !adminUnlocked) return;
    let alive = true;
    setSaveState((prev) => ({ ...prev, state: 'saving' }));
    saveStoreState(store, adminSession).then(() => {
      if (alive) setSaveState({ state: 'saved', at: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }), message: '' });
    }).catch((e) => {
      console.error(t("تعذر حفظ التغييرات في Supabase:"), e);
      if (alive) setSaveState({ state: 'error', at: '', message: String(e?.message || e || '') });
    });
    return () => { alive = false; };
  }, [store, adminSession, adminUnlocked, dbReady]);

  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Chakra+Petch:wght@600;700;800&display=swap';
    document.head.appendChild(link);
  }, []);

  // عناصر المنيو بتتحكم من إعدادات الإدارة
  const menuOn = (key) => (store.settings?.menuItems?.[key] ?? true) !== false;

  // الصفحات: 'home' | 'shop' | 'account' | 'courier' | 'admin'
  const [activePage, setActivePage] = useState(() => {
    if (ADMIN_MODE) return 'admin';
    try {
      return sessionStorage.getItem('remontada_auth_return_page') || 'home';
    } catch {
      return 'home';
    }
  });
  // أي تنقّل بين الصفحات يبدأ من أول الصفحة — كان العميل لو ضغط الحساب وهو نازل في الصفحة يشوف منطقة فاضية (شاشة سودا)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [activePage]);

  // المتجر بيفضل غامق دايماً للعميل — مفيش سويتش في واجهة العميل ومفيش تفضيل محفوظ يغيّره.
  // الوضع الفاتح مسموح في لوحة الإدارة بس.
  const isLight = store.theme === 'light' && activePage === 'admin';

  // ثيم المتجر للزائر: أبيض (افتراضي) أو كحلي — بيتحفظ على جهازه، ولوحة الإدارة على حالها.
  const [storeTheme, setStoreTheme] = useState(() => {
    try {
      return localStorage.getItem('remontada_store_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const light = activePage !== 'admin' && storeTheme !== 'dark';
    document.documentElement.classList.toggle('store-light', light);
    try { localStorage.setItem('remontada_store_theme', storeTheme); } catch { /* مش مشكلة */ }
  }, [activePage, storeTheme]);

  // تجديد صامت لجلسة الإدارة طول ما اللوحة مفتوحة (كل 20 دقيقة وعند الرجوع للتاب)،
  // فالـaccess token مبيخلصش واليوزر مش بيتطلب منه باسورد إلا بعد ما الـrefresh token يخلص.
  useEffect(() => {
    if (!adminSession?.refresh_token) return () => {};
    let cancelled = false;
    const renew = async () => {
      try {
        const before = readAdminSession();
        const fresh = await ensureFreshAdminSession(before, 600);
        if (!cancelled && fresh && before && fresh.access_token !== before.access_token) setAdminSession(fresh);
      } catch {
        /* لو التجديد فشل، أول طلب هيطلب تسجيل دخول تاني */
      }
    };
    const id = setInterval(renew, 20 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') renew(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [adminSession?.refresh_token]);

  const [adminTab, setAdminTab] = useState('products'); // 'products' | 'promotions' | 'orders' | 'agents' | 'shipping' | 'security'

  const handleAdminLogin = async (email, password) => {
    const { session, user } = await signInAdmin(email, password);
    setAdminSession(session);
    setAdminUser(user);
    return user;
  };

  const handleCustomerGoogleLogin = async () => {
    setCustomerAuthLoading(true);
    try {
      await signInCustomerWithGoogle();
    } catch (error) {
      setCustomerAuthLoading(false);
      notify(error?.message || t("تعذر بدء تسجيل الدخول بحساب Google"));
    }
  };

  const handleCustomerPasswordAuth = async (mode, email, password) => {
    if (mode === 'signup') {
      const created = await signUpCustomerWithPassword(email, password);
      if (created?.access_token) {
        setCustomerSession(readCustomerSession());
        notify(t("تم إنشاء الحساب وتسجيل الدخول"));
      } else {
        notify(t("تم إنشاء الحساب. افتح رسالة التأكيد في بريدك ثم سجّل الدخول"));
      }
      return;
    }
    await signInCustomerWithPassword(email, password);
    setCustomerSession(readCustomerSession());
    notify(t("تم تسجيل الدخول"));
  };

  const handleCustomerLogout = async () => {
    try {
      await signOutCustomer(customerSession);
    } finally {
      setCustomerSession(null);
      setCustomerUser(null);
      notify(t("تم تسجيل الخروج من حساب العميل"));
    }
  };

  const handleAdminLogout = async () => {
    await signOutAdmin(adminSession);
    setAdminSession(null);
    setAdminUser(null);
    setAdminUnlocked(false);
    setStore((prev) => ({
      ...prev,
      orders: [],
      deliveryAgents: [],
      customerProfile: INITIAL_STATE.customerProfile,
    }));
  };

  const handleAdminPasswordChange = async (password) => {
    await changeAdminPassword(adminSession, password);
  };

  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('remontada_cart_v1') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('remontada_wishlist_v1') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  // Persist cart and wishlist across the full-page Google OAuth redirect.
  useEffect(() => {
    try {
      localStorage.setItem('remontada_cart_v1', JSON.stringify(cart));
    } catch (error) {
      console.warn(t("تعذر حفظ سلة التسوق محلياً:"), error);
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('remontada_wishlist_v1', JSON.stringify(wishlist));
    } catch (error) {
      console.warn(t("تعذر حفظ المفضلة محلياً:"), error);
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      if (activePage === 'account') sessionStorage.setItem('remontada_auth_return_page', 'account');
      else sessionStorage.removeItem('remontada_auth_return_page');
    } catch (error) {
      console.warn(t("تعذر حفظ صفحة الرجوع:"), error);
    }
  }, [activePage]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('rm:update-available', onUpdate);
    return () => window.removeEventListener('rm:update-available', onUpdate);
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedProductModal, setSelectedProductModalState] = useState(null);
  const [recentIds, setRecentIds] = useState(() => { try { return JSON.parse(localStorage.getItem('remontada_recent') || '[]'); } catch { return []; } });
  const [bestsellerTitles, setBestsellerTitles] = useState([]);
  useEffect(() => {
    fetch('/api/bestsellers').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && Array.isArray(d.top)) setBestsellerTitles(d.top); }).catch(() => {});
  }, []);
  // الخزانة: ترتيب المنتجات بالأكثر مبيعًا من فواتير الكاشير الحقيقية (أرقام مبيعات مجمّعة، بدون أي بيانات عملاء)
  const [wardrobeIds, setWardrobeIds] = useState([]);
  useEffect(() => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    fetch(`${url}/rest/v1/rpc/public_bestsellers`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_days: 120, p_limit: 12 }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d)) setWardrobeIds(d.map((x) => String(x.product_id))); })
      .catch(() => {});
  }, []);
  // SEO: عنوان الصفحة وبيانات منتج منظمة (JSON-LD) عند فتح منتج
  useEffect(() => {
    const base = t("REMONTADA SPORTSWEAR — عش الشغف");
    let el = document.getElementById('product-jsonld');
    if (!selectedProductModal) { document.title = base; if (el) el.remove(); return; }
    const p = selectedProductModal;
    document.title = `${p.title} | REMONTADA SPORTSWEAR`;
    const inStock = (p.variants || []).some((v) => Number(v.stockQty) > 0);
    const data = { '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.description || p.title, brand: { '@type': 'Brand', name: p.brand || 'REMONTADA' },
      offers: { '@type': 'Offer', priceCurrency: 'EGP', price: String(p.basePrice), availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: `${window.location.origin}/#/p/${p.id}` } };
    const img = p.images?.[0];
    if (img && /^https?:/.test(img)) data.image = img;
    if (!el) { el = document.createElement('script'); el.id = 'product-jsonld'; el.type = 'application/ld+json'; document.head.appendChild(el); }
    el.textContent = JSON.stringify(data);
  }, [selectedProductModal]);
  // تسجيل "شفتها مؤخرًا" لأي منتج يُفتح، بما فيها روابط المشاركة
  useEffect(() => {
    if (!selectedProductModal) return;
    try {
      const cur = JSON.parse(localStorage.getItem('remontada_recent') || '[]').filter((id) => id !== selectedProductModal.id);
      cur.unshift(selectedProductModal.id);
      localStorage.setItem('remontada_recent', JSON.stringify(cur.slice(0, 8)));
      setRecentIds(cur.slice(0, 8));
    } catch { /* ignore */ }
  }, [selectedProductModal]);
  // يفتح المنتج ويحدّث الرابط ليكون قابلاً للمشاركة (#/p/<id>)
  useEffect(() => {
    if (ADMIN_MODE) {
      document.body.classList.add('admin-mode');
      document.title = t("لوحة إدارة ريمونتادا");
    }
  }, []);
  useEffect(() => {
    if (ADMIN_MODE && activePage !== 'admin') setActivePage('admin');
    if (!ADMIN_MODE && HIDE_PUBLIC_ADMIN && activePage === 'admin') setActivePage('home');
  }, [activePage]);
  const pageRef = useRef(activePage);
  pageRef.current = activePage;
  const productsRef = useRef(store.products);
  productsRef.current = store.products;
  const histInit = useRef(false);
  const keyCounter = useRef(0);
  const curKey = useRef(0);
  const scrollMap = useRef({});
  const nextKey = () => { keyCounter.current += 1; curKey.current = keyCounter.current; scrollMap.current[curKey.current] = window.scrollY; return keyCounter.current; };
  useEffect(() => {
    const onScroll = () => { scrollMap.current[curKey.current] = window.scrollY; };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // زر الرجوع: كل صفحة/منتج/سلة تضيف خطوة في سجل المتصفح فيرجع المستخدم خطوة داخل الموقع بدل الخروج
  useEffect(() => {
    try {
      if (!histInit.current) {
        histInit.current = true;
        history.replaceState({ ...(history.state || {}), page: activePage, k: nextKey() }, '');
        return;
      }
      if (history.state?.page === activePage) return;
      history.pushState({ page: activePage, k: nextKey() }, '', window.location.pathname + window.location.search);
    } catch { /* ignore */ }
  }, [activePage]);
  useEffect(() => {
    try {
      if (isCartOpen && !history.state?.cart) history.pushState({ page: pageRef.current, cart: true, k: nextKey() }, '');
    } catch { /* ignore */ }
  }, [isCartOpen]);
  // السماح بالتنبيه/التحديث التلقائي فقط في الصفحات الآمنة (الرئيسية والأقسام) وبدون سلة مفتوحة
  useEffect(() => {
    const safePage = activePage === 'home' || String(activePage).startsWith('category-');
    window.__rmAllowAutoUpdate = safePage && !isCartOpen;
  }, [activePage, isCartOpen]);
  useEffect(() => {
    const onPop = (e) => {
      const st = e.state || {};
      const page = st.page || 'home';
      if (st.k) curKey.current = st.k;
      const y = scrollMap.current[st.k] || 0;
      [30, 150, 400].forEach((ms) => setTimeout(() => window.scrollTo(0, y), ms));
      setActivePage(page);
      setIsCartOpen(!!st.cart);
      setMenuOpen(false);
      const prod = st.p ? (productsRef.current || []).find((x) => String(x.id) === String(st.p)) : null;
      setSelectedProductModalState(prod || null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // رابط الإدارة المخفي: /#/admin  وعامل التوصيل: /#/courier
  useEffect(() => {
    const route = () => {
      if (window.location.hash === '#/admin' && (ADMIN_MODE || !HIDE_PUBLIC_ADMIN)) setActivePage('admin');
    };
    route();
    window.addEventListener('hashchange', route);
    return () => window.removeEventListener('hashchange', route);
  }, []);
  const setSelectedProductModal = (p) => {
    setSelectedProductModalState(p);
    try {
      if (p) history.pushState({ page: pageRef.current, p: p.id, k: nextKey() }, '', `#/p/${p.id}`);
      else if (window.location.hash.startsWith('#/p/')) history.replaceState({ page: pageRef.current, k: curKey.current }, '', window.location.pathname + window.location.search);
    } catch { /* ignore */ }
  };
  // فتح منتج مباشرة من رابط مشاركة
  useEffect(() => {
    const openFromHash = () => {
      const m = window.location.hash.match(/^#\/p\/(.+)$/);
      if (!m) return;
      const p = (store.products || []).find((x) => String(x.id) === m[1]);
      if (p) setSelectedProductModalState(p);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [store.products]);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [toast, setToast] = useState('');

  // البحث والفلاتر
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchSuggestions = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    if (!q) return [];
    const cats = store.categories || PRODUCT_CATEGORIES;
    return (store.products || [])
      .filter((p) => p && p.isActive !== false)
      .filter((p) => {
        const cat = cats.find((c) => c.id === p.categoryId);
        return [p.title, p.brand, p.description, cat && cat.name].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
      })
      .slice(0, 6);
  }, [searchQuery, store.products, store.categories]);
  const [filterSport, setFilterSport] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterGender, setFilterGender] = useState('all');
  const [filterDiscountOnly, setFilterDiscountOnly] = useState(false);
  const [filterSize, setFilterSize] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  };

  const toggleTheme = () => {
    setStore((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const activePromotions = useMemo(() => {
    const now = new Date();
    return store.promotions.filter((p) => {
      if (!p.isActive) return false;
      if (p.startsAt && now < new Date(p.startsAt)) return false;
      if (p.endsAt && now > new Date(p.endsAt)) return false;
      return true;
    });
  }, [store.promotions]);


  const waDigits = getWhatsAppDigits(store.settings);
  const storeAddress = String(store.settings.storeAddress || INITIAL_STATE.settings.storeAddress || '').trim();
  const storeMapUrl = storeAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${storeAddress}، مصر`)}`
    : '';

  // طلبات عدّى عليها يومين أو أكثر وماتسلمتش - تنبيه للإدارة
  const staleOrders = useMemo(() => store.orders.filter((o) =>
    o.status !== 'تم التسليم' && o.status !== 'ملغي' && o.createdAt &&
    (Date.now() - new Date(o.createdAt).getTime()) > 48 * 60 * 60 * 1000
  ), [store.orders]);

  const cartDetails = useMemo(() => {
    return cart
      .map((item) => {
        const product = store.products.find((p) => p.id === item.productId);
        if (!product) return null;
        const variant = product.variants.find((v) => v.id === item.variantId) || product.variants[0];
        const pricing = getEffectivePrice(product.basePrice, product.id, product.sportId, store.promotions);
        return {
          ...item,
          product,
          variant,
          unitPrice: pricing.finalPrice,
          originalPrice: product.basePrice,
          hasDiscount: pricing.hasDiscount,
          lineTotal: pricing.finalPrice * item.qty,
        };
      })
      .filter(Boolean);
  }, [cart, store.products, store.promotions]);

  const cartSubtotal = useMemo(
    () => cartDetails.reduce((acc, i) => acc + i.lineTotal, 0),
    [cartDetails]
  );

  const totalCartCount = useMemo(
    () => cartDetails.reduce((acc, i) => acc + i.qty, 0),
    [cartDetails]
  );

  const handleAddToCart = (productId, variantId = null, qty = 1) => {
    const product = store.products.find((p) => p.id === productId);
    if (!product) return;

    const chosenVariant = variantId
      ? product.variants.find((v) => v.id === variantId)
      : product.variants.find((v) => Number(v.stockQty) > 0) || product.variants[0];

    if (!chosenVariant || Number(chosenVariant.stockQty) <= 0) {
      notify(t("هذا المقاس غير متوفر حالياً بالمخزون"));
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === productId && i.variantId === chosenVariant.id);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          qty: Math.min(Number(chosenVariant.stockQty), updated[idx].qty + qty),
        };
        return updated;
      }
      return [
        ...prev,
        { productId, variantId: chosenVariant.id, qty: Math.min(Number(chosenVariant.stockQty), qty) },
      ];
    });

    notify(t('تمت إضافة "{0}" إلى السلة', product.title));
  };

  // إعادة طلب منتجات طلب سابق: يطابق بالمعرف ثم بالاسم، ويتخطى غير المتوفر
  const handleBuyAgain = (items) => {
    const added = [];
    const skipped = [];
    for (const it of items || []) {
      const title = it.productTitle || it.t || '';
      const product = store.products.find((p) => p.id === (it.productId || it.pi))
        || store.products.find((p) => p.title === title);
      if (!product || product.isActive === false) { if (title) skipped.push(title); continue; }
      const variant = product.variants.find((v) => v.id === (it.variantId || it.vi))
        || product.variants.find((v) => String(v.size) === String(it.size || it.s) && Number(v.stockQty) > 0)
        || product.variants.find((v) => Number(v.stockQty) > 0);
      if (!variant || Number(variant.stockQty) <= 0) { skipped.push(product.title); continue; }
      const qty = Math.max(1, Math.min(Number(it.qty ?? it.q) || 1, Number(variant.stockQty)));
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.productId === product.id && i.variantId === variant.id);
        if (idx > -1) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], qty: Math.min(Number(variant.stockQty), updated[idx].qty + qty) };
          return updated;
        }
        return [...prev, { productId: product.id, variantId: variant.id, qty }];
      });
      added.push(product.title);
    }
    if (added.length > 0) {
      notify(t('رجّعنا {0} منتج للسلة — راجع السلة وأكمل طلبك', added.length));
      setIsCartOpen(true);
    }
    if (skipped.length > 0) notify(t('غير متوفر حالياً: {0}', skipped.join(getLang() === 'en' ? ', ' : '، ')));
    if (added.length === 0 && skipped.length === 0) notify(t("لا توجد منتجات في هذا الطلب"));
  };

  const toggleWishlist = (productId) => {
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const filteredProducts = useMemo(() => {
    return store.products
      .filter((p) => {
        if (!p.isActive) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const cats = store.categories || PRODUCT_CATEGORIES;
          const cat = cats.find((c) => c.id === p.categoryId);
          const hay = [p.title, p.brand, p.description, cat && cat.name].filter(Boolean).map((v) => String(v).toLowerCase());
          if (!hay.some((v) => v.includes(q))) return false;
        }
        if (filterSport !== 'all' && p.sportId !== filterSport) return false;
        if (filterCategory !== 'all' && (p.categoryId || 'other') !== filterCategory) return false;
        if (filterGender !== 'all' && p.gender !== filterGender) return false;
        if (filterSize !== 'all' && !(p.variants || []).some((variant) => String(variant.size) === String(filterSize) && Number(variant.stockQty) > 0)) return false;
        const effectivePrice = getEffectivePrice(p.basePrice, p.id, p.sportId, store.promotions).finalPrice;
        if (minPrice !== '' && effectivePrice < Number(minPrice)) return false;
        if (maxPrice !== '' && effectivePrice > Number(maxPrice)) return false;
        if (filterDiscountOnly) {
          const pr = getEffectivePrice(p.basePrice, p.id, p.sportId, store.promotions);
          if (!pr.hasDiscount) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pa = getEffectivePrice(a.basePrice, a.id, a.sportId, store.promotions).finalPrice;
        const pb = getEffectivePrice(b.basePrice, b.id, b.sportId, store.promotions).finalPrice;
        if (sortBy === 'price-asc') return pa - pb;
        if (sortBy === 'price-desc') return pb - pa;
        if (sortBy === 'top-rated') {
          return (
            getProductRatingStats(b.id, store.reviews).avg -
            getProductRatingStats(a.id, store.reviews).avg
          );
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [store.products, store.promotions, store.reviews, searchQuery, filterSport, filterCategory, filterGender, filterDiscountOnly, filterSize, minPrice, maxPrice, sortBy]);

  return (
    <div
      dir={dirAttr()}
      style={{ fontFamily: "'Cairo', sans-serif" }}
      className={`min-h-screen transition-colors duration-300 selection:bg-[#0066FF] selection:text-[#0A192F] ${
        isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
      }`}
    >
      {/* إشعار عائم بالأزرق الكهربائي النيوني فقط */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[300] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-[#0066FF] bg-[#0A192F] px-5 py-3.5 text-xs font-extrabold text-white shadow-[0_0_28px_rgba(0,212,255,0.55)]">
          <Zap className="h-4 w-4 text-[#0066FF]" />
          <span>{toast}</span>
        </div>
      )}

      {updateReady && (
        <button
          onClick={() => window.location.reload()}
          className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-full border border-[#0066FF]/40 bg-[#0A192F] px-4 py-2.5 text-[11px] font-black text-white shadow-2xl"
        >
          <RotateCcw className="h-3.5 w-3.5" />{t("فيه نسخة أحدث من المتجر — اضغط للتحديث")}</button>
      )}

      {/* زر تواصل واتساب ثابت - يظهر فقط بعد أن يضيف صاحب المتجر رقمه من لوحة الإدارة */}
      {waDigits && (
        <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" aria-label={t("تواصل مع المتجر واتساب")}
          className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_6px_20px_rgba(37,211,102,0.45)] transition hover:scale-105">
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.5-1 .1-.2 0-.4 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.9 2.9 4.6 4 .6.3 1.1.4 1.5.6.6.2 1.2.2 1.6.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.7-.4Z"/></svg>
        </a>
      )}

      {/* شريط إعلانات مخصص أو شريط العروض الخاصة المفعلة */}
      {store.settings.announcementActive && store.settings.announcementText ? (
        <>
        <div data-rm-topbar dir="ltr" className="rm-marquee bg-[#0066FF] py-2 text-left text-xs font-black text-white sm:text-sm">
          <div className="rm-marquee-track">
            {[0, 1].map((half) => (
              <div key={half} className="flex shrink-0 items-center" aria-hidden={half === 1}>
                {[0, 1].map((k) => (
                  <span key={k} className="flex items-center gap-3 whitespace-nowrap px-14">
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>{t(store.settings.announcementText)}</span>
                    <span className="px-2 text-white/55">•</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
        </>
      ) : (
        activePromotions.length > 0 && (
          <div className="border-b border-[#0066FF]/35 bg-gradient-to-l from-[#0A192F] via-[#0A192F] to-[#0A192F] px-4 py-2 text-center">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-3 text-xs font-extrabold text-[#0066FF]">
              <Sparkles className="h-3.5 w-3.5" />
              {activePromotions.map((pr, idx) => (
                <span key={pr.id}>
                  {pr.title} — {t("خصم {0}", pr.discountType === 'percentage' ? `${pr.discountValue}%` : formatEGP(pr.discountValue))}
                  {idx < activePromotions.length - 1 ? '  |  ' : ''}
                </span>
              ))}
            </div>
          </div>
        )
      )}

      {/* الهيدر الثابت */}
      <header
        className={`sticky top-0 z-40 border-b border-white/10 backdrop-blur-xl ${isLight ? 'bg-[#F3F8FF]/95' : 'bg-[#0A192F]/95'}`}
      >
        <div dir={dirAttr()} className="mx-auto flex h-16 w-full items-center gap-1 px-2 sm:gap-2 sm:px-3" style={{ maxWidth: '80rem' }}>
          <button onClick={() => setMenuOpen(true)} aria-label={t("القائمة")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#0066FF] lg:hidden">
            <Menu className="h-6 w-6" />
          </button>
          <button onClick={() => setActivePage('home')} aria-label={t("الرئيسية")} className="flex shrink-0 items-center focus:outline-none">
            <RemontadaOfficialLogo variant="header" customImage={store.settings.customHeroImage} isLight={isLight} />
          </button>
          <nav aria-label={t("منيو سريع")} className="hidden items-center gap-0.5 text-[13px] font-extrabold lg:flex">
            {menuOn('home') && <button onClick={() => setActivePage('home')} className={`whitespace-nowrap rounded-lg px-2.5 py-2 transition hover:bg-white/10 ${activePage === 'home' ? 'bg-[#0066FF] text-white' : ''}`}>{t("الرئيسية")}</button>}
            {menuOn('categories') && <button onClick={() => { setActivePage('home'); window.setTimeout(() => document.getElementById('categories-strip')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); }} className="whitespace-nowrap rounded-lg px-2.5 py-2 transition hover:bg-white/10">{t("الفئات")}</button>}
            {menuOn('matches') && <button onClick={() => { setActivePage('home'); window.setTimeout(() => document.getElementById('today-matches')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150); }} className="whitespace-nowrap rounded-lg px-2.5 py-2 transition hover:bg-white/10">{t("المباريات")}</button>}
            {menuOn('discounts') && <button onClick={() => { setFilterDiscountOnly(true); setActivePage('shop'); }} className="whitespace-nowrap rounded-lg px-2.5 py-2 transition hover:bg-white/10">{t("الخصومات")}</button>}
            {menuOn('stats') && <button onClick={() => { setActivePage('home'); window.setTimeout(() => document.getElementById('league-table')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150); }} className="whitespace-nowrap rounded-lg px-2.5 py-2 transition hover:bg-white/10">{t("الإحصائيات")}</button>}
          </nav>
          <div className="relative mx-2 hidden w-40 min-w-0 md:block lg:w-52">
            <div className={`flex h-11 items-center gap-2 rounded-full border px-4 ${isLight ? 'border-slate-300 bg-white' : 'border-white/15 bg-[#0A192F]/70'}`}>
              <Search className="h-4 w-4 shrink-0 text-[#0066FF]" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("ابحث عن منتج...")}
                className="h-10 w-full bg-transparent text-xs font-bold outline-none placeholder:text-[#7c8db5]"
              />
            </div>
            {searchFocused && searchQuery.trim() && (
              <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-[#0066FF]/30 bg-[#0A192F] text-white shadow-2xl">
                {searchSuggestions.length === 0 ? (
                  <div className="px-4 py-3 text-xs font-bold text-[#A0AEC0]">{t("مفيش نتائج مطابقة")}</div>
                ) : searchSuggestions.map((p) => (
                  <button
                    key={p.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { setSearchFocused(false); setSelectedProductModalState(p); }}
                    className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-2 text-right transition hover:bg-white/5"
                  >
                    {p.images && p.images[0]
                      ? <img src={p.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                      : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/5"><ImageIcon className="h-4 w-4 text-[#0066FF]/50" /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-extrabold">{pick(p.title, p.titleEn)}</span>
                      <span className="block text-[10px] font-bold text-[#A0AEC0]">{formatEGP(p.basePrice)}</span>
                    </span>
                  </button>
                ))}
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { setSearchFocused(false); setActivePage('shop'); }}
                  className="block w-full px-3 py-2.5 text-center text-[11px] font-black text-[#0066FF]"
                >{t("شوف كل النتائج ←")}</button>
              </div>
            )}
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setStoreTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={storeTheme === 'dark' ? t("حوّل المتجر لأبيض") : t("حوّل المتجر لكحلي")}
              title={storeTheme === 'dark' ? t("حوّل المتجر لأبيض") : t("حوّل المتجر لكحلي")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0066FF]/45 text-[#0066FF] transition hover:bg-[#0066FF]/10"
            >
              {storeTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => applyLang(lang === 'ar' ? 'en' : 'ar')}
              aria-label={lang === 'ar' ? 'Switch the store to English' : t("تحويل المتجر للعربية")}
              title={lang === 'ar' ? 'English' : t("العربية")}
              className="flex h-9 shrink-0 items-center justify-center rounded-xl border border-[#0066FF]/45 px-2.5 text-[11px] font-black text-[#0066FF] transition hover:bg-[#0066FF]/10"
            >
              {lang === 'ar' ? 'EN' : t("عربي")}
            </button>
            <button onClick={() => setSearchOpen((v) => !v)} aria-label={t("بحث")} className="flex h-11 w-11 items-center justify-center rounded-xl text-[#0066FF] md:hidden">
              <Search className="h-5 w-5" />
            </button>
            <button onClick={() => setActivePage('account')} aria-label={t("تسجيل الدخول")} className={`flex h-11 w-11 items-center justify-center gap-1.5 rounded-xl text-[#0066FF] transition hover:bg-[#0066FF]/10 sm:w-auto sm:justify-start sm:px-2 ${activePage === 'account' ? 'bg-[#0066FF]/10' : ''}`}>
              <User className="h-5 w-5" />
              <span className="hidden text-[11px] font-black sm:inline">{customerUser ? t("حسابي") : t("تسجيل الدخول")}</span>
            </button>
            <button onClick={() => setIsCartOpen(true)} aria-label={t("سلة المشتريات")} className="relative flex h-11 w-11 items-center justify-center rounded-xl text-[#0066FF]">
              <ShoppingBag className="h-5 w-5" />
              {totalCartCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0066FF] px-1 text-[10px] font-black text-white">{totalCartCount}</span>
              )}
            </button>
          </div>
        </div>
        
        {(searchOpen || searchQuery) && (
          <div className="px-3 pb-2.5 md:hidden">
            <div className="relative mx-auto max-w-xl">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#0066FF]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("ابحث عن منتج...")}
                className={`h-9 w-full rounded-xl border border-[#0066FF]/35 pr-9 pl-9 text-xs outline-none focus:border-[#0066FF] ${isLight ? 'bg-white text-[#0A192F] placeholder-[#5A7194]' : 'bg-[#0A192F]/70 text-white placeholder-[#A0AEC0]'}`}
              />
              <button onClick={() => { setSearchQuery(''); setSearchOpen(false); }} aria-label={t("إغلاق البحث")} className="absolute top-1/2 left-2 -translate-y-1/2 p-1 text-[#A0AEC0]">
                <X className="h-4 w-4" />
              </button>
              {searchQuery.trim() && (
                <div className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-2xl border border-[#0066FF]/30 bg-[#0A192F] text-white shadow-2xl">
                  {searchSuggestions.length === 0 ? (
                    <div className="px-4 py-3 text-xs font-bold text-[#A0AEC0]">{t("مفيش نتائج مطابقة")}</div>
                  ) : searchSuggestions.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { setSearchOpen(false); setSearchQuery(''); setSelectedProductModalState(p); }}
                      className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-2 text-right transition hover:bg-white/5"
                    >
                      {p.images && p.images[0]
                        ? <img src={p.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                        : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/5"><ImageIcon className="h-4 w-4 text-[#0066FF]/50" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-extrabold">{pick(p.title, p.titleEn)}</span>
                        <span className="block text-[10px] font-bold text-[#A0AEC0]">{formatEGP(p.basePrice)}</span>
                      </span>
                    </button>
                  ))}
                  <button onClick={() => { setSearchOpen(false); setActivePage('shop'); }} className="block w-full px-3 py-2.5 text-center text-[11px] font-black text-[#0066FF]">{t("شوف كل النتائج ←")}</button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* شريط الأقسام الأفقي على الموبايل - تحت الهيدر مباشرة */}
      {activePage === 'home' && (store.categories || PRODUCT_CATEGORIES).length > 0 && (
        <div dir={dirAttr()} className="md:hidden">
          <div className="rm-row flex snap-x snap-mandatory items-start gap-2.5 overflow-x-auto px-3 pb-2 pt-2.5 [scroll-padding-inline:12px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(store.categories || PRODUCT_CATEGORIES).map((category) => {
              const catImage = category.image || DEFAULT_CATEGORY_IMAGES[category.id] || '';
              return (
                <button
                  key={category.id}
                  onClick={() => { setFilterCategory(category.id); setFilterDiscountOnly(false); setActivePage('shop'); }}
                  className="flex w-[84px] shrink-0 snap-start flex-col items-center gap-1.5"
                >
                  <span className="relative block h-[62px] w-[84px] overflow-hidden rounded-2xl border border-white/10 bg-[#0A192F]">
                    {catImage
                      ? <img src={catImage} alt={t(category.name)} decoding="async" className="h-full w-full object-cover object-center" />
                      : <span className="grid h-full w-full place-items-center text-lg">{category.icon || '🏷️'}</span>}
                  </span>
                  <span className="line-clamp-2 min-h-[26px] w-full text-center text-[10px] font-black leading-[13px]">{pick(t(category.name), category.nameEn)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}


      {menuOpen && (
        <div className="fixed inset-0 z-[180]" dir={dirAttr()}>
          <div className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <nav className={`absolute right-0 top-0 flex h-full w-72 max-w-[85vw] flex-col gap-1 overflow-y-auto border-l border-[#0066FF]/30 p-4 ${isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-black text-[#0066FF]">{t("القائمة")}</span>
              <button onClick={() => setMenuOpen(false)} aria-label={t("إغلاق")} className="rounded-lg p-2 text-[#0066FF]"><X className="h-5 w-5" /></button>
            </div>
            <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-[#0066FF]/30 p-1">
              <button
                onClick={() => applyLang('ar')}
                className={`rounded-lg py-2 text-xs font-black transition ${lang === 'ar' ? 'bg-[#0066FF] text-white' : 'text-[#0066FF]'}`}
              >{t("العربية")}</button>
              <button
                onClick={() => applyLang('en')}
                className={`rounded-lg py-2 text-xs font-black transition ${lang === 'en' ? 'bg-[#0066FF] text-white' : 'text-[#0066FF]'}`}
              >English</button>
            </div>
            {[
              { label: t("الرئيسية"), go: () => setActivePage('home') },
              { label: t("المتجر"), go: () => { setFilterCategory('all'); setFilterDiscountOnly(false); setActivePage('shop'); } },
              { label: t("طلباتي وتقييمي"), go: () => setActivePage('account') },
            ].map((it) => (
              <button key={it.label} onClick={() => { it.go(); setMenuOpen(false); }} className="rounded-xl px-3 py-3 text-right text-sm font-extrabold hover:bg-[#0066FF]/15">{it.label}</button>
            ))}
            <div className="mt-2 px-3 text-[11px] font-black text-[#A0AEC0]">{t("الأقسام")}</div>
            {(store.categories || []).map((c) => (
              <button key={c.id} onClick={() => { setFilterSport('all'); setSearchQuery(''); setFilterCategory(c.id); setFilterDiscountOnly(false); setActivePage('category-' + c.id); setMenuOpen(false); }} className="rounded-xl px-3 py-2.5 text-right text-sm font-bold hover:bg-[#0066FF]/15">{pick(t(c.name), c.nameEn)}</button>
            ))}
            <div className="mt-2 border-t border-[#0066FF]/20 pt-2" />
            
            {!HIDE_PUBLIC_ADMIN && (adminSession?.access_token || activePage === 'admin') && (
              <button onClick={() => { setActivePage('admin'); setMenuOpen(false); }} className="mt-1 flex items-center gap-2 rounded-xl bg-[#0066FF] px-3 py-3 text-right text-sm font-black text-white">
                <Shield className="h-4 w-4" />  {t("الإدارة")}
              </button>
            )}
          </nav>
        </div>
      )}

      {/* ====================================================================
          محتوى الصفحات
      ==================================================================== */}
      {ADMIN_MODE && (
        <div dir={dirAttr()} className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-[#0A192F] px-4 py-3 text-white">
          <span className="text-sm font-black text-[#0066FF]">{t("لوحة إدارة ريمونتادا")}</span>
          <a href="https://remontada-sportswear.vercel.app" className="text-xs font-bold text-[#A0AEC0]">{t("فتح المتجر ←")}</a>
        </div>
      )}
      <main>
        {activePage === 'home' && (
          <HomeView
            store={store}
            isLight={isLight}
            activePromotions={activePromotions}
            onNavigate={setActivePage}
            onGoAdminTab={(tab) => {
              setAdminTab(tab);
              setActivePage('admin');
            }}
            onSelectCategory={(categoryId) => {
              setFilterSport('all');
              setSearchQuery('');
              if (categoryId === 'offers') { setFilterCategory('all'); setFilterDiscountOnly(true); }
              else { setFilterCategory(categoryId); setFilterDiscountOnly(false); }
              setActivePage('category-' + categoryId);
            }}
            onOpenProduct={(p) => setSelectedProductModal(p)}
            onAddToCart={handleAddToCart}
            wishlist={wishlist}
            onToggleWishlist={toggleWishlist}
            recentIds={recentIds}
            bestsellerTitles={bestsellerTitles}
            wardrobeIds={wardrobeIds}
          />
        )}

        {(activePage === 'shop' || activePage.startsWith('category-')) && (
          <ShopView
            store={store}
            isLight={isLight}
            products={filteredProducts}
            filterSport={filterSport}
            setFilterSport={setFilterSport}
            filterCategory={filterCategory}
            setFilterCategory={(categoryId) => {
              setFilterCategory(categoryId);
              setActivePage(categoryId === 'all' ? 'shop' : `category-${categoryId}`);
            }}
            onSelectCategory={(categoryId) => {
              setFilterCategory(categoryId);
              setFilterSport('all');
              setSearchQuery('');
              setActivePage(categoryId === 'all' ? 'shop' : `category-${categoryId}`);
            }}
            filterGender={filterGender}
            setFilterGender={setFilterGender}
            filterDiscountOnly={filterDiscountOnly}
            setFilterDiscountOnly={setFilterDiscountOnly}
            filterSize={filterSize}
            setFilterSize={setFilterSize}
            minPrice={minPrice}
            setMinPrice={setMinPrice}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            sortBy={sortBy}
            setSortBy={setSortBy}
            onOpenProduct={(p) => setSelectedProductModal(p)}
            onAddToCart={handleAddToCart}
            wishlist={wishlist}
            onToggleWishlist={toggleWishlist}
            onGoAdmin={() => {
              setAdminTab('products');
              setActivePage('admin');
            }}
                      bestsellerTitles={bestsellerTitles}
            wardrobeIds={wardrobeIds}
            filtersActive={Boolean(searchQuery.trim()) || filterSport !== 'all' || filterGender !== 'all' || filterSize !== 'all' || Boolean(minPrice) || Boolean(maxPrice) || (filterDiscountOnly && filterCategory !== 'all')}
            onClearFilters={() => {
              setSearchQuery(''); setFilterSport('all'); setFilterGender('all'); setFilterSize('all'); setMinPrice(''); setMaxPrice('');
              if (filterCategory !== 'all') setFilterDiscountOnly(false);
            }}
          />
        )}

        {activePage === 'account' && (
          <AccountAndRatingView
            store={store}
            setStore={setStore}
            isLight={isLight}
            onViewReceipt={(ord) => setReceiptOrder(ord)}
            notify={notify}
            customerUser={customerUser}
            onPasswordAuth={handleCustomerPasswordAuth}
            customerAuthLoading={customerAuthLoading}
            onGoogleSignIn={handleCustomerGoogleLogin}
            onCustomerSignOut={handleCustomerLogout}
            onBuyAgain={handleBuyAgain}
          />
        )}

        {activePage === 'track' && (
          <TrackOrderView
            isLight={isLight}
            onBuyAgain={handleBuyAgain}
            onGoShop={() => setActivePage('shop')}
          />
        )}

        {activePage === 'support' && (
          <SupportView
            isLight={isLight}
            storeAddress={storeAddress}
            mapUrl={storeMapUrl}
            onGoTrack={() => setActivePage('track')}
            onGoShop={() => setActivePage('shop')}
          />
        )}


        {activePage === 'admin' && adminUnlocked && saveState.state === 'error' && (
          <div className="mx-auto mt-3 w-full max-w-7xl px-3">
            <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">{t("التعديل مااتحفظش على الموقع")}</div>
                <div className="text-xs">{saveState.message || t("حصل خطأ غير متوقع")}</div>
                <button type="button" onClick={() => window.location.reload()} className="mt-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">{t("حدّث الصفحة وحاول تاني")}</button>
              </div>
            </div>
          </div>
        )}
        {activePage === 'admin' && adminUnlocked && saveState.state === 'saved' && (
          <div className="mx-auto mt-2 w-full max-w-7xl px-3 text-[11px] text-slate-500">{t("اتحفظ على الموقع")} {saveState.at}</div>
        )}
        {activePage === 'admin' && (ADMIN_MODE || !HIDE_PUBLIC_ADMIN) && (
          <AdminGateAndDashboard
            store={store}
            setStore={setStore}
            isLight={isLight}
            adminUnlocked={adminUnlocked}
            setAdminUnlocked={setAdminUnlocked}
            onAdminLogin={handleAdminLogin}
            onAdminLogout={handleAdminLogout}
            onChangeAdminPassword={handleAdminPasswordChange}
            adminTab={adminTab}
            setAdminTab={setAdminTab}
            staleOrders={staleOrders}
            onViewReceipt={(ord) => setReceiptOrder(ord)}
            notify={notify}
          />
        )}
      </main>

      {/* شريط الثقة: آخر حاجة في الصفحة قبل الفوتر */}
      {activePage === 'home' && (
        <section className={`mt-10 w-full border-t ${isLight ? 'border-slate-200 bg-white text-[#101a2c]' : 'border-white/10 bg-[#0B1930] text-white'}`}>
          <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-slate-300/70 px-3 py-5 sm:grid-cols-4">
            {[
              { icon: <Shield className="h-7 w-7" />, title: t("منتجات أصلية"), detail: t("اختيارات بجودة مميزة") },
              { icon: <CheckCircle2 className="h-7 w-7" />, title: t("استبدال سهل"), detail: t("خدمة ما بعد البيع") },
              { icon: <CreditCard className="h-7 w-7" />, title: t("طرق دفع متعددة"), detail: t("اختيارات دفع مرنة") },
              { icon: <Truck className="h-7 w-7" />, title: t("شحن لكل مصر"), detail: t("توصيل للمحافظات") },
            ].map((item) => (
              <div key={item.title} className="flex items-center justify-center gap-3 px-2 py-2 sm:py-3">
                <span className="text-[#087cf0]">{item.icon}</span>
                <span><strong className="block text-xs font-black sm:text-sm">{item.title}</strong><small className={`mt-1 block text-[10px] sm:text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{item.detail}</small></span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* الفوتر الاحترافي */}
      <footer
        className={`rm-reveal flex w-full self-stretch flex-col mt-16 border-t border-[#0066FF]/25 ${
          isLight ? 'bg-white' : 'bg-[#07122E]'
        }`}
      >
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-10 md:grid-cols-3">
          <div className="flex justify-center md:justify-start">
            <RemontadaOfficialLogo
              variant="header"
              customImage={store.settings.customHeroImage}
              isLight={isLight}
            />
          </div>
          <div className="text-center">
            {waDigits ? (
              <>
                <small className={`block text-xs font-bold ${isLight ? 'text-slate-500' : 'text-[#9fb0da]'}`}>{t("اطلب أو اسأل على واتساب")}</small>
                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" dir="ltr" className="mt-1 block text-2xl font-black text-[#0066FF]">{waDigits}</a>
              </>
            ) : (
              <small className={`block text-xs font-bold ${isLight ? 'text-slate-500' : 'text-[#9fb0da]'}`}>{t("خدمة العملاء على واتساب قريبًا")}</small>
            )}
            {storeAddress ? (
              <div className={`mx-auto mt-3 flex max-w-[18rem] items-start justify-center gap-1.5 text-[11px] font-bold leading-relaxed sm:text-xs ${isLight ? 'text-slate-500' : 'text-[#9fb0da]'}`}>
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0066FF]" aria-hidden="true" />
                <span dir="rtl">{storeAddress}</span>
              </div>
            ) : null}
            {storeMapUrl ? (
              <a href={storeMapUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/40 px-3 py-1.5 text-[11px] font-black text-[#0066FF]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />{t("زورونا على الخريطة")}
              </a>
            ) : null}
          </div>
          <div className="flex flex-col items-center gap-2.5 text-xs font-bold md:items-end">
            <button onClick={() => setActivePage('track')} className="text-[#0066FF] hover:underline">{t("تتبع طلبك")}</button>
            <button onClick={() => setActivePage('support')} className="text-[#0066FF] hover:underline">{t("الأسئلة الشائعة والسياسات")}</button>
            <div className="mt-1 flex items-center gap-2">
            {[
              { key: 'facebookUrl', label: t("فيسبوك"), icon: <path d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v6h3v-6h2.6l.4-3H13v-2c0-.6.4-1 1-1Z" /> },
              { key: 'instagramUrl', label: t("إنستجرام"), icon: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.9" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="17" cy="7" r="1.1" /></> },
              { key: 'tiktokUrl', label: t("تيك توك"), icon: <path d="M16.7 3h-2.6v11.6a2.5 2.5 0 1 1-2.5-2.5c.2 0 .4 0 .6.1V9.4a5.3 5.3 0 1 0 4.5 5.2V8.5a5.2 5.2 0 0 0 3 1V6.8a2.9 2.9 0 0 1-3-2.9V3Z" /> },
            ].map((social) => (store.settings[social.key] ? (
              <a key={social.key} href={store.settings[social.key]} target="_blank" rel="noreferrer" aria-label={social.label}
                className="rm-tap flex h-9 w-9 items-center justify-center rounded-full border border-[#0066FF]/40 bg-[#0066FF]/10 text-[#0066FF] transition hover:-translate-y-0.5 hover:bg-[#0066FF] hover:text-white">
                <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">{social.icon}</svg>
              </a>
            ) : null))}
            </div>
          </div>
        </div>
        <div className={`border-t py-4 text-center text-[11px] ${isLight ? 'border-slate-200 text-slate-500' : 'border-white/10 text-[#8da2d1]'}`}>
          © {new Date().getFullYear()}  {t("REMONTADA SPORTSWEAR — كل الحقوق محفوظة")} </div>
      </footer>

      {/* نافذة تفاصيل المنتج */}
      {selectedProductModal && (
        <ProductDetailModal
          key={selectedProductModal.id}
          product={selectedProductModal}
          store={store}
          onOpenProduct={(p) => setSelectedProductModal(p)}
          onClose={() => setSelectedProductModal(null)}
          onAddToCart={handleAddToCart}
          onRequestNamePrint={(prodId, varId, qty) => {
            handleAddToCart(prodId, varId, qty);
            setSelectedProductModal(null);
            setIsCartOpen(true);
          }}
          onBuyNow={(prodId, varId, qty) => {
            handleAddToCart(prodId, varId, qty);
            setSelectedProductModal(null);
            setIsCartOpen(true);
          }}
        />
      )}

      {/* سلة المشتريات وإتمام الطلب */}
      {isCartOpen && (
        <CartDrawer
          store={store}
          setStore={setStore}
          cartDetails={cartDetails}
          cartSubtotal={cartSubtotal}
          setCart={setCart}
          onClose={() => setIsCartOpen(false)}
          onOrderCreated={(newOrd) => {
            setIsCartOpen(false);
            setReceiptOrder(newOrd);
            notify(t("تم تأكيد الطلب بنجاح — رقم الطلب {0}", newOrd.orderNumber));
          }}
          notify={notify}
        />
      )}

      {/* إيصال تأكيد الطلب */}
      {receiptOrder && (
        <OrderReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} waDigits={waDigits} showTrackHint={String(receiptOrder.status || '') === 'جديد'} />
      )}
    </div>
  );
}

// ============================================================================
// 5. الواجهة الرئيسية (HomeView) — عروض خاصة + أفضل المنتجات تقييماً + حاسبة المقاس
// ============================================================================

function WardrobeRail({ items, isLight, promotions, onOpenProduct, onAddToCart }) {
  const CARD_W = 148, GAP = 16, STEP = CARD_W + GAP;
  const trackRef = useRef(null);
  const [vw, setVw] = useState(0);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(0);
  const [tilt, setTilt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const drag = useRef({ startX: 0, startOffset: 0, moved: 0, lastX: 0, lastT: 0, vel: 0 });
  const centerFor = (index, width = vw) => Math.round(width / 2 - CARD_W / 2 - index * STEP);

  useEffect(() => {
    const measure = () => {
      const el = trackRef.current;
      if (!el) return;
      const width = el.clientWidth;
      setVw(width);
      setOffset(centerFor(active, width));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  const goTo = (index, keepFlip = false) => {
    const next = Math.max(0, Math.min(items.length - 1, index));
    if (!keepFlip) setFlipped(false);
    setActive(next);
    setOffset(centerFor(next));
  };

  const onPointerDown = (e) => {
    drag.current = { startX: e.clientX, startOffset: offset, moved: 0, lastX: e.clientX, lastT: performance.now(), vel: 0 };
    setDragging(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  };
  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - drag.current.startX;
    drag.current.moved = Math.max(drag.current.moved, Math.abs(dx));
    const now = performance.now();
    const dt = Math.max(1, now - drag.current.lastT);
    drag.current.vel = (e.clientX - drag.current.lastX) / dt * 16;
    drag.current.lastX = e.clientX;
    drag.current.lastT = now;
    const min = centerFor(items.length - 1), max = centerFor(0);
    const next = Math.min(max, Math.max(min, drag.current.startOffset + dx));
    setOffset(next);
    setTilt(Math.max(-14, Math.min(14, drag.current.vel * 0.9)));
    if (Math.abs(dx) > 50) setFlipped(true);
    if (drag.current.moved > 4) {
      const rect = trackRef.current?.getBoundingClientRect();
      const fingerX = rect ? e.clientX - rect.left : vw / 2;
      const near = Math.round((fingerX - CARD_W / 2 - next) / STEP);
      if (near >= 0 && near < items.length && near !== active) setActive(near);
    }
  };
  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    setTilt(0);
    const idx = Math.round(((vw / 2) - CARD_W / 2 - offset) / STEP);
    goTo(idx, Math.abs(drag.current.moved) > 50);
  };
  const activeProduct = items[active] || items[0];
  const rawActive = Number(getEffectivePrice(activeProduct.basePrice, activeProduct.id, activeProduct.sportId, promotions));
  const activePrice = Number.isFinite(rawActive) && rawActive > 0 ? rawActive : Number(activeProduct.basePrice || 0);
  const activeOld = Number(activeProduct.oldPrice || 0) > Number(activePrice) ? Number(activeProduct.oldPrice) : 0;

  return (
    <div className={`mt-4 overflow-hidden rounded-3xl border ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0B1930]'}`}>
      <div ref={trackRef} className="relative h-[292px] select-none"
        style={{ touchAction: 'pan-y', cursor: dragging ? 'grabbing' : 'grab' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <div className={`absolute left-4 right-4 top-[14px] h-[5px] rounded-full ${isLight ? 'bg-slate-400' : 'bg-white/40'}`} />
        <div className={`absolute left-4 right-4 top-[19px] h-[3px] rounded-full ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
        <div className="absolute left-0 top-0 will-change-transform"
          style={{ transform: `translate3d(${offset}px,0,0)`, transition: dragging ? 'none' : 'transform 340ms cubic-bezier(.22,.61,.36,1)' }}>
          {items.map((p, i) => {
            const cardCenter = offset + i * STEP + CARD_W / 2;
            const distance = Math.abs(vw / 2 - cardCenter);
            const closeness = Math.max(0, 1 - distance / (STEP * 1.2));
            const scale = 1 + 0.16 * closeness;
            return (
              <div key={p.id} className="absolute top-0" style={{ width: CARD_W, left: i * STEP }}>
                <div className="mx-auto flex flex-col items-center" style={{ height: 30 }}>
                  <span className={`h-[7px] w-[7px] rounded-full border-2 ${isLight ? 'border-slate-400 bg-white' : 'border-white/50 bg-[#0B1930]'}`} />
                  <span className={`w-[2px] flex-1 ${isLight ? 'bg-slate-400' : 'bg-white/40'}`} />
                </div>
                <button type="button"
                  onClick={() => { if (drag.current.moved < 8) { if (i === active) onOpenProduct(p); else goTo(i); } }}
                  className="block w-full overflow-hidden rounded-2xl border transition-transform duration-200"
                  style={{ transform: `scale(${scale}) rotate(${dragging ? tilt * (0.4 + closeness * 0.6) : 0}deg)`, transformOrigin: 'top center', transition: dragging ? 'transform 60ms linear' : 'transform 260ms cubic-bezier(.22,.61,.36,1)', borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,.14)' }}>
                  <div style={{ aspectRatio: '3 / 4', perspective: '900px' }} className={isLight ? 'bg-slate-50' : 'bg-white/5'}>
                    <div className="relative h-full w-full"
                      style={{ transformStyle: 'preserve-3d', transition: 'transform 520ms cubic-bezier(.22,.61,.36,1)',
                        transform: `rotateY(${flipped && i === active && p.images?.[1] ? 180 : 0}deg)` }}>
                      <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden' }}>
                        {p.images?.[0]
                          ? <img src={p.images[0]} alt={p.title} loading="lazy" draggable={false} className="h-full w-full object-cover" />
                          : <div className={`flex h-full w-full items-center justify-center px-2 text-center text-[10px] font-black ${isLight ? 'text-slate-400' : 'text-white/40'}`}>{p.title}</div>}
                      </div>
                      <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                        {(p.images?.[1] || p.images?.[0])
                          ? <img src={p.images?.[1] || p.images?.[0]} alt={`${p.title} — ظهر`} loading="lazy" draggable={false} className="h-full w-full object-cover" />
                          : null}
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
        <div className="min-w-0">
          <p className="truncate text-sm font-black">{activeProduct.title}</p>
          <p className="mt-1 flex items-center gap-2 text-xs">
            <span className="font-black text-sky-500">{formatEGP(activePrice)}</span>
            {activeOld ? <span className={`line-through ${isLight ? 'text-slate-400' : 'text-white/40'}`}>{formatEGP(activeOld)}</span> : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => goTo(active - 1)} disabled={active === 0}
            className={`rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-40 ${isLight ? 'border-slate-300' : 'border-white/20'}`}>‹</button>
          <button type="button" onClick={() => goTo(active + 1)} disabled={active === items.length - 1}
            className={`rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-40 ${isLight ? 'border-slate-300' : 'border-white/20'}`}>›</button>
          <button type="button" onClick={() => onAddToCart(activeProduct.id)}
            className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-white shadow-[0_0_18px_rgba(0,111,255,0.35)]">
            {t("أضف للسلة")}
          </button>
        </div>
      </div>
    </div>
  );
}

function HomeView({
  store,
  isLight,
  activePromotions,
  onNavigate,
  onSelectCategory,
  onOpenProduct,
  onAddToCart,
  wishlist,
  onToggleWishlist,
  recentIds,
  bestsellerTitles,
  wardrobeIds,
}) {
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const visibleProducts = (store.products || []).filter((p) => p.isActive);
  const heroSlides = (store.banners && store.banners.length) ? store.banners : DEFAULT_HERO_BANNERS;
  const activeSlide = heroSlides[heroIndex] || heroSlides[0];
  const touchStartX = useRef(null);
  const swipeMoved = useRef(false);
  useEffect(() => {
    if (heroPaused || heroSlides.length < 2) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setHeroIndex((i) => (i + 1) % heroSlides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [heroPaused, heroSlides.length]);
  const onHeroTouchEnd = (e) => {
    if (touchStartX.current == null) return;
    const dx = (e.changedTouches?.[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 45) return;
    // بعد السحبة بنطنش الضغطة اللي بتيجي وراها، عشان السحب ميوديش على قسم غلط
    swipeMoved.current = true;
    window.setTimeout(() => { swipeMoved.current = false; }, 500);
    setHeroIndex((i) => (dx < 0 ? (i + 1) % heroSlides.length : (i + heroSlides.length - 1) % heroSlides.length));
  };
  // الضغط على صورة البانر نفسها يودي على القسم بتاعها — الأول كان الصورة الكبيرة مش بتعمل حاجة،
  // وعلى الموبايل زر البانر بيكون مخفي فمكانش فيه أي طريقة يدخل من البانر
  const onHeroClick = (e) => {
    if (swipeMoved.current) return;
    if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
    goCategory(activeSlide.category || 'all');
  };
  // كل صورة هنا مرتبطة مباشرة بالقسم الذي تصفه، دون صور جيم أو جري عشوائية.
  const categoryTiles = (store.categories || []).map((c) => ({
    id: c.id,
    title: pick(t(c.name), c.nameEn),
    image: c.image || DEFAULT_CATEGORY_IMAGES[c.id] || '',
    icon: c.icon || '🏷️',
  }));
  const sectionClass = isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0B1930] text-white';
  // ترتيب وإظهار أقسام الرئيسية بيتحكموا من إعدادات الإدارة (الافتراضي = الترتيب الحالي)
  const HOME_SECTION_KEYS = ['categories', 'promotions', 'recent', 'bestsellers', 'wardrobe', 'latest', 'howto', 'matches', 'league'];
  const homeOrder = (store.settings?.homeOrder && store.settings.homeOrder.length ? store.settings.homeOrder : HOME_SECTION_KEYS);
  const sectionOn = (key) => (store.settings?.homeSections?.[key] ?? true) !== false;
  const sectionOrder = (key) => {
    const idx = homeOrder.indexOf(key);
    return { order: idx === -1 ? 99 : idx };
  };

  const mutedClass = isLight ? 'text-slate-600' : 'text-slate-300';
  const goCategory = (id) => onSelectCategory(id);

  return (
    <div dir={dirAttr()} className={`flex min-h-screen flex-col overflow-hidden ${isLight ? 'bg-[#f4f7fc] text-[#0A192F]' : 'bg-[#061026] text-white'}`}>
      {sectionOn('categories') && (
      <section id="categories-strip" aria-label={t("الأقسام")} style={sectionOrder('categories')} className={`rm-reveal hidden ${isLight ? 'bg-white' : 'bg-[#0B1930]'} px-3 pt-3 pb-3 md:block`}>
        <div className={`mx-auto grid max-w-7xl grid-cols-2 gap-2 sm:grid-cols-3 ${categoryTiles.length >= 6 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
          {categoryTiles.map((tile, i) => (
            <button
              key={tile.id}
              onClick={() => goCategory(tile.id)}
              className="rm-tap group relative overflow-hidden rounded-xl border border-white/10 text-right shadow-lg transition duration-300 hover:-translate-y-1 hover:border-sky-300/60 hover:shadow-[0_12px_30px_rgba(6,16,38,0.45)]"
            >
              <div className="relative aspect-[287/160] w-full overflow-hidden">
                {tile.image
                  ? <img src={tile.image} alt={tile.title} loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-105" />
                  : <span className="absolute inset-0 bg-gradient-to-br from-[#0A2A5E] via-[#0A192F] to-[#061026]" />}
                <span className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#061026] via-[#061026]/85 to-transparent" />
                {!tile.image && <span className="absolute right-2 top-1.5 text-lg drop-shadow">{tile.icon}</span>}
                <strong className="absolute inset-x-0 bottom-0 line-clamp-2 px-2 pb-1.5 pl-8 text-[11px] font-black leading-tight text-white drop-shadow sm:text-xs">{tile.title}</strong>
                <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-[#0A192F] transition group-hover:bg-[#0066FF] group-hover:text-white">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3"><path d="M15 5l-7 7 7 7" /></svg>
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
      )}

      <section onClick={onHeroClick} onTouchStart={(e) => { touchStartX.current = e.touches?.[0]?.clientX ?? null; }} onTouchEnd={onHeroTouchEnd} className="relative isolate cursor-pointer overflow-hidden md:min-h-[470px] lg:min-h-[520px]">
        <div className="relative aspect-[4/3] w-full md:absolute md:inset-0 md:aspect-auto md:h-full">
          <picture key={activeSlide.image}>
            {activeSlide.imageMobile && <source media="(max-width: 767px)" srcSet={activeSlide.imageMobile} />}
            <img src={activeSlide.image} alt={t("واجهة ريمونتادا الرياضية - {0}", activeSlide.title)} className="absolute inset-0 h-full w-full object-cover brightness-110 saturate-110 contrast-110 transition-opacity duration-700 md:-z-20" />
          </picture>
        </div>
        <div className="absolute inset-0 -z-10 hidden bg-gradient-to-l from-[#061026]/80 via-[#061026]/40 to-transparent md:block" />
        <div className="mx-auto hidden max-w-7xl items-center px-5 py-7 md:absolute md:inset-0 md:flex md:min-h-[470px] md:py-14 lg:min-h-[520px]">
          <div key={heroIndex} className="rm-fade max-w-2xl text-white">
            <div className={`mb-4 inline-flex items-center gap-2 rounded-full border border-[#1687ff]/50 bg-[#061026]/65 px-4 py-2 text-xs font-black tracking-wider text-sky-300 backdrop-blur ${activeSlide.title ? '' : 'md:hidden'}`}>
              <Sparkles className="h-4 w-4" /> REMONTADA SPORTSWEAR
            </div>
            {activeSlide.title && (
              <h1 className="break-words text-[26px] font-black leading-snug text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-5xl md:text-6xl lg:text-7xl" style={{fontFamily:"'Chakra Petch','Cairo',sans-serif"}}>
                {pick(activeSlide.title, activeSlide.titleEn)}
              </h1>
            )}
            {activeSlide.subtitle && <p className="mt-4 max-w-xl text-base font-bold leading-8 text-white/90 sm:text-xl">{pick(activeSlide.subtitle, activeSlide.subtitleEn)}</p>}
            <button onClick={() => goCategory(activeSlide.category)} className={`${activeSlide.title ? '' : 'md:hidden '}${activeSlide.cta === 'SHOP NOW' ? 'mt-4 inline-flex items-center gap-2 rounded-lg border border-white/70 bg-[#061026]/65 px-4 py-2 text-xs font-extrabold tracking-wider text-white shadow-md backdrop-blur-sm transition hover:bg-[#087cf0]/90 md:absolute md:bottom-16 md:left-1/2 md:z-10 md:-translate-x-1/2 md:whitespace-nowrap md:hover:scale-105' : 'mt-8 inline-flex items-center gap-3 rounded-xl bg-[#087cf0] px-7 py-4 text-sm font-black text-white shadow-lg shadow-blue-950/40 transition hover:-translate-y-1 hover:bg-[#1592ff]'}}`}>
              <ShoppingBag className={activeSlide.cta === 'SHOP NOW' ? 'h-3.5 w-3.5' : 'h-5 w-5'} /> {activeSlide.cta === 'SHOP NOW' ? t("تسوّق الآن") : pick(activeSlide.cta, activeSlide.ctaEn)} <span aria-hidden="true">←</span>
            </button>
          </div>
        </div>
        <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-slate-950/90 px-1.5 backdrop-blur-sm sm:bottom-4">
          {heroSlides.length > 1 && (
            <button type="button" aria-label={heroPaused ? pick('شغّل التبديل التلقائي للبانرات', 'Resume automatic slide rotation') : pick('وقّف التبديل التلقائي للبانرات', 'Pause automatic slide rotation')} onClick={() => setHeroPaused((paused) => !paused)} className="grid size-11 place-items-center rounded-full text-[#F8FAFC] hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white">
              {heroPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            </button>
          )}
          {heroSlides.map((slide, index) => (
            <button key={slide.id} aria-label={t("الشريحة {0}", index + 1)} aria-current={heroIndex === index ? 'true' : undefined} onClick={() => setHeroIndex(index)} className="flex h-11 items-center px-1.5 md:h-9">
              <span className={`block h-3 rounded-full transition-all md:h-2.5 ${heroIndex === index ? 'w-10 bg-[#0066FF] md:w-9' : 'w-3 bg-white/60 md:w-2.5'}`} />
            </button>
          ))}
        </div>
        <button aria-label={t("الشريحة السابقة")} onClick={() => setHeroIndex((heroIndex + heroSlides.length - 1) % heroSlides.length)} className="absolute left-3 top-1/2 flex items-center gap-2 rounded-full border border-white/25 bg-[#061026]/75 px-3 py-2.5 text-xs font-black text-white shadow-xl backdrop-blur-md transition hover:-translate-x-1 hover:border-sky-300 hover:bg-blue-700 sm:left-6 sm:px-4"><span className="text-xl leading-none">‹</span><span className="hidden sm:inline">{t("السابق")}</span></button>
        <button aria-label={t("الشريحة التالية")} onClick={() => setHeroIndex((heroIndex + 1) % heroSlides.length)} className="absolute right-3 top-1/2 flex items-center gap-2 rounded-full border border-white/25 bg-[#061026]/75 px-3 py-2.5 text-xs font-black text-white shadow-xl backdrop-blur-md transition hover:translate-x-1 hover:border-sky-300 hover:bg-blue-700 sm:right-6 sm:px-4"><span className="hidden sm:inline">{t("التالي")}</span><span className="text-xl leading-none">›</span></button>
      </section>



      {sectionOn('categories') && (
      <section id="categories-grid" aria-label={t("كل الأقسام")} className={`rm-reveal ${isLight ? 'bg-white' : 'bg-[#0B1930]'} px-3 pt-6 pb-7`}>
        <div className="mx-auto max-w-7xl">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className={`text-base font-black sm:text-lg ${isLight ? 'text-[#0A192F]' : 'text-white'}`}>{t("كل الأقسام")}</h2>
            <span className={`text-xs font-bold ${mutedClass}`}>{categoryTiles.length} {t("أقسام")}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {categoryTiles.map((tile) => (
              <button
                key={tile.id}
                onClick={() => goCategory(tile.id)}
                className="rm-tap group relative overflow-hidden rounded-2xl border border-white/10 text-right shadow-lg transition duration-300 hover:-translate-y-1 hover:border-sky-300/60 hover:shadow-[0_12px_30px_rgba(6,16,38,0.45)]"
              >
                <div className="relative aspect-[287/190] w-full overflow-hidden">
                  {tile.image
                    ? <img src={tile.image} alt={tile.title} loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-105" />
                    : <span className="absolute inset-0 bg-gradient-to-br from-[#0A2A5E] via-[#0A192F] to-[#061026]" />}
                  <span className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#061026] via-[#061026]/85 to-transparent" />
                  {!tile.image && <span className="absolute right-2.5 top-2 text-2xl drop-shadow">{tile.icon}</span>}
                  <strong className="absolute inset-x-0 bottom-0 line-clamp-2 px-3 pb-2.5 pl-10 text-[13px] font-black leading-tight text-white drop-shadow sm:text-sm">{tile.title}</strong>
                  <span aria-hidden="true" className="absolute bottom-2.5 left-2.5 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-[#0A192F] transition group-hover:bg-[#0066FF] group-hover:text-white">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5"><path d="M15 5l-7 7 7 7" /></svg>
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
      )}

      {sectionOn('promotions') && activePromotions.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pb-10">
          <div className="rounded-3xl border border-sky-500/30 bg-gradient-to-l from-[#0c2b56] to-[#0a1830] p-5 sm:p-7">
            <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-xs font-black tracking-widest text-sky-300">LIMITED OFFERS</p><h2 className="mt-1 text-xl font-black text-white sm:text-2xl">{t("العروض الحالية")}</h2></div><button onClick={() => goCategory('offers')} className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-black text-white">{t("كل العروض")}</button></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activePromotions.slice(0,3).map((promo) => <button key={promo.id} onClick={() => goCategory('offers')} className="rounded-xl border border-white/15 bg-white/5 p-4 text-right transition hover:bg-white/10"><strong className="block text-sm text-white">{promo.title}</strong><span className="mt-2 block text-xs text-sky-200">{t("خصم {0}", promo.discountType === 'percentage' ? `${promo.discountValue}%` : formatEGP(promo.discountValue))}</span></button>)}
            </div>
          </div>
        </section>
      )}


      {(() => {
        if (!sectionOn('recent')) return null;
        const recentProducts = (recentIds || []).map((id) => visibleProducts.find((p) => p.id === id)).filter(Boolean).slice(0, 8);
        if (recentProducts.length === 0) return null;
        return (
          <section style={sectionOrder('recent')} className="mx-auto max-w-7xl px-4 pb-10">
            <div className="mb-4"><p className="text-xs font-black text-sky-500">{t("من آخر زيارة")}</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">{store.settings?.sectionTitles?.recent || t("شفتها مؤخرًا")}</h2></div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {recentProducts.map((p) => (
                <button key={p.id} onClick={() => onOpenProduct(p)} className={`w-36 shrink-0 overflow-hidden rounded-2xl border border-[#0066FF]/30 text-right transition hover:border-[#0066FF] ${isLight ? 'bg-white' : 'bg-[#0A192F]/85'}`}>
                  {p.images?.[0] ? <img loading="lazy" decoding="async" src={p.images[0]} alt={pick(p.title, p.titleEn)} className="h-28 w-full object-cover" /> : <div className="flex h-28 w-full items-center justify-center text-[#0066FF]/40"><ImageIcon className="h-6 w-6" /></div>}
                  <div className="p-2.5"><div className="truncate text-[11px] font-extrabold">{pick(p.title, p.titleEn)}</div><div className="mt-0.5 text-[11px] font-black text-[#0066FF]">{formatEGP(p.basePrice)}</div></div>
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      {/* الأكثر مبيعاً من الطلبات الحقيقية فقط — يختفي القسم عند عدم وجود مبيعات */}
      {(() => {
        if (!sectionOn('bestsellers')) return null;
        const bestProducts = (bestsellerTitles || []).map((t) => visibleProducts.find((p) => p.title === t)).filter(Boolean).slice(0, 4);
        if (bestProducts.length === 0) return null;
        return (
          <section style={sectionOrder('bestsellers')} className="rm-reveal mx-auto max-w-7xl px-4 pb-14">
            <div className="mb-6 flex items-end justify-between gap-4"><div><p className="text-xs font-black text-sky-500">{t("اختيار العملاء")}</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">{store.settings?.sectionTitles?.bestsellers || t("الأكثر مبيعاً")}</h2><div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" /></div><button onClick={() => onNavigate('shop')} className="text-xs font-black text-sky-500">{t("تسوق الكل ←")}</button></div>
            <div className="rm-row flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [-ms-overflow-style:none] [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-4">
              {bestProducts.map((product) => (
                <div key={product.id} className="w-[68vw] max-w-[270px] shrink-0 snap-start sm:w-auto sm:max-w-none"><ProductCard key={product.id} product={product} promotions={store.promotions} reviews={store.reviews} isLight={isLight}
                  onOpen={() => onOpenProduct(product)} onAddToCart={() => onAddToCart(product.id)}
                  isWishlisted={wishlist.includes(product.id)} onToggleWishlist={() => onToggleWishlist(product.id)}
                  isBestseller={true} /></div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* الخزانة — علاقة ملابس تفاعلية بالمنتجات الأكثر مبيعًا فعليًا */}
      {(() => {
        if (!sectionOn('wardrobe')) return null;
        const ranked = (wardrobeIds || []).map((id) => visibleProducts.find((p) => String(p.id) === String(id))).filter(Boolean);
        const withImage = (list) => list.filter((p) => (p.images || []).length > 0);
        const rankedImaged = withImage(ranked);
        const items = (rankedImaged.length >= 3 ? rankedImaged : withImage(visibleProducts)).slice(0, 12);
        if (items.length < 2) return null;
        return (
          <section style={sectionOrder('wardrobe')} className="rm-reveal mx-auto w-full max-w-7xl px-4 pb-14">
            <div className="mb-2 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-black text-sky-500">{t("تنسيق كامل")}</p>
                <h2 className="mt-2 text-2xl font-black sm:text-3xl">{store.settings?.sectionTitles?.wardrobe || t("الخزانة")}</h2>
                <p className={`mt-2 text-xs ${mutedClass}`}>{t("اسحب العلاقة يمين وشمال — القطعة اللي في النص بتكبر، ولو سحبت كفاية بتلف وتوريك ضهرها.")}</p>
                <div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" />
              </div>
              <button onClick={() => onNavigate('shop')} className="shrink-0 whitespace-nowrap text-xs font-black text-sky-500">{t("تسوق الكل ←")}</button>
            </div>
            <WardrobeRail items={items} isLight={isLight} promotions={store.promotions}
              onOpenProduct={onOpenProduct} onAddToCart={onAddToCart} />
          </section>
        );
      })()}

      {sectionOn('latest') && (
      <section style={sectionOrder('latest')} className={`rm-reveal mx-auto max-w-7xl px-4 pb-14 `}>
        <div className="mb-6 flex items-end justify-between gap-4"><div><p className="text-xs font-black text-sky-500">{t("وصل حديثًا")}</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">{store.settings?.sectionTitles?.latest || t("أحدث المنتجات")}</h2><div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" /></div><button onClick={() => onNavigate('shop')} className="text-xs font-black text-sky-500">{t("تسوق الكل ←")}</button></div>
        {visibleProducts.length === 0 ? (
          <div className={`rounded-2xl border border-dashed p-8 text-center ${isLight ? 'border-slate-300 bg-white' : 'border-white/20 bg-white/5'}`}><Package className="mx-auto mb-3 h-9 w-9 text-sky-500" /><h3 className="font-black">{t("لا توجد منتجات حالياً")}</h3><p className={`mt-2 text-xs ${mutedClass}`}>{t("القسم ده بيتجهز — جرّب قسم تاني أو ارجع لنا قريب.")}</p></div>
        ) : (
          <div className="rm-row flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [-ms-overflow-style:none] [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible lg:grid-cols-4">
            {visibleProducts.slice(0,10).map((product) => (
              <div key={product.id} className="w-[68vw] max-w-[270px] shrink-0 snap-start sm:w-auto sm:max-w-none"><ProductCard key={product.id} product={product} promotions={store.promotions} reviews={store.reviews} isLight={isLight}
                onOpen={() => onOpenProduct(product)} onAddToCart={() => onAddToCart(product.id)}
                isWishlisted={wishlist.includes(product.id)} onToggleWishlist={() => onToggleWishlist(product.id)}
                isBestseller={(bestsellerTitles || []).includes(product.title)} /></div>
            ))}
          </div>
        )}
      </section>
      )}

      {sectionOn('howto') && (
      <section style={sectionOrder('howto')} className="rm-reveal mx-auto max-w-7xl px-4 pb-14">
        <div className="mb-5">
          <p className="text-xs font-black text-sky-500">{t("خطوات الطلب")}</p>
          <h2 className="mt-2 text-2xl font-black sm:text-3xl">{store.settings?.sectionTitles?.howto || t("اطلب في 3 خطوات")}</h2>
          <div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: <ShoppingBag className="h-6 w-6" />, title: t("اختار منتجك"), detail: t("ضيفه للسلة واختار المقاس") },
            { icon: <CreditCard className="h-6 w-6" />, title: t("أكد الأوردر"), detail: t("اكتب اسمك وعنوانك") },
            { icon: <Truck className="h-6 w-6" />, title: t("استلم"), detail: t("الدفع عند الاستلام") },
          ].map((step) => (
            <div key={step.title} className={`rounded-2xl border p-4 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0A192F]/60'}`}>
              <span className="text-[#0066FF]">{step.icon}</span>
              <strong className="mt-2 block text-sm font-black">{step.title}</strong>
              <span className={`mt-1 block text-xs ${mutedClass}`}>{step.detail}</span>
            </div>
          ))}
        </div>
      </section>
      )}

      {/* الماتشات والترتيب في آخر الصفحة — بيتحكموا من إعدادات الإدارة */}
      {store.settings.showMatches !== false && sectionOn('matches') && <div style={sectionOrder('matches')}><TodayMatches /></div>}
      {store.settings.showLeagueTable !== false && sectionOn('league') && <div style={sectionOrder('league')}><LeagueTable /></div>}

    </div>
  );
}

function LocationMapPicker({ pin, onPin }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onPinRef = useRef(onPin);
  onPinRef.current = onPin;

  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    const map = L.map(containerRef.current).setView([30.0444, 31.2357], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    map.on('click', (e) => {
      onPinRef.current({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) });
    });
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; markerRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pin) return;
    if (markerRef.current) markerRef.current.setLatLng([pin.lat, pin.lng]);
    else {
      markerRef.current = L.circleMarker([pin.lat, pin.lng], {
        radius: 9, color: '#0A192F', weight: 2, fillColor: '#0066FF', fillOpacity: 0.9,
      }).addTo(map);
    }
    map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 15));
  }, [pin]);

  return <div ref={containerRef} className="h-56 w-full overflow-hidden rounded-xl border border-[#0066FF]/30" style={{ zIndex: 0 }} />;
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

function getWhatsAppDigits(settings) {
  const raw = String(settings?.whatsappNumber || '').replace(/[^0-9]/g, '');
  if (!raw) return '';
  if (raw.startsWith('00')) return raw.slice(2);
  if (raw.startsWith('0')) return '20' + raw.slice(1);
  return raw;
}

function ProductCard({
  product,
  promotions,
  reviews,
  isLight,
  onOpen,
  onAddToCart,
  isWishlisted,
  onToggleWishlist,
  isBestseller,
}) {
  const pricing = getEffectivePrice(product.basePrice, product.id, product.sportId, promotions);
  const ratingStats = getProductRatingStats(product.id, reviews);
  const totalStock = product.variants.reduce((sum, v) => sum + Number(v.stockQty || 0), 0);
  const isNew = product.createdAt && (Date.now() - new Date(product.createdAt).getTime()) < 14 * 24 * 60 * 60 * 1000;
  // السعر المشطوب: السعر قبل الخصم اللي صاحب المتجر كتبه، أو سعر المنتج الأصلي لو فيه عرض ساري
  const compareAt = Math.max(Number(product.oldPrice) || 0, pricing.hasDiscount ? Number(product.basePrice) : 0);
  const strikePrice = compareAt > pricing.finalPrice ? compareAt : 0;
  const offPercent = strikePrice > 0 ? Math.round(((strikePrice - pricing.finalPrice) / strikePrice) * 100) : 0;

  return (
    <div
      className={`rm-tap group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#0066FF]/30 transition duration-300 hover:-translate-y-1 hover:border-[#0066FF] hover:shadow-[0_0_28px_rgba(0,212,255,0.3)] ${
        isLight
          ? 'bg-white text-[#0A192F]'
          : 'bg-gradient-to-b from-[#0A192F]/85 to-[#0A192F] text-white'
      }`}
    >
      <div>
        <div onClick={onOpen} className="relative aspect-square cursor-pointer overflow-hidden bg-[#0A192F]">
          {product.images?.[0] ? (
            <img
              src={product.images[0]}
              alt={pick(product.title, product.titleEn)}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-contain transition duration-500"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center text-[#0066FF]/40">
              <ImageIcon className="h-10 w-10" />
              <span className="mt-1 text-[10px]">{t("بدون صورة")}</span>
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-col gap-1.5">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist();
              }}
              className={`rounded-xl border p-2 backdrop-blur-md transition ${
                isWishlisted
                  ? 'border-[#0066FF] bg-[#0066FF] text-[#0A192F]'
                  : 'border-[#0066FF]/30 bg-[#0A192F]/75 text-white hover:border-[#0066FF]'
              }`}
              title={t("المفضلة")}
            >
              <Heart className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1">
            {isNew && (
              <span className="rounded-lg border border-sky-400/60 bg-[#0A192F]/90 px-2 py-0.5 text-[10px] font-black text-sky-300">
                {t("جديد")}
              </span>
            )}
            {isBestseller && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2 py-0.5 text-[10px] font-black text-[#0A192F]">
                <Zap className="h-3 w-3" />{t("الأكثر مبيعًا")}</span>
            )}
            {strikePrice > 0 && (
              <span
                style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                className="rounded-lg bg-[#0066FF] px-2.5 py-1 text-[11px] font-black text-[#0A192F] shadow-[0_0_16px_rgba(0,212,255,0.75)]"
              >
                {t("خصم {0}%", offPercent)}
              </span>
            )}
            {ratingStats.count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[#0066FF]/50 bg-[#0A192F]/90 px-2 py-0.5 text-[10px] font-extrabold text-[#0066FF]">
                <Star className="h-3 w-3 fill-[#0066FF]" />
                <span>{ratingStats.avg} ({ratingStats.count})</span>
              </span>
            )}
            {totalStock === 0 && (
              <span className="rounded-lg border border-white/30 bg-[#0A192F]/90 px-2.5 py-0.5 text-[11px] md:text-[10px] font-bold text-[#A0AEC0]">{t("نفد المخزون")}</span>
            )}
          </div>

        <div className="px-3 pt-3 text-center">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0066FF]">{product.brand || 'REMONTADA'}</div>
          <h3 onClick={onOpen} className="mt-1 cursor-pointer text-[15px] font-extrabold leading-tight hover:text-[#0066FF]">
            {pick(product.title, product.titleEn)}
          </h3>
          {(() => {
            const seen = new Map();
            (product.variants || []).forEach((v) => {
              const name = String(v.colorName || '').trim();
              if (name && !seen.has(name)) seen.set(name, v.colorHex || '#0066FF');
            });
            if (seen.size < 2) return null;
            return (
              <div className="mt-2 flex justify-center gap-1.5" aria-label={t("الألوان المتاحة")}>
                {[...seen.entries()].map(([name, hex]) => (
                  <span key={name} title={name} className="h-3.5 w-3.5 rounded-full border border-slate-400/60" style={{ background: hex }} />
                ))}
              </div>
            );
          })()}
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {(() => {
              // مقاس واحد لكل مقاس: بنجمع نفس المقاس من كل الألوان ونعرضه مرة واحدة، والمقاس يعتبر متاح لو أي لون منه فيه مخزون
              const bySize = new Map();
              (product.variants || []).forEach((v) => {
                const size = String(v.size || '').trim();
                if (!size) return;
                bySize.set(size, (bySize.get(size) || 0) + Number(v.stockQty || 0));
              });
              return [...bySize.entries()].map(([size, qty]) => (
                <span
                  key={size}
                  className={`rounded border px-1.5 py-0.5 text-[10px] ${
                    qty > 0
                      ? 'border-[#0066FF]/30 text-[#0066FF]'
                      : 'border-white/10 text-[#A0AEC0]/35 line-through'
                  }`}
                >
                  {size}
                </span>
              ));
            })()}
          </div>
        </div>
      </div>

      <div className="mt-auto px-3 pb-3 pt-2">
        <div className="mb-2 text-center">
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="whitespace-nowrap text-base font-black text-[#0066FF]">
            {formatEGP(pricing.finalPrice)}
          </div>
          {strikePrice > 0 && (
            <div className="text-[11px] line-through opacity-60">{formatEGP(strikePrice)}</div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={totalStock === 0}
            onClick={onAddToCart}
            className="h-11 flex-1 whitespace-nowrap rounded-full bg-[#0066FF] text-xs font-black text-white transition hover:bg-[#1592ff] disabled:opacity-35"
          >
            {totalStock === 0 ? t("غير متوفر") : t("أضف للسلة")}
          </button>
          <button
            type="button"
            onClick={onOpen}
            aria-label={t("تفاصيل المنتج")}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#0066FF]/40 text-[#0066FF] transition hover:bg-[#0066FF] hover:text-white"
          >
            <Eye className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6.5 إدارة بانرات الصفحة الرئيسية (إضافة / تعديل / حذف / ترتيب)
// ============================================================================

function AdminBannersManager({ store, setStore, isLight, notify }) {
  const banners = Array.isArray(store.banners) ? store.banners : [];
  const emptyDraft = { id: '', title: '', subtitle: '', titleEn: '', subtitleEn: '', ctaEn: '', image: '', imageMobile: '', cta: t("تسوق الآن"), category: 'all' };
  const [draft, setDraft] = useState(emptyDraft);
  const setBanners = (next) => setStore((prev) => ({ ...prev, banners: next }));
  const card = `rounded-2xl border p-4 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0A192F]/60'}`;
  const input = `w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`;
  const save = () => {
    if (!draft.image) { notify(t("ارفع صورة البانر الأول")); return; }
    if (draft.id) setBanners(banners.map((b) => (b.id === draft.id ? { ...draft } : b)));
    else setBanners([...banners, { ...draft, id: `banner-${Date.now()}` }]);
    setDraft(emptyDraft);
    notify(t("تم حفظ البانر"));
  };
  const move = (index, dir) => {
    const next = [...banners];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setBanners(next);
  };
  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="text-sm font-black text-[#0066FF]">{draft.id ? t("تعديل بانر") : t("إضافة بانر جديد")}</h3>
        <p className={`mt-1 text-[11px] font-bold ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{t("لو مفيش بانرات مضافة، الموقع بيعرض البانرات الافتراضية. أول ما تضيف بانر بيحل مكانهم.")}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input className={input} placeholder={t("العنوان الرئيسي (اختياري)")} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <input className={input} placeholder={t("العنوان الفرعي (اختياري)")} value={draft.subtitle} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} />
          <input className={input} placeholder={t("نص الزرار (مثال: تسوق الآن)")} value={draft.cta} onChange={(e) => setDraft({ ...draft, cta: e.target.value })} />
          <input className={input} dir="ltr" placeholder={t("العنوان بالإنجليزي (اختياري)")} value={draft.titleEn || ''} onChange={(e) => setDraft({ ...draft, titleEn: e.target.value })} />
          <input className={input} dir="ltr" placeholder={t("العنوان الفرعي بالإنجليزي (اختياري)")} value={draft.subtitleEn || ''} onChange={(e) => setDraft({ ...draft, subtitleEn: e.target.value })} />
          <input className={input} dir="ltr" placeholder={t("نص الزرار بالإنجليزي (اختياري)")} value={draft.ctaEn || ''} onChange={(e) => setDraft({ ...draft, ctaEn: e.target.value })} />
          <select className={input} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            <option value="all">{t("الزرار يودي على: كل المنتجات")}</option>
            {(store.categories || PRODUCT_CATEGORIES).map((c) => (
              <option key={c.id} value={c.id}>{t("الزرار يودي على:")} {pick(t(c.name), c.nameEn)}</option>
            ))}
          </select>
        </div>
        <div className={`mt-3 rounded-2xl border p-3 ${isLight ? 'border-slate-200 bg-[#F3F8FF]' : 'border-white/10 bg-[#0A192F]/60'}`}>
          <div className="text-[11px] font-black text-[#0066FF]">{t("صورة البانر — دي اللي بتظهر في الواجهة الرئيسية للموقع (أول حاجة الزائر بيشوفها)")}</div>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <div className="flex flex-col items-center gap-1">
              {draft.image
                ? <img src={draft.image} alt="" className="h-16 w-28 rounded-lg border border-[#0066FF]/30 object-cover" />
                : <span className={`flex h-16 w-28 items-center justify-center rounded-lg border border-dashed border-[#0066FF]/40 text-[10px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{t("مفيش صورة")}</span>}
              <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{draft.image ? t("الصورة الحالية") : t("لسه مفيش صورة")}</span>
            </div>
            <label className="cursor-pointer rounded-xl bg-[#0066FF] px-4 py-2 text-[11px] font-black text-[#0A192F] shadow-[0_0_16px_rgba(0,212,255,0.35)]">
              {t("اختر صورة من الجهاز")}
              <input type="file" accept="image/*" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { setDraft((d) => ({ ...d, image: '', imageMobile: '' })); const url = await compressAndUploadImage(f, 1400, 0.82, 'banners'); setDraft((d) => ({ ...d, image: url, imageMobile: '' })); notify(t("تم رفع صورة البانر")); } catch { notify(t("تعذر قراءة الصورة")); }
              }} className="hidden" />
            </label>
            {draft.image && (
              <button type="button" onClick={() => setDraft((d) => ({ ...d, image: '' }))} className="rounded-lg border border-[#0066FF]/40 px-3 py-2 text-[11px] font-black text-[#A0AEC0]">{t("حذف الصورة")}</button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-black text-[#0066FF]">{t("صورة الموبايل (اختياري)")}</div>
              <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{draft.imageMobile ? t("الموبايل بيعرض الصورة دي بدل صورة الديسكتوب") : t("سايبها فاضية = الموبايل بيعرض نفس الصورة")}</div>
            </div>
            {draft.imageMobile && <img src={draft.imageMobile} alt="" className="h-12 w-20 rounded-lg border border-[#0066FF]/30 object-cover" />}
            <label className="cursor-pointer rounded-xl border border-[#0066FF]/50 px-3 py-2 text-[11px] font-black text-[#0066FF]">
              {t("اختر صورة الموبايل")}
              <input type="file" accept="image/*" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { const url = await compressAndUploadImage(f, 900, 0.82, 'banners'); setDraft((d) => ({ ...d, imageMobile: url })); notify(t("تم رفع صورة الموبايل")); } catch { notify(t("تعذر قراءة الصورة")); }
              }} className="hidden" />
            </label>
            {draft.imageMobile && (
              <button type="button" onClick={() => setDraft((d) => ({ ...d, imageMobile: '' }))} className="rounded-lg border border-[#0066FF]/40 px-3 py-2 text-[11px] font-black text-[#A0AEC0]">{t("حذف صورة الموبايل")}</button>
            )}
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={save} className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-white">{draft.id ? t("حفظ التعديل") : t("إضافة البانر")}</button>
          {draft.id && <button type="button" onClick={() => setDraft(emptyDraft)} className="rounded-xl border border-[#0066FF]/40 px-4 py-2 text-xs font-black text-[#0066FF]">{t("إلغاء")}</button>}
        </div>
      </div>

      <div className={card}>
        <h3 className="text-sm font-black text-[#0066FF]">{t("البانرات الحالية (")}{banners.length})</h3>
        {banners.length === 0 ? (
          <p className={`mt-2 text-[11px] font-bold ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{t("مفيش بانرات مضافة — الموقع شغال بالبانرات الافتراضية.")}</p>
        ) : (
          <div className="mt-3 space-y-2">
            {banners.map((b, i) => (
              <div key={b.id} className={`flex items-center gap-3 rounded-xl border p-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                <div className="flex shrink-0 flex-col items-center gap-0.5">
                  <img src={b.image} alt="" className="h-12 w-20 rounded-lg object-cover" />
                  <span className="text-[9px] text-[#A0AEC0]">{t("الصورة الحالية")}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-extrabold">{b.title || t("(بدون عنوان)")}</div>
                  <div className={`truncate text-[11px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{b.subtitle || '—'}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => move(i, -1)} className="rounded-lg border border-[#0066FF]/30 px-2 py-1 text-[11px] font-black text-[#0066FF]">▲</button>
                  <button type="button" onClick={() => move(i, 1)} className="rounded-lg border border-[#0066FF]/30 px-2 py-1 text-[11px] font-black text-[#0066FF]">▼</button>
                  <button type="button" onClick={() => setDraft({ ...b })} className="rounded-lg bg-[#0066FF] px-2 py-1 text-[11px] font-black text-white">{t("تعديل")}</button>
                  <button type="button" onClick={() => { setBanners(banners.filter((x) => x.id !== b.id)); notify(t("تم حذف البانر")); }} className="rounded-lg border border-red-400/50 px-2 py-1 text-[11px] font-black text-red-400">{t("حذف")}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 7. صفحة المتجر والفلاتر (ShopView)
// ============================================================================

function ShopView({
  store,
  isLight,
  products,
  filterSport,
  setFilterSport,
  filterCategory,
  setFilterCategory,
  onSelectCategory,
  filterGender,
  setFilterGender,
  filterDiscountOnly,
  setFilterDiscountOnly,
  filterSize,
  setFilterSize,
  minPrice,
  setMinPrice,
  maxPrice,
  setMaxPrice,
  sortBy,
  setSortBy,
  onOpenProduct,
  onAddToCart,
  wishlist,
  onToggleWishlist,
  onGoAdmin,
  bestsellerTitles,
  filtersActive,
  onClearFilters,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const availableSizes = [...new Set(store.products.filter((product) => product.isActive && (filterCategory === 'all' || product.categoryId === filterCategory)).flatMap((product) => (product.variants || []).map((variant) => variant.size).filter(Boolean)))].sort();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-2xl font-black sm:text-3xl">
            {filterDiscountOnly ? t("العروض") : (filterCategory === 'all' ? t("كل المنتجات") : ((store.categories || PRODUCT_CATEGORIES).find((c) => c.id === filterCategory)?.name || t("القسم")))}
          </h1>
          <p className={`mt-1 text-xs font-bold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{products.length}  {t("منتج")}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold lg:hidden ${
              filtersActive ? 'border-[#0066FF] bg-[#0066FF] text-white' : 'border-[#0066FF]/45 text-[#0066FF]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{t("الفلاتر")}</span>
          </button>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-4 py-2.5 text-xs font-bold outline-none ${
              isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            <option value="newest">{t("الأحدث")}</option>
            <option value="top-rated">{t("الأعلى تقييماً")}</option>
            <option value="price-asc">{t("السعر: الأقل أولاً")}</option>
            <option value="price-desc">{t("السعر: الأعلى أولاً")}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside
          className={`${filtersOpen ? 'block' : 'hidden'} h-fit space-y-3 rounded-2xl border border-[#0066FF]/30 p-4 lg:col-span-3 lg:block lg:space-y-4 lg:p-5 ${
            isLight ? 'bg-white' : 'bg-[#0A192F]/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-sm font-black text-[#0066FF]">
            <span className="inline-flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" />{t("الفلاتر")}</span>
            <button type="button" onClick={() => setFiltersOpen(false)} className="rounded-lg border border-[#0066FF]/40 px-2 py-1 text-[11px] font-extrabold lg:hidden">{t("إغلاق")}</button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold">{t("القسم")}</label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className={`w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            >
              <option value="all">{t("كل الأقسام")}</option>
              {(store.categories || PRODUCT_CATEGORIES).map((category) => (
                <option key={category.id} value={category.id}>{pick(t(category.name), category.nameEn)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold">{t("الرياضة")}</label>
            <select
              value={filterSport}
              onChange={(e) => setFilterSport(e.target.value)}
              className={`w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            >
              <option value="all">{t("كل الرياضات")}</option>
              {store.sports.map((s) => (
                <option key={s.id} value={s.id}>{t(s.name)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold">{t("الفئة")}</label>
            <select
              value={filterGender}
              onChange={(e) => setFilterGender(e.target.value)}
              className={`w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            >
              <option value="all">{t("الكل")}</option>
              <option value="men">{t("رجالي")}</option>
              <option value="women">{t("نسائي")}</option>
              <option value="unisex">{t("للجنسين")}</option>
              <option value="kids">{t("أطفال")}</option>
            </select>
          </div>


          <div>
            <label className="mb-1.5 block text-xs font-bold">{t("المقاس")}</label>
            <select value={filterSize} onChange={(e) => setFilterSize(e.target.value)} className={`w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}>
              <option value="all">{t("كل المقاسات")}</option>
              {availableSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold">{t("السعر")}</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" inputMode="decimal" data-num="num" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder={t("من")} className={`min-w-0 w-full rounded-xl border border-[#0066FF]/35 px-2 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
              <input type="text" inputMode="decimal" data-num="num" min="0" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder={t("إلى")} className={`min-w-0 w-full rounded-xl border border-[#0066FF]/35 px-2 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-bold">
            <input
              type="checkbox"
              checked={filterDiscountOnly}
              onChange={(e) => setFilterDiscountOnly(e.target.checked)}
              className="accent-[#0066FF]"
            />
            <span>{t("المخفضة فقط")}</span>
          </label>
        </aside>

        <div className="lg:col-span-9">
          {products.length === 0 && filtersActive ? (
            <div
              data-testid="no-results"
              className={`rounded-3xl border border-dashed border-[#0066FF]/35 p-10 text-center ${
                isLight ? 'bg-white' : 'bg-[#0A192F]/35'
              }`}
            >
              <Search className="mx-auto mb-3 h-12 w-12 text-[#0066FF]" />
              <h3 className="text-lg font-black">{t("مفيش نتائج مطابقة")}</h3>
              <p className="mt-2 text-xs opacity-70">{t("غيّر الفلاتر وجرب تاني.")}</p>
              <button
                onClick={onClearFilters}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-6 py-3 text-xs font-black text-white"
              >
                <span>{t("مسح الفلاتر")}</span>
              </button>
            </div>
          ) : products.length === 0 ? (
            <div
              className={`rounded-3xl border border-dashed border-[#0066FF]/35 p-14 text-center ${
                isLight ? 'bg-white' : 'bg-[#0A192F]/35'
              }`}
            >
              <Package className="mx-auto mb-3 h-12 w-12 text-[#0066FF]" />
              <h3 className="text-lg font-black">{t("لا توجد منتجات حالياً")}</h3>
              <p className="mt-2 text-xs font-bold text-slate-400">{t("القسم ده بيتجهز — جرّب قسم تاني أو ارجع لنا قريب.")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-3">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  promotions={store.promotions}
                  reviews={store.reviews}
                  isLight={isLight}
                  onOpen={() => onOpenProduct(product)}
                  onAddToCart={() => onAddToCart(product.id)}
                  isWishlisted={wishlist.includes(product.id)}
                  onToggleWishlist={() => onToggleWishlist(product.id)}
                  isBestseller={(bestsellerTitles || []).includes(product.title)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. حاسبة المقاس الذكية المتطورة (ملابس رياضية + أحذية رياضية)
// ============================================================================

// جدول المقاسات المرجعي (متوافق مع نطاقات حاسبة المقاسات)
function SizeChartTables() {
  const apparel = [
    ['XS', '84 - 89', '69 - 74'],
    ['S', '90 - 95', '75 - 80'],
    ['M', '96 - 101', '81 - 86'],
    ['L', '102 - 108', '87 - 93'],
    ['XL', '109 - 116', '94 - 101'],
    ['XXL', '117 - 125', '102 - 110'],
  ];
  const footwear = [
    ['22.5', '36'], ['23.5', '37.5'], ['24.2', '38.5'], ['25.0', '40'], ['25.8', '41'],
    ['26.5', '42'], ['27.3', '43'], ['28.0', '44'], ['28.8', '45'], ['33.0', '46'],
  ];
  return (
    <div className="mt-5 space-y-5 text-xs">
      <div>
        <h3 className="mb-2 flex items-center gap-2 font-black text-[#0066FF]"><Shirt className="h-4 w-4" />  {t("جدول مقاسات الملابس (سم)")}</h3>
        <div className="overflow-hidden rounded-xl border border-[#0066FF]/30">
          <table className="w-full text-center">
            <thead>
              <tr className="bg-[#0066FF]/15 font-black text-[#0066FF]">
                <th className="px-2 py-2">{t("المقاس")}</th>
                <th className="px-2 py-2">{t("عرض الصدر")}</th>
                <th className="px-2 py-2">{t("محيط الوسط")}</th>
              </tr>
            </thead>
            <tbody>
              {apparel.map((r) => (
                <tr key={r[0]} className="border-t border-[#0066FF]/15 font-bold">
                  <td className="px-2 py-1.5 font-black text-[#0066FF]">{r[0]}</td>
                  <td className="px-2 py-1.5" dir="ltr">{r[1]}</td>
                  <td className="px-2 py-1.5" dir="ltr">{r[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 className="mb-2 flex items-center gap-2 font-black text-[#0066FF]"><Footprints className="h-4 w-4" />  {t("جدول مقاسات الأحذية (EU)")}</h3>
        <div className="overflow-hidden rounded-xl border border-[#0066FF]/30">
          <table className="w-full text-center">
            <thead>
              <tr className="bg-[#0066FF]/15 font-black text-[#0066FF]">
                <th className="px-2 py-2">{t("طول القدم حتى (سم)")}</th>
                <th className="px-2 py-2">{t("المقاس الأوروبي")}</th>
              </tr>
            </thead>
            <tbody>
              {footwear.map((r) => (
                <tr key={r[0]} className="border-t border-[#0066FF]/15 font-bold">
                  <td className="px-2 py-1.5" dir="ltr">{r[0]}</td>
                  <td className="px-2 py-1.5 font-black text-[#0066FF]">{r[1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-6 text-[#A0AEC0]">
           {t("القياسات استرشادية للقصة القياسية — لو بين مقاسين اختار الأكبر للراحة في التدريب.")} </p>
      </div>
    </div>
  );
}

function SizeFinderModal({ onClose, notify }) {
  const [mode, setMode] = useState('apparel'); // 'apparel' | 'footwear'
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [fitType, setFitType] = useState('regular');
  const [footCm, setFootCm] = useState('');

  const apparelRec = useMemo(
    () => recommendApparelSize(height, weight, fitType),
    [height, weight, fitType]
  );

  const footwearRec = useMemo(() => recommendFootwearSize(footCm), [footCm]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-3xl border border-[#0066FF]/50 bg-gradient-to-br from-[#0A192F] to-[#0A192F] p-6 text-white shadow-[0_0_50px_rgba(0,212,255,0.35)]">
        <div className="flex items-center justify-between border-b border-[#0066FF]/25 pb-4">
          <div className="flex items-center gap-2 text-[#0066FF]">
            <Ruler className="h-5 w-5" />
            <h2 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-lg font-black">
               {t("حاسبة المقاس الذكية")} </h2>
          </div>
          <button onClick={onClose} aria-label={t("إغلاق السلة")} className="rounded-xl border border-[#0066FF]/40 p-2 text-[#0066FF]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* التبديل بين الملابس الرياضية والأحذية الرياضية وجدول المقاسات */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-[#0066FF]/30 bg-[#0A192F] p-1.5 text-xs font-black">
          <button
            type="button"
            onClick={() => setMode('apparel')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition ${
              mode === 'apparel' ? 'bg-[#0066FF] text-[#0A192F]' : 'text-[#A0AEC0] hover:text-white'
            }`}
          >
            <Shirt className="h-4 w-4" />
            <span>{t("الملابس الرياضية")}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('footwear')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition ${
              mode === 'footwear' ? 'bg-[#0066FF] text-[#0A192F]' : 'text-[#A0AEC0] hover:text-white'
            }`}
          >
            <Footprints className="h-4 w-4" />
            <span>{t("الأحذية الرياضية")}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('chart')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition ${
              mode === 'chart' ? 'bg-[#0066FF] text-[#0A192F]' : 'text-[#A0AEC0] hover:text-white'
            }`}
          >
            <Ruler className="h-4 w-4" />
            <span>{t("جدول المقاسات")}</span>
          </button>
        </div>

        {mode === 'chart' ? (
          <SizeChartTables />
        ) : mode === 'apparel' ? (
          <div className="mt-5 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block font-bold text-[#0066FF]">{t("الطول (سم)")}</label>
                <input
                  type="text" inputMode="decimal" data-num="num"
                  min={100}
                  max={230}
                  placeholder={t("مثال: 178")}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="w-full rounded-xl border border-[#0066FF]/40 bg-[#0A192F] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0066FF]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-bold text-[#0066FF]">{t("الوزن (كجم)")}</label>
                <input
                  type="text" inputMode="decimal" data-num="num"
                  min={25}
                  max={200}
                  placeholder={t("مثال: 76")}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full rounded-xl border border-[#0066FF]/40 bg-[#0A192F] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0066FF]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-bold text-[#0066FF]">{t("نوع القصة المفضلة")}</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'slim', label: t("ضيقة (Slim)") },
                  { id: 'regular', label: t("قياسية (Regular)") },
                  { id: 'oversized', label: t("واسعة (Oversized)") },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFitType(opt.id)}
                    className={`rounded-xl border py-2.5 font-extrabold transition ${
                      fitType === opt.id
                        ? 'border-[#0066FF] bg-[#0066FF] text-[#0A192F]'
                        : 'border-[#0066FF]/30 bg-[#0A192F] text-[#A0AEC0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {apparelRec ? (
              <div className="rounded-2xl border border-[#0066FF] bg-[#0A192F]/80 p-5 text-center shadow-[0_0_25px_rgba(0,212,255,0.3)]">
                <div className="text-xs font-bold text-[#0066FF]">{t("المقاس الأنسب للملابس الرياضية")}</div>
                <div
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  className="my-2 text-4xl font-black text-white drop-shadow-[0_0_16px_rgba(0,212,255,0.8)]"
                >
                  {apparelRec.size}
                </div>
                <div className="flex justify-center gap-4 text-[11px] font-bold text-[#0066FF]">
                  <span>{t("محيط الصدر:")} {apparelRec.chestRange}</span>
                  <span>|</span>
                  <span>{t("محيط الخصر:")} {apparelRec.waistRange}</span>
                </div>
                <div className="mt-1.5 text-xs text-[#A0AEC0]">{apparelRec.note}</div>
                <button
                  type="button"
                  onClick={() => {
                    notify(t("تم اعتماد مقاس الملابس ({0})", apparelRec.size));
                    onClose();
                  }}
                  className="mt-4 rounded-xl bg-[#0066FF] px-5 py-2 text-xs font-black text-[#0A192F]"
                >
                   {t("اعتماد المقاس")} {apparelRec.size}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#0066FF]/30 bg-[#0A192F]/60 p-4 text-center text-[#A0AEC0]">{t("أدخل الطول والوزن ليظهر لك المقاس المناسب ومحيط الصدر والخصر تلقائياً.")}</div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block font-bold text-[#0066FF]">{t("طول القدم (سم)")}</label>
              <input
                type="text" inputMode="decimal" data-num="num"
                step="0.1"
                min={18}
                max={33}
                placeholder={t("مثال: 26.5")}
                value={footCm}
                onChange={(e) => setFootCm(e.target.value)}
                className="w-full rounded-xl border border-[#0066FF]/40 bg-[#0A192F] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0066FF]"
              />
            </div>

            {footwearRec ? (
              <div className="rounded-2xl border border-[#0066FF] bg-[#0A192F]/80 p-5 text-center shadow-[0_0_25px_rgba(0,212,255,0.3)]">
                <div className="text-xs font-bold text-[#0066FF]">{t("مقاس الحذاء الرياضي المقترح (EU)")}</div>
                <div
                  style={{ fontFamily: "'Chakra Petch', sans-serif" }}
                  className="my-2 text-4xl font-black text-white drop-shadow-[0_0_16px_rgba(0,212,255,0.8)]"
                >
                  EU {footwearRec.euSize}
                </div>
                <div className="text-xs text-[#A0AEC0]">{footwearRec.advice}</div>
                <button
                  type="button"
                  onClick={() => {
                    notify(t("تم اعتماد مقاس الحذاء (EU {0})", footwearRec.euSize));
                    onClose();
                  }}
                  className="mt-4 rounded-xl bg-[#0066FF] px-5 py-2 text-xs font-black text-[#0A192F]"
                >
                   {t("اعتماد مقاس EU")} {footwearRec.euSize}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#0066FF]/30 bg-[#0A192F]/60 p-4 text-center text-[#A0AEC0]">
                 {t("أدخل طول القدم بالسنتيمتر (من الكعب حتى أطول إصبع) لحساب مقاس الحذاء الرياضي بدقة.")} </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 9. نافذة تفاصيل المنتج (معرض صور + تكبير + اختيار المقاس واللون + التقييمات الحقيقية)
// ============================================================================

function ProductDetailModal({ product, store, onClose, onAddToCart, onRequestNamePrint, onBuyNow, onOpenProduct }) {
  const [activeImg, setActiveImg] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id || '');
  const [qty, setQty] = useState(1);
  // ألوان المنتج بترتيب ظهورها في المقاسات — كل لون بياخد صورته بنفس الترتيب
  const baseColorOptions = useMemo(() => {
    const seen = new Map();
    (product.variants || []).forEach((v) => {
      const name = String(v.colorName || '').trim();
      if (!name || seen.has(name)) return;
      seen.set(name, { name, hex: v.colorHex || '#0066FF' });
    });
    return [...seen.values()];
  }, [product.variants]);
  // أزرار الألوان بتترتب بنفس ترتيب الصور المصغرة (لما فيه ربط صريح) عشان اللون على اليمين = الصورة على اليمين
  const colorOptions = useMemo(() => {
    const imgCount = (product.images || []).length;
    const key = (c, i) => {
      const raw = (product.colorImages || {})[c.name];
      const n = Number(raw);
      return raw !== undefined && raw !== null && raw !== '' && Number.isInteger(n) && n >= 0 && n < imgCount ? n : i;
    };
    return baseColorOptions
      .map((c, i) => ({ c, k: key(c, i), i }))
      .sort((a, b) => a.k - b.k || a.i - b.i)
      .map((x) => x.c);
  }, [baseColorOptions, product.colorImages, product.images]);
  const [selectedColor, setSelectedColor] = useState(colorOptions[0]?.name || '');
  useEffect(() => {
    setSelectedColor((cur) => (colorOptions.some((c) => c.name === cur) ? cur : (colorOptions[0]?.name || '')));
  }, [colorOptions]);
  const colorVariants = colorOptions.length
    ? (product.variants || []).filter((v) => String(v.colorName || '').trim() === selectedColor)
    : (product.variants || []);
  // صورة اللون: لو فيه ربط صريح (colorImages) نستخدمه، وإلا نرجع لترتيب اللون في صور المنتج زي الأول
  const resolveColorImage = (name) => {
    const imgs = product.images || [];
    const raw = (product.colorImages || {})[name];
    const idx = Number(raw);
    if (raw !== undefined && raw !== null && raw !== '' && Number.isInteger(idx) && idx >= 0 && idx < imgs.length) return idx;
    const byOrder = baseColorOptions.findIndex((c) => c.name === name);
    return byOrder >= 0 && byOrder < imgs.length ? byOrder : 0;
  };
  useEffect(() => {
    if (!(product.images || []).length) return;
    setActiveImg(resolveColorImage(selectedColor));
  }, [selectedColor, product.id]);
  useEffect(() => {
    (product.images || []).forEach((src) => { if (typeof src === 'string' && !src.startsWith('data:')) { const im = new Image(); im.decoding = 'async'; im.src = src; } });
  }, [product.id]);
  const pickColor = (name) => {
    setSelectedColor(name);
    const imgCount = (product.images || []).length;
    if (imgCount) setActiveImg(resolveColorImage(name));
    const inColor = (product.variants || []).filter((v) => String(v.colorName || '').trim() === name);
    if (!inColor.some((v) => v.id === selectedVariantId)) {
      const firstInStock = inColor.find((v) => Number(v.stockQty) > 0) || inColor[0];
      setSelectedVariantId(firstInStock?.id || '');
      setQty(1);
    }
  };

  const selectedVariant = product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const maxStock = Number(selectedVariant?.stockQty || 0);
  const pricing = getEffectivePrice(product.basePrice, product.id, product.sportId, store.promotions);
  const ratingStats = getProductRatingStats(product.id, store.reviews);
  const compareAt = Math.max(Number(product.oldPrice) || 0, pricing.hasDiscount ? Number(product.basePrice) : 0);
  const strikePrice = compareAt > pricing.finalPrice ? compareAt : 0;
  const offPercent = strikePrice > 0 ? Math.round(((strikePrice - pricing.finalPrice) / strikePrice) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1930]/35 p-2 backdrop-blur-[2px] sm:p-4">
      <div className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#0066FF]/25 bg-white text-[#0A192F] shadow-[0_18px_60px_rgba(6,16,38,0.28)]">
        {/* شريط ثابت فوق النافذة: الإغلاق والمشاركة بيبانوا دايماً مهما نزلت في السكرول */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              aria-label={t("إغلاق")}
              className="grid h-11 w-11 place-items-center rounded-xl border border-[#0066FF]/30 bg-white text-[#0A192F] shadow-sm transition hover:bg-[#E6F0FF]"
            >
              <X className="h-6 w-6" />
            </button>
            {(store.settings?.showShareButton ?? true) !== false && <button
              onClick={() => {
                const link = `${window.location.origin}/#/p/${product.id}`;
                try { navigator.clipboard.writeText(link); } catch { /* ignore */ }
                window.open(`https://wa.me/?text=${encodeURIComponent(`${product.title} — REMONTADA SPORTSWEAR\n${link}`)}`, '_blank', 'noopener');
              }}
              title={t("مشاركة المنتج")}
              aria-label={t("مشاركة المنتج")}
              className="grid h-11 w-11 place-items-center rounded-xl border border-[#25D366]/40 bg-white text-[#1DA851] shadow-sm transition hover:bg-[#E8F8EF]"
            >
              <Upload className="h-5 w-5" />
            </button>}
          </div>
          <span className="min-w-0 flex-1 truncate text-left text-[11px] font-black text-slate-500">{pick(product.title, product.titleEn)}</span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">

        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="space-y-3 md:col-span-6">
            <div
              onClick={() => setZoomed(true)}
              className="relative aspect-square cursor-zoom-in overflow-hidden rounded-2xl border border-slate-200 bg-[#F7FAFF]"
            >
              {product.images?.[activeImg] ? (
                <img
                  src={product.images[activeImg]}
                  alt={pick(product.title, product.titleEn)}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#0066FF]/40">
                  <ImageIcon className="h-14 w-14" />
                </div>
              )}
              {product.images?.[activeImg] && (
                <span className="rm-photo-pill pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold">
                  <Eye className="h-3 w-3" />
                  <span>{t("عرض الصورة كاملة")}</span>
                </span>
              )}
            </div>

            {product.images?.length > 1 && (
              <div className="flex gap-2 overflow-x-auto">
                {product.images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      const owner = colorOptions.find((c) => resolveColorImage(c.name) === i);
                      if (owner) pickColor(owner.name);
                      else setActiveImg(i);
                    }}
                    className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 ${
                      activeImg === i ? 'border-[#0066FF]' : 'border-transparent opacity-60'
                    }`}
                  >
                    <img loading="lazy" decoding="async" src={img} alt="" className="h-full w-full bg-white object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-5 md:col-span-6">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0066FF]">{product.brand || 'REMONTADA'}</span>
                {ratingStats.count > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0066FF]">
                    <Star className="h-3.5 w-3.5 fill-[#0066FF]" />
                    <span>{ratingStats.avg} ({ratingStats.count}  {t("تقييم)")}</span>
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-2xl font-black">{pick(product.title, product.titleEn)}</h2>
            </div>

            <div className="flex items-baseline gap-3">
              <span style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-3xl font-black text-[#0066FF]">
                {formatEGP(pricing.finalPrice)}
              </span>
              {strikePrice > 0 && (
                <>
                  <span className="text-sm text-[#A0AEC0] line-through">{formatEGP(strikePrice)}</span>
                  <span className="rounded-lg bg-[#0066FF] px-2.5 py-0.5 text-xs font-black text-[#0A192F]">
                    {t("خصم {0}%", offPercent)}
                  </span>
                </>
              )}
            </div>

            {product.description && (
              <p className="text-xs leading-relaxed text-slate-600">{pick(product.description, product.descriptionEn)}</p>
            )}

            <div>
              <div className="mb-2 text-xs font-bold">
                <span>{t("اختر المقاس واللون:")}</span>
              </div>
              {colorOptions.length > 1 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {colorOptions.map((c, i) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => pickColor(c.name)}
                      aria-pressed={selectedColor === c.name}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-black transition ${
                        selectedColor === c.name
                          ? 'border-[#0066FF] bg-[#E6F0FF] text-[#0A192F]'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <span className="h-3 w-3 rounded-full border border-slate-300" style={{ backgroundColor: c.hex }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="mb-3 space-y-1 text-xs font-bold text-slate-600">
                {(() => {
                  const sizes = [...new Set(colorVariants.map((v) => v.size).filter(Boolean))];
                  return sizes.length > 0 ? (
                    <div><span className="text-[#0066FF]">{t("المقاسات المتاحة:")}</span><span>{sizes.join(' · ')}</span></div>
                  ) : null;
                })()}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {colorVariants.map((v) => {
                  const isSel = v.id === selectedVariant?.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQty(1);
                      }}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${Number(v.stockQty) <= 0 ? 'opacity-60' : ''} ${
                        isSel
                          ? 'border-[#0066FF] bg-[#E6F0FF] font-black text-[#0A192F]'
                          : 'border-slate-200 bg-[#F7FAFF] text-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-3 w-3 rounded-full border border-slate-300"
                          style={{ backgroundColor: v.colorHex || '#0066FF' }}
                        />
                        <span>{v.size}</span>
                      </span>
                      {Number(v.stockQty) <= 0
                        ? <span className="text-[10px] font-black text-red-400">{t("نفد")}</span>
                        : Number(v.stockQty) <= Number(v.lowStockThreshold ?? 3)
                          ? <span className="text-[10px] font-black text-amber-600">{t("باقي {0} فقط", v.stockQty)}</span>
                          : <span className="text-[10px] text-[#0066FF]">({v.stockQty})</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {product.supportsNamePrinting === true && (
              <div className="rounded-2xl border border-[#0066FF]/30 bg-[#F3F8FF] p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-black text-[#0066FF]">{t("عايز تطبع اسمك على المنتج؟")}</div>
                    <p className="mt-1 text-[11px] text-slate-600">{t("أضف المنتج للسلة واضغط على خيار طباعة الاسم واكتب الاسم المطلوب لكل قطعة.")}</p>
                    <p className="mt-1 text-[11px] font-bold text-[#0A192F]">{t("رسوم الطباعة:")} {formatEGP(store.settings?.namePrintingFee || 0)}  {t("للقطعة")}</p>
                  </div>
                  <button
                    type="button"
                    disabled={maxStock <= 0}
                    onClick={() => onRequestNamePrint(product.id, selectedVariant?.id, qty)}
                    className="shrink-0 rounded-xl bg-[#0066FF] px-4 py-2.5 text-xs font-black text-white disabled:opacity-40"
                  >{t("اطلب طباعة اسمك")}</button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <div className="flex items-center rounded-xl border border-[#0066FF]/30 bg-[#F7FAFF]">
                <button onClick={() => setQty(Math.max(1, qty - 1))} className="px-3.5 py-2.5 font-black text-[#0066FF]">
                  -
                </button>
                <span className="px-3 text-sm font-bold">{qty}</span>
                <button
                  onClick={() => setQty(Math.min(Math.max(1, maxStock), qty + 1))}
                  className="px-3.5 py-2.5 font-black text-[#0066FF]"
                >
                  +
                </button>
              </div>

              <button
                disabled={maxStock <= 0}
                onClick={() => onAddToCart(product.id, selectedVariant?.id, qty)}
                className="flex-1 rounded-xl bg-[#0066FF] py-3 text-xs font-black text-white hover:bg-[#0052cc] disabled:opacity-35"
              >{t("أضف للسلة")}</button>

              <button
                disabled={maxStock <= 0}
                onClick={() => onBuyNow(product.id, selectedVariant?.id, qty)}
                className="rounded-xl border border-[#0066FF] bg-white px-4 py-3 text-xs font-black text-[#0066FF]"
              >{t("اشترِ الآن")}</button>
            </div>

            {/* التقييمات الحقيقية للمنتج */}
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="text-xs font-black text-[#0066FF]">
                 {t("تقييمات العملاء (")}{ratingStats.count})
              </div>
              {ratingStats.items.length === 0 ? (
                <div className="text-[11px] text-slate-600">
                   {t("لا توجد تقييمات بعد — يمكن للمشتري تقييم المنتج من صفحة «طلباتي وتقييمي» بعد استلام الطلب.")} </div>
              ) : (
                <div className="max-h-32 space-y-2 overflow-y-auto">
                  {ratingStats.items.map((rev) => (
                    <div key={rev.id} className="rounded-xl border border-slate-200 bg-[#F7FAFF] p-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span>{rev.authorName}</span>
                        <span className="text-[#0066FF]">{rev.rating} / 5 ★</span>
                      </div>
                      {rev.comment && <p className="mt-1 text-[11px] text-slate-600">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* منتجات مقترحة من نفس القسم */}
        {(store.settings?.showSuggestedProducts ?? true) !== false && (() => {
          const others = (store.products || []).filter((p) => p.isActive !== false && p.id !== product.id);
          const sameCategory = others.filter((p) => p.categoryId === product.categoryId);
          const suggestions = [...sameCategory, ...others.filter((p) => p.categoryId !== product.categoryId)].slice(0, 8);
          if (!suggestions.length) return null;
          return (
            <div className="mt-8 border-t border-slate-200 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-black text-[#0066FF]">{t("منتجات مقترحة")}</h3>
                <span className="text-[11px] font-bold text-slate-500">{sameCategory.length ? t("من نفس القسم") : t("من المتجر")}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {suggestions.map((p) => {
                  const price = getEffectivePrice(p.basePrice, p.id, p.sportId, store.promotions);
                  return (
                    <button key={p.id} type="button" onClick={() => onOpenProduct && onOpenProduct(p)} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-right shadow-sm transition hover:-translate-y-0.5 hover:border-[#0066FF]/60">
                      <div className="aspect-square w-full overflow-hidden bg-white">
                        {p.images?.[0]
                          ? <img src={p.images[0]} alt={p.title} loading="lazy" className="h-full w-full object-contain transition group-hover:scale-105" />
                          : <span className="grid h-full w-full place-items-center text-[#0066FF]/40"><ImageIcon className="h-8 w-8" /></span>}
                      </div>
                      <div className="p-2">
                        <div className="line-clamp-2 text-[11px] font-extrabold text-[#0A192F]">{pick(p.title, p.titleEn)}</div>
                        <div className="mt-1 text-xs font-black text-[#0066FF]">{formatEGP(price.finalPrice)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        </div>
      </div>

      {/* عرض الصورة كاملة */}
      {zoomed && product.images?.[activeImg] && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#050B18]/95 p-3" onClick={() => setZoomed(false)}>
          <button type="button" aria-label={t("إغلاق")} onClick={(e) => { e.stopPropagation(); setZoomed(false); }} className="absolute top-4 right-4 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white backdrop-blur">
            <X className="h-5 w-5" />
          </button>
          <img src={product.images[activeImg]} alt={pick(product.title, product.titleEn)} onClick={(e) => e.stopPropagation()} className="max-h-[88vh] max-w-full object-contain" />
          {(product.images?.length || 0) > 1 && (
            <>
              <button type="button" aria-label={t("السابق")} onClick={(e) => { e.stopPropagation(); setActiveImg((i) => (i - 1 + product.images.length) % product.images.length); }} className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-xl text-white backdrop-blur">‹</button>
              <button type="button" aria-label={t("التالي")} onClick={(e) => { e.stopPropagation(); setActiveImg((i) => (i + 1) % product.images.length); }} className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-xl text-white backdrop-blur">›</button>
            </>
          )}
        </div>
      )}

    </div>
  );
}

// ============================================================================
// 11. سلة المشتريات وإتمام الطلب (شحن مدفوع دائماً - لا يوجد شحن مجاني)
// ============================================================================

function CartDrawer({
  store,
  setStore,
  cartDetails,
  cartSubtotal,
  setCart,
  onClose,
  onOrderCreated,
  notify,
}) {
  const [step, setStep] = useState('cart');

  // تعديل الكمية من داخل السلة: ناقص / الرقم / زايد، بحد أقصى المتاح في المخزون
  const changeQty = (item, delta) => {
    const max = Math.max(1, Number(item.variant?.stockQty) || 1);
    setCart((prev) =>
      prev.map((c) =>
        c.productId === item.productId && c.variantId === item.variantId
          ? { ...c, qty: Math.max(1, Math.min(max, (Number(c.qty) || 1) + delta)) }
          : c
      )
    );
  };
  useEffect(() => {
    try { if (step === 'checkout' && !history.state?.co) history.pushState({ ...(history.state || {}), co: true }, ''); } catch { /* ignore */ }
  }, [step]);
  useEffect(() => {
    const onPop = (e) => { if (!e.state?.co) setStep('cart'); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);

  const activeGovs = store.governorates.filter((g) => g.active);
  const [govId, setGovId] = useState(store.customerProfile?.governorateId || activeGovs[0]?.id || '');
  const [customerName, setCustomerName] = useState(store.customerProfile?.name || '');
  const [customerPhone, setCustomerPhone] = useState(store.customerProfile?.phone || '');
  // رقم تاني للتواصل (اختياري) — بيظهر للمندوب مع الرقم الأساسي
  const [altPhone, setAltPhone] = useState(store.customerProfile?.altPhone || '');
  const [city, setCity] = useState(store.customerProfile?.city || '');
  const [address, setAddress] = useState(store.customerProfile?.address || '');
  const [pin, setPin] = useState(null);
  const [formError, setFormError] = useState('');
  const [showMap, setShowMap] = useState(true);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setPin((cur) => cur || { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }),
      () => {},
      { timeout: 10000, maximumAge: 60000 }
    );
  }, []);
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [paymentRef, setPaymentRef] = useState('');
  const [walletProvider, setWalletProvider] = useState('Vodafone Cash');
  const [paymentProof, setPaymentProof] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [printOptions, setPrintOptions] = useState({});
  // تقييم المتجر/الخدمة من آخر خطوة الطلب
  const [siteRating, setSiteRating] = useState(5);
  const [siteReviewText, setSiteReviewText] = useState('');
  const submitSiteReview = () => {
    if (!siteRating) { notify(t("اختار عدد النجوم الأول")); return; }
    const review = {
      id: `rev-site-${Date.now()}`,
      productId: 'store',
      scope: 'store',
      authorName: store.customerProfile?.name || customerName.trim() || t("زائر"),
      rating: Number(siteRating),
      comment: siteReviewText.trim(),
      isApproved: false,
      createdAt: new Date().toISOString(),
    };
    setStore((prev) => ({ ...prev, reviews: [review, ...prev.reviews] }));
    setSiteReviewText('');
    notify(t("شكرًا! تقييمك وصلنا وهيظهر بعد مراجعة المتجر."));
  };
  const namePrintingFee = Math.max(0, Number(store.settings?.namePrintingFee || 0));
  const getPrintOption = (item) => printOptions[`${item.productId}-${item.variantId}`] || { enabled: false, names: Array.from({ length: item.qty }, () => ''), numbers: Array.from({ length: item.qty }, () => '') };
  const printingTotal = cartDetails.reduce((sum, item) => {
    const option = getPrintOption(item);
    return sum + (item.product.supportsNamePrinting === true && option.enabled ? item.qty * namePrintingFee : 0);
  }, 0);

  const selectedGov = activeGovs.find((g) => g.id === govId) || activeGovs[0];
  const baseShippingFee = Math.max(1, Number(selectedGov?.fee || 65));

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || !appliedCoupon.isActive) return 0;
    return appliedCoupon.discountType === 'percentage'
      ? Math.round(cartSubtotal * (Number(appliedCoupon.discountValue) / 100))
      : Math.min(cartSubtotal, Number(appliedCoupon.discountValue));
  }, [appliedCoupon, cartSubtotal]);

  const freeShipMin = Number(store.settings?.freeShippingMin || 0);
  const freeShipping = freeShipMin > 0 && (cartSubtotal - couponDiscount) > freeShipMin;
  const shippingFee = freeShipping ? 0 : baseShippingFee;
  const grandTotal = Math.max(0, cartSubtotal - couponDiscount) + shippingFee + printingTotal;

  const handleApplyCoupon = () => {
    const found = store.coupons.find(
      (c) => c.code === couponCode.trim().toUpperCase() && c.isActive
    );
    if (!found) {
      notify(t("كود الخصم غير صالح"));
      return;
    }
    setAppliedCoupon(found);
    notify(t("تم تفعيل كود الخصم ({0})", found.code));
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const fail = (m) => { setFormError(m); notify(m); };
    if (!customerName.trim() || !customerPhone.trim() || !city.trim() || !address.trim()) {
      fail(t("يرجى إدخال جميع بيانات التوصيل"));
      return;
    }
    if (!/^[0-9]{10,15}$/.test(customerPhone.trim())) {
      fail(t("اكتب رقم موبايل صحيح — أرقام إنجليزي فقط، من غير مسافات"));
      return;
    }
    const isTransfer = paymentMethod === 'instapay' || paymentMethod === 'wallet';
    if (isTransfer) {
      if (!/^01[0-9]{9}$/.test(payerPhone.trim())) { fail(t("اكتب رقم الموبايل اللي حولت منه (11 رقم)")); return; }
      if (!paymentProof) { fail(t("ارفع صورة (سكرين شوت) التحويل")); return; }
    }
    if (printingTotal > 0 && namePrintingFee <= 0) { fail(t("الإدارة لم تحدد سعر طباعة الاسم بعد")); return; }
    const missingPrintName = cartDetails.some((item) => {
      const option = getPrintOption(item);
      return item.product.supportsNamePrinting === true && option.enabled && Array.from({ length: item.qty }, (_, i) => String(option.names?.[i] || '').trim()).some((name) => !name);
    });
    if (missingPrintName) {
      fail(t("اكتب الاسم المطلوب طباعته لكل قطعة اخترت لها الطباعة"));
      return;
    }

    const orderNumber = `RMT-${Date.now().toString().slice(-6)}`;
    const newOrder = {
      id: `ord-${Date.now()}`,
      orderNumber,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      altPhone: altPhone.trim(),
      governorate: selectedGov?.name || 'القاهرة',
      city: city.trim(),
      address: address.trim(),
      location: pin ? { lat: pin.lat, lng: pin.lng } : null,
      paymentMethod,
      paymentMethodLabel: paymentMethod === 'instapay' ? 'إنستاباي (InstaPay)' : paymentMethod === 'wallet' ? `كاش من محفظة ${walletProvider}` : paymentMethod === 'cod' ? 'الدفع عند الاستلام (COD)' : paymentMethod === 'card' ? 'بطاقة بنكية' : paymentMethod,
      walletProvider: paymentMethod === 'wallet' ? walletProvider : '',
      transferNumber: paymentMethod === 'instapay' ? String(store.settings.instapayHandle || '').trim() || store.settings.walletNumber : paymentMethod === 'wallet' ? store.settings.walletNumber : '',
      paymentRef: isTransfer ? paymentRef.trim() : '',
      payerPhone: isTransfer ? payerPhone.trim() : '',
      paymentProof: isTransfer ? paymentProof : '',
      paymentStatus: isTransfer ? 'بانتظار التأكيد' : '',
      assignedAgentId: '',
      assignedAgentName: '',
      cashCollected: false,
      deliveryPhoto: '',
      deliveryNote: '',
      customerConfirmedReceipt: false,
      status: 'جديد',
      subtotal: cartSubtotal,
      discount: couponDiscount,
      shippingFee,
      total: grandTotal,
      printingTotal,
      items: cartDetails.map((d) => {
        const option = getPrintOption(d);
        const shouldPrint = Boolean(d.product.supportsNamePrinting === true && option.enabled);
        const names = shouldPrint ? Array.from({ length: d.qty }, (_, i) => String(option.names?.[i] || '').trim()) : [];
        const numbers = shouldPrint ? Array.from({ length: d.qty }, (_, i) => String(option.numbers?.[i] || '').trim()) : [];
        return { productId: d.product.id, variantId: d.variant.id, productTitle: d.product.title, size: d.variant.size, colorName: d.variant.colorName, qty: d.qty, lineTotal: d.lineTotal, printNames: names, printNumbers: numbers, printingQty: shouldPrint ? d.qty : 0, printingFee: shouldPrint ? namePrintingFee : 0, printingTotal: shouldPrint ? d.qty * namePrintingFee : 0, rated: false };
      }),
      createdAt: new Date().toISOString(),
    };

    try {
      await reserveOnlineInventory(newOrder.id, cartDetails.map((d) => ({
        productId: d.product.id,
        variantId: d.variant.id,
        productTitle: d.product.title,
        qty: d.qty,
      })), newOrder);
    } catch (error) {
      const m = error?.message || t("تعذر تأكيد الكمية من المخزون المركزي. حاول مرة أخرى.");
      setFormError(m);
      notify(m);
      return;
    }

    setStore((prev) => ({
      ...prev,
      customerProfile: {
        name: customerName.trim(),
        phone: customerPhone.trim(),
        governorateId: selectedGov?.id || prev.customerProfile.governorateId,
        city: city.trim(),
        address: address.trim(),
      },
      products: prev.products.map((prod) => {
        const bought = cartDetails.filter((d) => d.product.id === prod.id);
        if (bought.length === 0) return prod;
        return {
          ...prod,
          variants: prod.variants.map((v) => {
            const m = bought.find((b) => b.variant.id === v.id);
            return m ? { ...v, stockQty: Math.max(0, Number(v.stockQty) - m.qty) } : v;
          }),
        };
      }),
      orders: [newOrder, ...prev.orders],
    }));

    setCart([]);
    // نسخة مرجعية من الطلب للتقرير الأسبوعي (قاعدة بيانات منفصلة، لا تؤثر على الطلب نفسه)
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOrder),
    }).catch(() => {});
    onOrderCreated(newOrder);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm">
      <div className="rm-light-panel flex h-full w-full max-w-lg flex-col justify-between overflow-y-auto border-r border-[#0066FF]/40 bg-[#F5F8FF] p-6 text-[#0A192F]">
        <div>
          <div className="flex items-center justify-between border-b border-[#0066FF]/25 pb-4">
            <h2 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-xl font-black text-[#0066FF]">
              {step === 'cart' ? t("سلة المشتريات") : t("إتمام الطلب والدفع")}
            </h2>
            <button onClick={onClose} className="rounded-xl border border-[#0066FF]/35 p-2 text-[#0066FF]">
              <X className="h-4 w-4" />
            </button>
          </div>

          {cartDetails.length === 0 ? (
            <div className="py-20 text-center text-xs text-[#A0AEC0]">{t("سلة المشتريات فارغة حالياً.")}</div>
          ) : step === 'cart' ? (
            <div className="mt-5 space-y-4">
              {cartDetails.map((item) => (
                <div
                  key={`${item.productId}-${item.variantId}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#0066FF]/25 bg-[#0A192F]/65 p-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 overflow-hidden rounded-xl bg-[#0A192F]">
                      {item.product.images?.[0] && (
                        <img loading="lazy" decoding="async" src={item.product.images[0]} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-extrabold">{item.product.title}</div>
                      <div className="text-[11px] text-[#A0AEC0]">
                        {item.variant?.size} — {item.variant?.colorName}
                      </div>
                      <div className="mt-1 text-xs font-black text-[#0066FF]">{formatEGP(item.lineTotal)}</div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button type="button" onClick={() => changeQty(item, -1)} disabled={item.qty <= 1} aria-label={t("تقليل الكمية")} className="grid h-7 w-7 place-items-center rounded-lg border border-[#0066FF]/35 text-sm font-black text-[#0066FF] disabled:opacity-30">−</button>
                        <span className="min-w-6 text-center text-xs font-black">{item.qty}</span>
                        <button type="button" onClick={() => changeQty(item, 1)} disabled={item.qty >= Math.max(1, Number(item.variant?.stockQty) || 1)} aria-label={t("زيادة الكمية")} className="grid h-7 w-7 place-items-center rounded-lg border border-[#0066FF]/35 text-sm font-black text-[#0066FF] disabled:opacity-30">+</button>
                        <span className="text-[10px] font-bold text-[#7A8CA6]">{t("الكمية")}</span>
                      </div>
                      {item.product.supportsNamePrinting === true && (
                        <div className="mt-2 space-y-2 rounded-xl border border-[#0066FF]/25 bg-[#0A192F]/60 p-2">
                          <label className="flex items-center gap-2 text-[11px] font-bold text-[#0066FF]">
                            <input type="checkbox" checked={Boolean(getPrintOption(item).enabled)} onChange={(e) => { setPrintOptions((prev) => { const key = `${item.productId}-${item.variantId}`; const current = prev[key] || { names: Array.from({ length: item.qty }, () => '') }; return { ...prev, [key]: { ...current, enabled: e.target.checked, names: Array.from({ length: item.qty }, (_, i) => current.names?.[i] || '') } }; }); }} className="accent-[#0066FF]" />
                            <span>{t("طباعة اسم ورقم (+")}{formatEGP(namePrintingFee)}  {t("للقطعة)")}</span>
                          </label>
                          {getPrintOption(item).enabled && Array.from({ length: item.qty }, (_, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                            <input type="text" maxLength={18} required value={getPrintOption(item).names?.[i] || ''} onChange={(e) => setPrintOptions((prev) => { const key = `${item.productId}-${item.variantId}`; const current = prev[key] || { enabled: true, names: Array.from({ length: item.qty }, () => '') }; const names = Array.from({ length: item.qty }, (_, index) => current.names?.[index] || ''); names[i] = e.target.value; return { ...prev, [key]: { ...current, enabled: true, names } }; })} placeholder={t("اسم القطعة {0}", i + 1)} className="min-w-0 flex-1 rounded-lg border border-[#0066FF]/30 bg-[#0A192F] px-2.5 py-2 text-[11px] text-white outline-none" />
                            <input type="text" inputMode="numeric" maxLength={3} value={getPrintOption(item).numbers?.[i] || ''} onChange={(e) => { const key = `${item.productId}-${item.variantId}`; setPrintOptions((prev) => { const current = prev[key] || { enabled: true, names: Array.from({ length: item.qty }, () => ''), numbers: Array.from({ length: item.qty }, () => '') }; const numbers = Array.from({ length: item.qty }, (_, index) => current.numbers?.[index] || ''); numbers[i] = e.target.value.replace(/[^0-9]/g, ''); return { ...prev, [key]: { ...current, enabled: true, numbers } }; }); }} placeholder={t("رقم")} className="w-16 shrink-0 rounded-lg border border-[#0066FF]/30 bg-[#0A192F] px-2 py-2 text-center text-[11px] text-white outline-none" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      setCart((prev) =>
                        prev.filter((c) => !(c.productId === item.productId && c.variantId === item.variantId))
                      )
                    }
                    className="text-xs text-[#A0AEC0] hover:text-white"
                  >{t("حذف")}</button>
                </div>
              ))}

              <div className="space-y-3 rounded-2xl border border-[#0066FF]/30 bg-[#0A192F]/70 p-4">
                <label className="block text-xs font-bold text-[#0066FF]">{t("اختر المحافظة لحساب التوصيل:")}</label>
                <select
                  value={govId}
                  onChange={(e) => setGovId(e.target.value)}
                  className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3 py-2 text-xs text-white outline-none"
                >
                  {activeGovs.map((g) => (
                    <option key={g.id} value={g.id}>
                      {t(g.name)}  {t("— الشحن:")} {formatEGP(g.fee)}
                    </option>
                  ))}
                </select>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={t("كود الخصم")}
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    className="flex-1 rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-[#0A192F]"
                  >{t("تطبيق")}</button>
                </div>
              </div>
            </div>
          ) : (
            <form noValidate id="rmt-checkout" onSubmit={handleCheckoutSubmit} className="mt-5 space-y-3">
              <input
                type="text"
                required
                placeholder={t("الاسم الكامل *")}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <input
                type="tel"
                required
                placeholder={t("رقم الهاتف *")}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <input
                type="tel"
                dir="ltr"
                placeholder={t("رقم موبايل تاني (اختياري)")}
                value={altPhone}
                onChange={(e) => setAltPhone(e.target.value)}
                className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={govId}
                  onChange={(e) => setGovId(e.target.value)}
                  className="rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3 py-2.5 text-xs text-white outline-none"
                >
                  {activeGovs.map((g) => (
                    <option key={g.id} value={g.id}>{t(g.name)} ({formatEGP(g.fee)})</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder={t("المدينة / المنطقة *")}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3.5 py-2.5 text-xs text-white outline-none"
                />
              </div>
              <input
                type="text"
                required
                placeholder={t("العنوان التفصيلي *")}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3.5 py-2.5 text-xs text-white outline-none"
              />


              <div className="space-y-2 pt-2 text-xs">
                <div className="font-bold text-[#0066FF]">{t("طريقة الدفع:")}</div>
                {[
                  store.settings.codEnabled && { id: 'cod', label: t("الدفع عند الاستلام (COD)"), icon: Banknote },
                  store.settings.cardEnabled && { id: 'card', label: t("بطاقة بنكية (Paymob / Visa / Meeza)"), icon: CreditCard },
                  store.settings.instapayEnabled !== false && { id: 'instapay', label: t("إنستاباي (InstaPay)"), icon: Wallet },
                  store.settings.walletEnabled && { id: 'wallet', label: t("كاش من أي محفظة (فودافون كاش / أورنج كاش / اتصالات كاش / WE Pay)"), icon: Wallet },
                ]
                  .filter(Boolean)
                  .map((m) => {
                    const Icon = m.icon;
                    return (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-[#0066FF]/30 bg-[#0A192F]/70 p-3"
                      >
                        <span className="flex items-center gap-2 font-bold">
                          <Icon className="h-4 w-4 text-[#0066FF]" />
                          <span>{m.label}</span>
                        </span>
                        <input
                          type="radio"
                          name="payMethod"
                          checked={paymentMethod === m.id}
                          onChange={() => setPaymentMethod(m.id)}
                          className="accent-[#0066FF]"
                        />
                      </label>
                    );
                  })}
                {(paymentMethod === 'instapay' || paymentMethod === 'wallet') && (
                  <div className="space-y-2 rounded-xl border border-[#0066FF]/40 bg-[#0A192F]/70 p-3">
                    <div className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-400/10 p-3 text-[12px] font-bold leading-relaxed text-white">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <div className="font-black text-amber-300">{t("مهم قبل ما تكمل الطلب:")}</div>
                        <div>{t("لازم ترفع")}<span className="underline">{t("صورة (سكرين شوت) التحويل")}</span>{t("وتكتب")}<span className="underline">{t("رقم الموبايل اللي حولت منه")}</span>{t("، الاتنين إجباريين. رقم عملية التحويل اختياري.")}</div>
                      </div>
                    </div>
                    {paymentMethod === 'instapay' ? (
                      <>
                        <div className="font-bold">{t("حوّل المبلغ (")}{formatEGP(grandTotal)}{t(") على إنستاباي للرقم أو العنوان:")}</div>
                        <div dir="ltr" className="text-base font-black text-[#0066FF]">{String(store.settings.instapayHandle || '').trim() || store.settings.walletNumber}</div>
                        <p className="text-[10px] text-[#A0AEC0]">{t("من تطبيق البنك أو المحفظة اختار «إنستاباي» وحوّل على الرقم أو العنوان اللي فوق.")}</p>
                      </>
                    ) : (
                      <>
                        <div className="font-bold">{t("حوّل المبلغ (")}{formatEGP(grandTotal)}{t(") كاش من محفظتك للرقم:")}</div>
                        <div dir="ltr" className="text-base font-black text-[#0066FF]">{store.settings.walletNumber}</div>
                        <div className="text-[11px] font-bold">{t("من أي محفظة: اختار محفظتك")}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {['Vodafone Cash', 'Orange Cash', 'Etisalat Cash', 'WE Pay'].map((w) => (
                            <button key={w} type="button" onClick={() => setWalletProvider(w)} className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${walletProvider === w ? 'border-[#0066FF] bg-[#0066FF]/25 text-white' : 'border-[#0066FF]/30 text-[#A0AEC0]'}`}>{w}</button>
                          ))}
                        </div>
                        <p className="text-[10px] text-[#A0AEC0]">{t("من تطبيق المحفظة: تحويل على الرقم اللي فوق، وبعدها ارفع صورة التأكيد.")}</p>
                      </>
                    )}
                    <input type="tel" dir="ltr" required value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} placeholder={t("رقم الموبايل اللي حولت منه *")} className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3 py-2 text-xs text-white outline-none" />
                    <input type="text" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder={t("رقم عملية التحويل (اختياري)")} className="w-full rounded-xl border border-[#0066FF]/35 bg-[#0A192F] px-3 py-2 text-xs text-white outline-none" />
                    <label className="block text-[11px] text-[#A0AEC0]">{t("ارفع صورة (سكرين شوت) التحويل *:")} <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPaymentProof(await compressImageFile(f, 800, 0.6)); notify(t("تم رفع صورة التحويل")); } catch { notify(t("تعذر قراءة الصورة")); } }} className="mt-1 block w-full text-[11px]" />
                    </label>
                    {paymentProof && <span className="text-[11px] font-bold text-emerald-300">{t("تم إرفاق الصورة ✓")}</span>}
                    <p className="text-[10px] text-[#A0AEC0]">{t("الطلب بيتأكد بعد ما الإدارة تتأكد إن التحويل وصل.")}</p>
                  </div>
                )}
              </div>
              {/* تقييم التجربة/الخدمة — في آخر خطوة الطلب */}
              <div className="rounded-2xl border border-[#0066FF]/25 bg-[#0A192F]/50 p-3">
                <div className="text-xs font-black text-[#0066FF]">{t("قيّم تجربتك معانا (اختياري)")}</div>
                <div className="mt-1 text-[10px] text-[#A0AEC0]">{t("رأيك في المتجر والخدمة بيساعدنا نحسّن.")}</div>
                <div className="mt-2 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSiteRating(n)}
                      aria-label={t("تقييم {0} من 5", n)}
                      className="rounded-lg p-0.5"
                    >
                      <Star className={`h-5 w-5 ${n <= siteRating ? 'fill-amber-400 text-amber-400' : 'text-[#A0AEC0]'}`} />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={siteReviewText}
                  onChange={(e) => setSiteReviewText(e.target.value)}
                  placeholder={t("اكتب رأيك (اختياري)")}
                  className="mt-2 w-full rounded-xl border border-[#0066FF]/30 bg-[#0A192F] px-3 py-2 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  onClick={submitSiteReview}
                  className="mt-2 w-full rounded-xl bg-[#0066FF] py-2 text-xs font-black text-white"
                >{t("ابعت تقييمك")}</button>
              </div>
            </form>
          )}
        </div>

        {cartDetails.length > 0 && (
          <div className="mt-6 space-y-2 border-t border-[#0066FF]/25 pt-4 text-xs">
            <div className="flex justify-between text-[#A0AEC0]">
              <span>{t("المجموع الفرعي:")}</span>
              <span>{formatEGP(cartSubtotal)}</span>
            </div>
            {couponDiscount > 0 && (
              <div className="flex justify-between font-bold text-[#0066FF]">
                <span>{t("الخصم:")}</span>
                <span>- {formatEGP(couponDiscount)}</span>
              </div>
            )}
            {printingTotal > 0 && <div className="flex justify-between font-bold"><span>{t("طباعة الأسماء:")}</span><span className="text-[#0066FF]">{formatEGP(printingTotal)}</span></div>}
            <div className="flex justify-between font-bold">
              <span>{t("التوصيل (")}{selectedGov?.name}):</span>
              <span className="text-[#0066FF]">{freeShipping ? t("مجاني 🎉") : formatEGP(shippingFee)}</span>
            </div>
            {freeShipMin > 0 && !freeShipping && (
              <div className="text-[11px] font-bold text-[#A0AEC0]">{t("أضف")} {formatEGP(Math.max(0, freeShipMin + 1 - (cartSubtotal - couponDiscount)))}  {t("وهيبقى الشحن مجاني")}</div>
            )}
            <div className="flex justify-between pt-2 text-base font-black">
              <span>{t("الإجمالي النهائي:")}</span>
              <span style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-[#0066FF]">
                {formatEGP(grandTotal)}
              </span>
            </div>

            {step === 'cart' ? (
              <button
                onClick={() => setStep('checkout')}
                className="mt-2 w-full rounded-xl bg-[#0066FF] py-3.5 text-xs font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
              >
                 {t("المتابعة للدفع")} </button>
            ) : (
              <div className="mt-2">
              {formError && (
                <div role="alert" className="mb-2 rounded-xl border border-red-400/70 bg-red-950/60 px-3 py-2 text-xs font-extrabold text-red-200">{formError}</div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="rounded-xl border border-[#0066FF]/40 px-4 py-3 font-bold"
                >
                   {t("رجوع")} </button>
                <button
                  type="submit"
                  form="rmt-checkout"
                  className="flex-1 rounded-xl bg-[#0066FF] py-3 font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)]"
                >
                   {t("تأكيد الطلب (")}{formatEGP(grandTotal)})
                </button>
              </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 12. حساب العميل + شريط التتبع المرئي + تأكيد الاستلام والتقييم الإلزامي
// ============================================================================

const ORDER_STEPS = ['جديد', 'قيد التجهيز', 'تم الشحن', 'تم التسليم'];

function AccountAndRatingView({ store, setStore, isLight, onViewReceipt, notify, customerUser, customerAuthLoading, onGoogleSignIn, onCustomerSignOut, onBuyAgain, onPasswordAuth }) {
  const [ratingDrafts, setRatingDrafts] = useState({});
  const [authMode, setAuthMode] = useState('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const handleConfirmReceipt = (orderId) => {
    setStore((prev) => ({
      ...prev,
      orders: prev.orders.map((ord) =>
        ord.id === orderId
          ? { ...ord, customerConfirmedReceipt: true, status: 'تم التسليم' }
          : ord
      ),
    }));
    notify(t("تم تأكيد استلام الطلب — يمكنك الآن تقييم منتجات الطلب"));
  };

  const handleSubmitProductRating = (orderId, item) => {
    const key = `${orderId}_${item.productId}`;
    const draft = ratingDrafts[key] || { rating: 5, comment: '' };
    const chosenRating = Number(draft.rating || 5);

    if (chosenRating < 1 || chosenRating > 5) {
      notify(t("يرجى اختيار تقييم من 1 إلى 5 نجوم"));
      return;
    }

    const newReview = {
      id: `rev-${Date.now()}-${item.productId}`,
      productId: item.productId,
      orderId,
      authorName: store.customerProfile?.name || t("عميل مؤكد"),
      rating: chosenRating,
      comment: draft.comment?.trim() || '',
      createdAt: new Date().toISOString(),
    };

    setStore((prev) => ({
      ...prev,
      reviews: [newReview, ...prev.reviews],
      orders: prev.orders.map((ord) => {
        if (ord.id !== orderId) return ord;
        return {
          ...ord,
          items: (ord.items || []).map((it) =>
            it.productId === item.productId ? { ...it, rated: true } : it
          ),
        };
      }),
    }));

    notify(t('تم تسجيل تقييم "{0}" ({1}/5) وتحديث قائمة الأفضل تقييماً', item.productTitle, chosenRating));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <div>
        <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-3xl font-black">
           {t("طلباتي وتأكيد الاستلام والتقييم")} </h1>
        <p className={`mt-1 text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>
           {t("تابع مراحل طلبك، أكّد الاستلام من داخل التطبيق، ثم قيّم المنتجات التي اشتريتها.")} </p>
      </div>

      <section className={`rounded-3xl border border-[#0066FF]/35 p-5 ${isLight ? 'bg-white' : 'bg-[#0A192F]/70'}`}>
        {customerUser ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-black text-[#0066FF]">{t("أهلاً بيك في ريمونتادا")}</div>
              <div className="mt-1 truncate text-xs text-[#A0AEC0]">{customerUser.email || customerUser.user_metadata?.full_name || t("تم تسجيل الدخول بحساب Google")}</div>
            </div>
            <button type="button" onClick={onCustomerSignOut} className="rounded-xl border border-[#0066FF]/40 px-4 py-2.5 text-xs font-bold text-[#0066FF]">
               {t("تسجيل الخروج")} </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <div>
              <h2 className="text-base font-black">{authMode === 'signup' ? t("أنشئ حساب عميل جديد") : t("سجّل دخولك لحساب العميل")}</h2>
              <p className="mt-1 text-xs text-[#A0AEC0]">{t("بالإيميل وكلمة المرور، أو بحساب Google. من غير حساب تقدر تكمل الشراء عادي.")}</p>
            </div>
            <form noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (!authEmail.trim() || !authPassword) { setAuthError(t("اكتب الإيميل وكلمة المرور")); return; }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim())) { setAuthError(t("اكتب بريد إلكتروني صحيح")); return; }
                setAuthBusy(true); setAuthError('');
                try {
                  await onPasswordAuth(authMode, authEmail.trim(), authPassword);
                  setAuthPassword('');
                } catch (err) {
                  setAuthError(authMode === 'signup' ? t("تعذر إنشاء الحساب. جرّب إيميل تاني أو كلمة مرور 6 حروف على الأقل") : t("الإيميل أو كلمة المرور غير صحيحة"));
                } finally {
                  setAuthBusy(false);
                }
              }}
              className="w-full max-w-sm space-y-2 text-right"
            >
              <input type="email" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder={t("البريد الإلكتروني")} dir="ltr" className={`h-11 w-full rounded-xl border border-[#0066FF]/35 px-3 text-sm outline-none focus:border-[#0066FF] ${isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
              <input type="password" required value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder={t("كلمة المرور")} dir="ltr" className={`h-11 w-full rounded-xl border border-[#0066FF]/35 px-3 text-sm outline-none focus:border-[#0066FF] ${isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
              {authError && <p className="text-[11px] font-bold text-red-400">{authError}</p>}
              <button type="submit" disabled={authBusy} className="w-full rounded-xl bg-[#0066FF] px-5 py-3 text-sm font-black text-white transition hover:bg-[#0052cc] disabled:opacity-60">
                {authBusy ? t("لحظة...") : authMode === 'signup' ? t("إنشاء الحساب") : t("تسجيل الدخول")}
              </button>
              <button type="button" onClick={() => { setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); setAuthError(''); }} className="w-full text-[11px] font-bold text-[#0066FF]">
                {authMode === 'signup' ? t("عندك حساب بالفعل؟ سجّل الدخول") : t("معندكش حساب؟ أنشئ حساب جديد")}
              </button>
            </form>
            <div className="text-[11px] font-bold text-[#A0AEC0]">{t("أو")}</div>
            <button type="button" onClick={onGoogleSignIn} disabled={customerAuthLoading} className="inline-flex w-full max-w-sm items-center justify-center gap-3 rounded-xl bg-white px-5 py-3 text-sm font-black text-[#202124] shadow-lg transition hover:bg-slate-100 disabled:opacity-60">
              <span className="text-xl font-black text-[#4285F4]">G</span>
              {customerAuthLoading ? t("جاري التحويل إلى Google...") : t("المتابعة باستخدام Google")}
            </button>
          </div>
        )}
      </section>

      {store.orders.length === 0 ? (
        <div className={`rounded-3xl border border-dashed border-[#0066FF]/35 p-12 text-center text-xs text-[#A0AEC0] ${isLight ? 'bg-white' : 'bg-[#0A192F]/35'}`}>
           {t("لا توجد طلبات مسجلة حتى الآن.")} </div>
      ) : (
        <div className="space-y-6">
          {store.orders.map((ord) => {
            const orderItems = Array.isArray(ord.items) ? ord.items : [];
            const canRate = Boolean(ord.customerConfirmedReceipt || ord.status === 'تم التسليم');
            const currentStepIndex = ORDER_STEPS.indexOf(ord.status);

            return (
              <div
                key={ord.id}
                className={`space-y-5 rounded-3xl border border-[#0066FF]/35 p-6 ${
                  isLight ? 'bg-white' : 'bg-gradient-to-br from-[#0A192F]/80 to-[#0A192F]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#0066FF]/20 pb-4">
                  <div>
                    <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-base font-black text-[#0066FF]">
                       {t("طلب #")}{ord.orderNumber}  {t("— الحالة:")} {t(ord.status)} — {formatDateTime(ord.createdAt)}
                    </div>
                    <div className="text-xs text-[#A0AEC0]">
                       {t("الإجمالي:")} {formatEGP(ord.total)}  {t("(شامل شحن")} {formatEGP(ord.shippingFee)}) | {ord.governorate}، {ord.city}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!canRate ? (
                      <button
                        onClick={() => handleConfirmReceipt(ord.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066FF] px-4 py-2.5 text-xs font-black text-[#0A192F] shadow-[0_0_20px_rgba(0,212,255,0.45)] hover:bg-[#0066FF]"
                      >
                        <CheckSquare className="h-4 w-4" />
                        <span>{t("تأكيد استلام الطلب من التطبيق")}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-xl border border-[#0066FF]/50 bg-[#0A192F] px-3.5 py-2 text-xs font-extrabold text-[#0066FF]">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{t("تم تأكيد الاستلام")}</span>
                      </span>
                    )}

                    <button
                      onClick={() => onBuyAgain(orderItems)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/40 px-3.5 py-2 text-xs font-bold text-[#0066FF]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t("اطلب تاني")}</span>
                    </button>

                    <button
                      onClick={() => onViewReceipt(ord)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/40 px-3.5 py-2 text-xs font-bold text-[#0066FF]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>{t("الفاتورة")}</span>
                    </button>
                  </div>
                </div>

                {/* خط سير مراحل الطلب المرئي */}
                {ord.status !== 'ملغي' && (
                  <div className="grid grid-cols-4 gap-2">
                    {ORDER_STEPS.map((st, idx) => {
                      const active = currentStepIndex >= idx;
                      return (
                        <div
                          key={st}
                          className={`rounded-xl border px-3 py-2 text-center text-[11px] font-extrabold transition ${
                            active
                              ? 'border-[#0066FF] bg-[#0066FF]/20 text-[#0066FF]'
                              : 'border-[#0066FF]/15 bg-[#0A192F]/40 text-[#A0AEC0]'
                          }`}
                        >
                          {idx + 1}. {t(st)}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* منتجات الطلب وتقييمها */}
                <div className="space-y-3">
                  {orderItems.map((item, idx) => {
                    const key = `${ord.id}_${item.productId}`;
                    const draft = ratingDrafts[key] || { rating: 5, comment: '' };
                    return (
                      <div
                        key={`${item.productId}-${idx}`}
                        className={`rounded-2xl border border-[#0066FF]/25 p-4 ${
                          isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-extrabold">
                            {item.productTitle}  {t("— المقاس:")} {item.size}  {t("| اللون:")} {item.colorName} × {item.qty}
                          </div>
                          <div className="text-xs font-black text-[#0066FF]">{formatEGP(item.lineTotal)}</div>
                        </div>

                        {item.rated ? (
                          <div className="mt-2 text-xs font-bold text-[#0066FF]">{t("✓ تم تقييم هذا المنتج بنجاح")}</div>
                        ) : !canRate ? (
                          <div className="mt-2 text-[11px] text-[#A0AEC0]">{t("يجب تأكيد استلام الطلب أولاً ليتم فتح نموذج تقييم المنتج.")}</div>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#0066FF]/15 pt-3 sm:grid-cols-12">
                            <div className="sm:col-span-3">
                              <label className="mb-1 block text-[11px] font-bold text-[#0066FF]">
                                 {t("تقييمك للمنتج (إلزامي)")} </label>
                              <select
                                value={draft.rating}
                                onChange={(e) =>
                                  setRatingDrafts((prev) => ({
                                    ...prev,
                                    [key]: { ...draft, rating: Number(e.target.value) },
                                  }))
                                }
                                className={`w-full rounded-xl border border-[#0066FF]/40 px-3 py-2 text-xs font-bold outline-none ${
                                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'
                                }`}
                              >
                                <option value={5}>{t("5 نجوم — ممتاز")}</option>
                                <option value={4}>{t("4 نجوم — جيد جداً")}</option>
                                <option value={3}>{t("3 نجوم — جيد")}</option>
                                <option value={2}>{t("2 نجمة — مقبول")}</option>
                                <option value={1}>{t("1 نجمة — ضعيف")}</option>
                              </select>
                            </div>

                            <div className="sm:col-span-6">
                              <label className="mb-1 block text-[11px] font-bold text-[#A0AEC0]">{t("رأيك في الخامة والمقاس")}</label>
                              <input
                                type="text"
                                placeholder={t("اكتب تعليقك الحقيقي عن المنتج...")}
                                value={draft.comment}
                                onChange={(e) =>
                                  setRatingDrafts((prev) => ({
                                    ...prev,
                                    [key]: { ...draft, comment: e.target.value },
                                  }))
                                }
                                className={`w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
                                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'
                                }`}
                              />
                            </div>

                            <div className="flex items-end sm:col-span-3">
                              <button
                                type="button"
                                onClick={() => handleSubmitProductRating(ord.id, item)}
                                className="w-full rounded-xl bg-[#0066FF] py-2 text-xs font-black text-[#0A192F] hover:bg-[#0066FF]"
                              >{t("إرسال التقييم")}</button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 13. واجهة عامل التوصيل (تصفية حسب المندوب + تصوير عند التوصيل + تأكيد أخذ المال)
// ============================================================================

// صفحة تتبع الطلب للعميل: رقم الطلب + رقم الموبايل، بيانات حقيقية من مرآة الطلبات
function TrackOrderView({ isLight, onBuyAgain, onGoShop }) {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleTrack = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!orderNumber.trim() || !phone.trim()) {
      setError(t("اكتب رقم الطلب ورقم الموبايل المستخدم في الطلب"));
      return;
    }
    const cleanPhone = toEnDigits(phone).replace(/[^0-9]/g, '');
    if (cleanPhone.length < 8) {
      setError(t("رقم الموبايل لازم يكون أرقام بس (11 رقم زي 01XXXXXXXXX)"));
      return;
    }
    const cleanNumber = toEnDigits(orderNumber).trim().toUpperCase().replace(/\s+/g, '');
    setLoading(true);
    try {
      const r = await fetch(`/api/track-order?number=${encodeURIComponent(cleanNumber)}&phone=${encodeURIComponent(cleanPhone)}`);
      if (r.status === 404 || r.status === 400) {
        setError(t("لم نجد طلباً بهذا الرقم مع رقم الموبايل — تأكد من البيانات وحاول تاني"));
        return;
      }
      if (!r.ok) throw new Error('fail');
      const d = await r.json();
      if (!d?.order) {
        setError(t("لم نجد طلباً بهذا الرقم مع رقم الموبايل — تأكد من البيانات وحاول تاني"));
        return;
      }
      setResult(d.order);
    } catch {
      setError(t("حدث خطأ أثناء البحث — حاول مرة أخرى بعد قليل"));
    } finally {
      setLoading(false);
    }
  };

  const stepIndex = result ? ORDER_STEPS.indexOf(result.status) : -1;

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <div className="text-center">
        <span className="text-xs font-extrabold text-[#0066FF]">{t("تتبع طلبك لحظة بلحظة")}</span>
        <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="mt-1 text-3xl font-black">{t("فين طلبي؟")}</h1>
        <p className={`mt-2 text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>
           {t("اكتب رقم الطلب (مثال: RMT-123456) ورقم الموبايل الذي استخدمته في الطلب.")} </p>
      </div>

      <form noValidate onSubmit={handleTrack} className={`space-y-4 rounded-3xl border border-[#0066FF]/35 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/70'}`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#0066FF]">{t("رقم الطلب")}</label>
            <input
              value={orderNumber}
              onChange={(e) => setOrderNumber(toEnDigits(e.target.value).toUpperCase())}
              placeholder="RMT-000000"
              dir="ltr"
              className={`w-full rounded-xl border border-[#0066FF]/40 px-4 py-3 text-sm font-bold outline-none focus:border-[#0066FF] ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#0066FF]">{t("رقم الموبايل")}</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              dir="ltr"
              inputMode="tel"
              className={`w-full rounded-xl border border-[#0066FF]/40 px-4 py-3 text-sm font-bold outline-none focus:border-[#0066FF] ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}
            />
          </div>
        </div>
        {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-bold text-red-400">{error}</div>}
        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0066FF] px-5 py-3.5 text-sm font-black text-[#0A192F] shadow-[0_0_25px_rgba(0,212,255,0.45)] transition hover:brightness-110 disabled:opacity-60"
        >
          <PackageSearch className="h-5 w-5" />
          {loading ? t("جاري البحث عن طلبك...") : t("تتبع الطلب")}
        </button>
      </form>

      {result && (
        <div className={`space-y-5 rounded-3xl border border-[#0066FF]/35 p-6 ${isLight ? 'bg-white' : 'bg-gradient-to-br from-[#0A192F]/80 to-[#0A192F]'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0066FF]/20 pb-4">
            <div>
              <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-base font-black text-[#0066FF]">
                 {t("طلب #")}{result.orderNumber}
              </div>
              <div className="mt-1 text-xs text-[#A0AEC0]">
                {result.customerFirstName ? t("أهلاً {0} — ", result.customerFirstName) : ''}{t("تاريخ الطلب:")} {formatDateTime(result.createdAt)} | {placeLabel(result.governorate, result.city)}
              </div>
            </div>
            <span className={`rounded-xl px-4 py-2 text-xs font-black ${result.status === 'ملغي' ? 'border border-red-500/50 bg-red-500/15 text-red-400' : 'border border-[#0066FF]/50 bg-[#0066FF]/15 text-[#0066FF]'}`}>
              {t(result.status)}
            </span>
          </div>

          {result.status === 'ملغي' ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-bold text-red-400">{t("هذا الطلب تم إلغاؤه — لو عندك استفسار كلمنا على واتساب.")}</div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {ORDER_STEPS.map((st, idx) => (
                <div
                  key={st}
                  className={`rounded-xl border px-2 py-2.5 text-center text-[11px] font-extrabold transition ${
                    stepIndex >= idx
                      ? 'border-[#0066FF] bg-[#0066FF]/20 text-[#0066FF]'
                      : isLight ? 'border-slate-200 bg-slate-50 text-slate-400' : 'border-[#0066FF]/15 bg-[#0A192F]/40 text-[#A0AEC0]'
                  }`}
                >
                  {idx + 1}. {t(st)}
                </div>
              ))}
            </div>
          )}

          <div className={`space-y-2 rounded-2xl border border-[#0066FF]/20 p-4 text-xs ${isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/50'}`}>
            {(result.items || []).map((it, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2">
                <span className="font-bold">{it.t || it.productTitle}{(it.s || it.size) ? t(" — مقاس {0}", it.s || it.size) : ''} × {it.q || it.qty}</span>
                <span className="font-black text-[#0066FF]">{formatEGP(Number(it.p ?? it.lineTotal) || 0)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-[#0066FF]/15 pt-2 text-[#A0AEC0]">
              <span>{t("الشحن (مدفوع):")}</span>
              <span>{formatEGP(result.shippingFee)}</span>
            </div>
            {result.discount > 0 && (
              <div className="flex justify-between font-bold text-[#0066FF]">
                <span>{t("الخصم:")}</span>
                <span>- {formatEGP(result.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black">
              <span>{t("الإجمالي:")}</span>
              <span className="text-[#0066FF]">{formatEGP(result.total)}</span>
            </div>
            {result.paymentMethod && (
              <div className="text-[11px] text-[#A0AEC0]">
                {t("طريقة الدفع:")} <span className="font-bold">{result.paymentMethodLabel || ({ instapay: t("إنستاباي (InstaPay)"), wallet: t("كاش من أي محفظة"), cod: t("الدفع عند الاستلام (COD)"), card: t("بطاقة بنكية") }[result.paymentMethod] || result.paymentMethod)}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => onBuyAgain(result.items)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0066FF] px-5 py-3 text-xs font-black text-[#0A192F] shadow-[0_0_20px_rgba(0,212,255,0.45)] transition hover:brightness-110"
            >
              <RotateCcw className="h-4 w-4" />{t("اطلب نفس المنتجات تاني")}</button>
            <button
              onClick={onGoShop}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#0066FF]/40 px-5 py-3 text-xs font-bold text-[#0066FF]"
            >{t("تسوق منتجات جديدة")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// صفحة الأسئلة الشائعة وسياسات المتجر (محتوى ثابت، بدون بيانات وهمية)
const FAQ_ITEMS = [
  {
    q: t("إزاي أطلب من المتجر؟"),
    a: t("اختار المنتج والمقاس واللون، ضيفه للسلة، ثم اضغط «إتمام الطلب» واكتب بياناتك واكتب عنوانك ورقمك (وتقدر تضيف رقم تاني). بعد تأكيد الطلب هيتم التواصل معاك على رقم موبايلك قبل الشحن."),
  },
  {
    q: t("إيه طرق الدفع المتاحة؟"),
    a: t("الدفع كاش عند الاستلام (COD) — تدفع لمندوب التوصيل بعد ما يوصلك الطلب."),
  },
  {
    q: t("إزاي أتابع حالة طلبي؟"),
    a: t("من صفحة «تتبع طلبك» اكتب رقم الطلب اللي ظهر لك في الإيصال (يبدأ بـ RMT-) ورقم موبايلك، وهتشوف مرحلة الطلب الحالية: جديد، قيد التجهيز، تم الشحن، تم التسليم."),
  },
  {
    q: t("هل الشحن متاح لمحافظتي؟ وبتكلفة قد إيه؟"),
    a: t("التوصيل متاح لكل محافظات مصر، والرسوم بتختلف حسب المحافظة وبتظهر لك بوضوح في صفحة إتمام الطلب قبل ما تؤكد. ولما مجموع طلبك يعدّي حد الشحن المجاني المعلن في الشريط العلوي، الشحن بيبقى مجاني والسلة بتوضّحلك كده."),
  },
  {
    q: t("إزاي أعرف مقاسي الصح؟"),
    a: t("كل منتج فيه المقاسات المتاحة، واختيار المقاس بيظهر لك في صفحة المنتج. القياسات استرشادية للقصة القياسية — لو بين مقاسين اختار الأكبر للراحة."),
  },
  {
    q: t("هل في طباعة اسم على التيشيرت؟"),
    a: t("بعض المنتجات بتدعم طباعة الاسم برسوم إضافية. لو المنتج بيدعم الطباعة هتلاقي الاختيار داخل صفحة المنتج مع سعر الطباعة قبل ما تضيف للسلة."),
  },
  {
    q: t("إزاي أستخدم كود الخصم؟"),
    a: t("في سلة المشتريات هتلاقي خانة «كود الخصم» — اكتب الكود واضغط تفعيل، والخصم هيظهر في الإجمالي قبل تأكيد الطلب. أكواد الخصم بتتنشر في عروض المتجر."),
  },
];

function SupportView({ isLight, onGoTrack, onGoShop, storeAddress = '', mapUrl = '' }) {
  const [openIdx, setOpenIdx] = useState(0);
  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-10">
      <div className="text-center">
        <span className="text-xs font-extrabold text-[#0066FF]">{t("مساعدة ودعم")}</span>
        <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="mt-1 text-3xl font-black">{t("الأسئلة الشائعة والسياسات")}</h1>
      </div>

      {mapUrl ? (
        <section className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/70'}`}>
          <div className="flex items-center gap-2 text-sm font-black">
            <MapPin className="h-4 w-4 text-[#0066FF]" aria-hidden="true" />{t("مكان المحل")}
          </div>
          <div className={`mt-1 text-xs font-bold leading-6 ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{storeAddress}</div>
          <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0066FF] px-3 py-2 text-[11px] font-black text-white">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />{t("زورونا على الخريطة")}
          </a>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-black">
          <HelpCircle className="h-5 w-5 text-[#0066FF]" />{t("الأسئلة الشائعة")}</h2>
        {FAQ_ITEMS.map((item, idx) => (
          <div key={idx} className={`overflow-hidden rounded-2xl border border-[#0066FF]/30 ${isLight ? 'bg-white' : 'bg-[#0A192F]/70'}`}>
            <button
              onClick={() => setOpenIdx(openIdx === idx ? -1 : idx)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-right text-sm font-extrabold"
            >
              <span>{item.q}</span>
              <ChevronLeft className={`h-4 w-4 shrink-0 text-[#0066FF] transition-transform ${openIdx === idx ? '-rotate-90' : ''}`} />
            </button>
            {openIdx === idx && (
              <p className={`border-t border-[#0066FF]/15 px-5 py-4 text-xs leading-7 ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>
                {item.a}
              </p>
            )}
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-black">
          <Shield className="h-5 w-5 text-[#0066FF]" />{t("سياسات المتجر")}</h2>
        <div className={`space-y-5 rounded-3xl border border-[#0066FF]/30 p-6 text-xs leading-7 ${isLight ? 'bg-white text-[#3B5278]' : 'bg-[#0A192F]/70 text-[#A0AEC0]'}`}>
          <div>
            <h3 className="mb-1 text-sm font-black text-[#0066FF]">{t("الشحن والتوصيل")}</h3>
            <p>{t("التوصيل متاح لجميع محافظات مصر برسوم شحن مدفوعة تظهر قبل تأكيد الطلب. بعد تأكيد طلبك بيتم تجهيزه والتواصل معاك على رقم موبايلك، وتقدر تتابع كل مرحلة من صفحة «تتبع طلبك». عند إتمام الطلب بتكتب اسمك ورقمك وعنوانك التفصيلي، وتقدر تضيف رقم موبايل تاني للتواصل.")}</p>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-black text-[#0066FF]">{t("الدفع")}</h3>
            <p>{t("الدفع كاش عند الاستلام. المندوب بيسلّمك الطلب وبتدفع الإجمالي الظاهر في الإيصال (المنتجات + رسوم الشحن بعد أي خصم).")}</p>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-black text-[#0066FF]">{t("الاستبدال والاسترجاع")}</h3>
            <p>{t("راجع طلبك مع المندوب عند الاستلام. لو وصلك منتج مختلف عن طلبك أو فيه عيب واضح، تواصل معانا على واتساب المتجر خلال 48 ساعة من الاستلام مع رقم الطلب، وهنراجع الأمر معاك ونوصل لحل مناسب. المنتجات المطبوعة باسم مخصص بتكون مصنوعة خصيصًا لك، فمراجعة بيانات الطباعة قبل تأكيد الطلب مسؤوليتك.")}</p>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-black text-[#0066FF]">{t("الخصوصية")}</h3>
            <p>{t("بياناتك (الاسم، الموبايل، العنوان، موقع التوصيل) بتُستخدم فقط لتجهيز طلبك وتوصيله والتواصل معاك بخصوصه، ولا تُباع ولا تُشارك مع أي طرف خارجي خارج هذا الغرض.")}</p>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <button onClick={onGoTrack} className="inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-6 py-3 text-xs font-black text-[#0A192F] shadow-[0_0_20px_rgba(0,212,255,0.45)]">
          <PackageSearch className="h-4 w-4" />{t("تتبع طلبك")}</button>
        <button onClick={onGoShop} className="rounded-xl border border-[#0066FF]/40 px-6 py-3 text-xs font-bold text-[#0066FF]">{t("تسوق الآن")}</button>
      </div>
    </div>
  );
}

function DeliveryAgentView({ store, setStore, isLight, notify }) {
  const cameraInputRef = useRef({});
  const [selectedAgentId, setSelectedAgentId] = useState('all');
  const [cashChecks, setCashChecks] = useState({});
  const [notesDraft, setNotesDraft] = useState({});

  const visibleOrders = useMemo(() => {
    if (selectedAgentId === 'all') return store.orders;
    return store.orders.filter((o) => o.assignedAgentId === selectedAgentId);
  }, [store.orders, selectedAgentId]);

  const handlePhotoCapture = async (orderId, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 0.78);
      setStore((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId ? { ...o, deliveryPhoto: compressed } : o
        ),
      }));
      notify(t("تم ضغط وحفظ صورة إثبات التوصيل بنجاح"));
    } catch (err) {
      notify(err.message || t("تعذر معالجة الصورة"));
    }
  };

  const handleCompleteDelivery = (ord) => {
    const hasPhoto = Boolean(ord.deliveryPhoto);
    const cashConfirmed = Boolean(cashChecks[ord.id] || ord.cashCollected);

    if (!hasPhoto) {
      notify(t("يرجى تصوير / رفع صورة إثبات التوصيل أولاً"));
      return;
    }
    if (!cashConfirmed) {
      notify(t("يرجى تأكيد أخذ المال من العميل أولاً"));
      return;
    }

    setStore((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === ord.id
          ? {
              ...o,
              cashCollected: true,
              deliveryNote: notesDraft[ord.id] || o.deliveryNote || '',
              deliveredAt: new Date().toISOString(),
              status: 'تم التسليم',
            }
          : o
      ),
    }));

    notify(t("تم تأكيد التوصيل وتحصيل {0} للطلب #{1}", formatEGP(ord.total), ord.orderNumber));
    // مزامنة الحالة لمرآة التقارير (صفحة تتبع العميل) إن كانت جلسة الإدارة متاحة على هذا الجهاز
    const agentTok = readAdminSession()?.access_token;
    if (agentTok) {
      fetch(`${API_BASE}/api/order-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentTok}` },
        body: JSON.stringify({ orderNumber: ord.orderNumber, status: 'تم التسليم' }),
      }).catch(() => {});
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#0066FF]/25 pb-5">
        <div>
          <span className="text-xs font-extrabold text-[#0066FF]">{t("بوابة مندوب التوصيل")}</span>
          <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-3xl font-black">{t("واجهة عامل التوصيل")}</h1>
          <p className={`mt-1 text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("تصوير عند التوصيل + تأكيد أخذ المال وتحديث حالة الطلب مباشرة.")}</p>
        </div>

      </div>

      {visibleOrders.length === 0 ? (
        <div className={`rounded-3xl border border-dashed border-[#0066FF]/35 p-12 text-center text-xs text-[#A0AEC0] ${isLight ? 'bg-white' : 'bg-[#0A192F]/35'}`}>{t("لا توجد شحنات أو طلبات مسجلة للتوصيل حالياً.")}</div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {visibleOrders.map((ord) => {
            const isCashChecked = Boolean(cashChecks[ord.id] || ord.cashCollected);
            return (
              <div
                key={ord.id}
                className={`space-y-4 rounded-3xl border border-[#0066FF]/35 p-6 ${
                  isLight ? 'bg-white' : 'bg-gradient-to-br from-[#0A192F]/85 to-[#0A192F]'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[#0066FF]/20 pb-3">
                  <div>
                    <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-base font-black text-[#0066FF]">
                      #{ord.orderNumber}
                    </div>
                    <div className="text-xs font-bold">
                      {ord.customerName} — {ord.customerPhone}
                    </div>
                    <div className="text-[11px] text-[#A0AEC0]">
                      {placeLabel(ord.governorate, ord.city)} — {ord.address}
                    </div>
                  </div>

                  <span className="rounded-xl border border-[#0066FF]/40 bg-[#0A192F] px-3 py-1 text-xs font-extrabold text-[#0066FF]">
                    {t(ord.status)}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[#0066FF]/30 bg-[#0A192F]/75 px-4 py-3 text-white">
                  <span className="text-xs font-bold">{t("المبلغ المطلوب تحصيله (شامل الشحن):")}</span>
                  <span style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-lg font-black text-[#0066FF]">
                    {formatEGP(ord.total)}
                  </span>
                </div>

                {/* تصوير عند التوصيل */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#0066FF]">{t("1. تصوير إثبات التوصيل")}</span>
                    <input
                      ref={(el) => {
                        cameraInputRef.current[ord.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(ord.id, e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current[ord.id]?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066FF] px-3.5 py-2 text-xs font-black text-[#0A192F]"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>{t("تصوير / اختيار صورة")}</span>
                    </button>
                  </div>

                  {ord.deliveryPhoto && (
                    <div className="h-40 w-full overflow-hidden rounded-2xl border border-[#0066FF]/50 bg-[#0A192F]">
                      <img src={ord.deliveryPhoto} alt={t("إثبات التوصيل")} className="h-full w-full object-cover" />
                    </div>
                  )}
                </div>

                {/* تأكيد أخذ المال */}
                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[#0066FF]/35 bg-[#0A192F]/75 p-3.5 text-xs font-black text-white">
                  <span className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-[#0066FF]" />
                    <span>{t("2. تأكيد أخذ المال (")}{formatEGP(ord.total)})</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={isCashChecked}
                    onChange={(e) =>
                      setCashChecks((prev) => ({ ...prev, [ord.id]: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#0066FF]"
                  />
                </label>

                <input
                  type="text"
                  placeholder={t("ملاحظات عامل التوصيل (اختياري)...")}
                  value={notesDraft[ord.id] ?? ord.deliveryNote ?? ''}
                  onChange={(e) =>
                    setNotesDraft((prev) => ({ ...prev, [ord.id]: e.target.value }))
                  }
                  className={`w-full rounded-xl border border-[#0066FF]/30 px-3.5 py-2 text-xs outline-none ${
                    isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => handleCompleteDelivery(ord)}
                  className="w-full rounded-xl bg-[#0066FF] py-3 text-xs font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
                >{t("تأكيد التسليم وتحصيل المبلغ")}</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 14. بوابة كلمة مرور الإدارة + لوحة التحكم الكاملة
// ============================================================================

// رابط واتساب للتواصل مع العميل بخصوص طلبه (تطبيع الرقم المصري إلى الصيغة الدولية)
function customerWhatsAppLink(ord) {
  let d = String(ord.customerPhone || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = '2' + d;
  if (!d.startsWith('20') && d.length === 10) d = '20' + d;
  const msg = t("أهلاً {0}، معاك متجر ريمونتادا بخصوص طلبك {1} — الحالة الحالية: {2}.", ord.customerName || '', ord.orderNumber, t(ord.status));
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
}

// لوحة التحليلات: مبيعات آخر 14 يوم + الأكثر مبيعاً — كلها من الطلبات الحقيقية فقط
function AdminAnalyticsView({ store, isLight }) {
  const activeOrders = (store.orders || []).filter((o) => o.status !== 'ملغي');

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ key: d.toDateString(), label: d.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric' }), total: 0, count: 0 });
  }
  for (const o of activeOrders) {
    if (!o.createdAt) continue;
    const slot = days.find((d) => d.key === new Date(o.createdAt).toDateString());
    if (slot) {
      slot.total += Number(o.total || 0);
      slot.count += 1;
    }
  }
  const maxDay = Math.max(1, ...days.map((d) => d.total));

  const sellerMap = new Map();
  for (const o of activeOrders) {
    for (const it of o.items || []) {
      const title = it.productTitle || '';
      if (!title) continue;
      const cur = sellerMap.get(title) || { qty: 0, revenue: 0 };
      cur.qty += Number(it.qty || 0);
      cur.revenue += Number(it.lineTotal || 0);
      sellerMap.set(title, cur);
    }
  }
  const bestSellers = [...sellerMap.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
  const maxQty = Math.max(1, ...bestSellers.map(([, v]) => v.qty));

  return (
    <div className="space-y-6">
      <div className={`rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="mb-1 flex items-center gap-2 text-base font-black text-[#0066FF]">
          <BarChart2 className="h-5 w-5" />
           {t("مبيعات آخر 14 يوم (بدون الطلبات الملغاة)")} </h3>
        <p className="mb-5 text-[11px] text-[#A0AEC0]">{t("الأرقام من الطلبات الحقيقية المسجلة في المتجر فقط.")}</p>
        {activeOrders.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#0066FF]/35 p-8 text-center text-xs text-[#A0AEC0]">{t("لا توجد مبيعات بعد — الرسم هيظهر هنا مع أول طلب حقيقي.")}</p>
        ) : (
          <div className="flex items-end gap-1.5 overflow-x-auto pb-1" dir="ltr">
            {days.map((d) => (
              <div key={d.key} className="flex min-w-[44px] flex-1 flex-col items-center gap-1.5">
                <div className="text-[10px] font-black text-[#0066FF]" dir={dirAttr()}>{d.total > 0 ? formatEGP(d.total) : ''}</div>
                <div
                  title={t("{0}: {1} ({2} طلب)", d.label, formatEGP(d.total), d.count)}
                  className={`w-full rounded-t-lg transition-all ${d.total > 0 ? 'bg-gradient-to-t from-[#0066FF]/60 to-[#0066FF]' : isLight ? 'bg-slate-200' : 'bg-[#0066FF]/10'}`}
                  style={{ height: `${Math.max(6, Math.round((d.total / maxDay) * 140))}px` }}
                />
                <div className={`text-center text-[9px] font-bold leading-4 ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`} dir={dirAttr()}>{d.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={`rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="mb-1 flex items-center gap-2 text-base font-black text-[#0066FF]">
          <Zap className="h-5 w-5" />
           {t("الأكثر مبيعاً (من الطلبات الحقيقية)")} </h3>
        <p className="mb-5 text-[11px] text-[#A0AEC0]">{t("عدد القطع المباعة وإجمالي الإيراد لكل منتج، بدون الطلبات الملغاة.")}</p>
        {bestSellers.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#0066FF]/35 p-8 text-center text-xs text-[#A0AEC0]">{t("القائمة فارغة لحد ما تتسجل أول مبيعات حقيقية.")}</p>
        ) : (
          <div className="space-y-2.5">
            {bestSellers.map(([title, v], idx) => (
              <div key={title} className="flex items-center gap-3">
                <span className="w-6 shrink-0 text-center text-xs font-black text-[#0066FF]">{idx + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-extrabold">{title}</span>
                    <span className="shrink-0 font-black text-[#0066FF]">{v.qty}  {t("قطعة —")} {formatEGP(v.revenue)}</span>
                  </div>
                  <div className={`mt-1 h-2 overflow-hidden rounded-full ${isLight ? 'bg-slate-200' : 'bg-[#0066FF]/10'}`}>
                    <div className="h-full rounded-full bg-gradient-to-l from-[#0066FF]/60 to-[#0066FF]" style={{ width: `${Math.round((v.qty / maxQty) * 100)}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AdminGateAndDashboard({
  store,
  setStore,
  isLight,
  adminUnlocked,
  setAdminUnlocked,
  onAdminLogin,
  onAdminLogout,
  onChangeAdminPassword,
  adminTab,
  setAdminTab,
  staleOrders = [],
  onViewReceipt,
  notify,
}) {
  const [emailInput, setEmailInput] = useState('');
  const [passInput, setPassInput] = useState('');

  if (!adminUnlocked) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20">
        <div
          className={`w-full rounded-3xl border border-[#0066FF]/45 p-8 text-center shadow-[0_0_40px_rgba(0,212,255,0.25)] ${
            isLight ? 'bg-white' : 'bg-gradient-to-b from-[#0A192F] to-[#0A192F]'
          }`}
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0066FF] text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.6)]">
            <Lock className="h-7 w-7" />
          </div>
          <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-2xl font-black">{t("دخول لوحة الإدارة")}</h1>
          <p className={`mt-2 text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("سجّل الدخول بالبريد الإلكتروني وكلمة مرور حساب الإدارة.")}</p>

          <form noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (!emailInput.trim() || !passInput) { notify(t("اكتب بريد الإدارة وكلمة المرور")); return; }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) { notify(t("اكتب بريد إلكتروني صحيح للإدارة")); return; }
              try {
                await onAdminLogin(emailInput.trim(), passInput);
                setPassInput('');
                setEmailInput('');
                notify(t("تم تسجيل الدخول وفتح لوحة تحكم REMONTADA SPORTSWEAR"));
              } catch (error) {
                notify(error?.message || t("تعذر تسجيل الدخول"));
              }
            }}
            className="mt-6 space-y-3"
          >
            <input
              type="email"
              required
              autoComplete="username"
              placeholder={t("البريد الإلكتروني للإدارة...")}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className={`mb-3 w-full rounded-xl border border-[#0066FF]/40 px-4 py-3 text-center text-sm outline-none focus:border-[#0066FF] ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            />
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder={t("كلمة مرور حساب الإدارة...")}
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              className={`w-full rounded-xl border border-[#0066FF]/40 px-4 py-3 text-center text-sm outline-none focus:border-[#0066FF] ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0066FF] py-3 text-xs font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
            >{t("دخول لوحة التحكم")}</button>
          </form>
        </div>
      </div>
    );
  }

  const totalSales = store.orders
    .filter((o) => o.status !== 'ملغي')
    .reduce((s, o) => s + Number(o.total || 0), 0);
  const todayKey = new Date().toDateString();
  const todayOrders = store.orders.filter((o) => o.status !== 'ملغي' && o.createdAt && new Date(o.createdAt).toDateString() === todayKey);
  const todaySales = todayOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const pendingOrders = store.orders.filter((o) => o.status !== 'ملغي' && o.status !== 'تم التسليم').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#0066FF]/25 pb-5">
        <div>
          <span className="text-xs font-bold text-[#0066FF]">{t("لوحة إدارة ريمونتادا")}</span>
          <h1 style={{ fontFamily: "'Chakra Petch', 'Cairo', sans-serif" }} className="text-2xl font-black sm:text-3xl">{t("لوحة تحكم المتجر")}</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'products', label: t("المنتجات والمخزون"), icon: Package },
            { id: 'stock', label: t("تعديل الكميات"), icon: Package },
            { id: 'categories', label: t("الأقسام"), icon: SlidersHorizontal },
            { id: 'banners', label: t("بانرات الصفحة الرئيسية"), icon: ImageIcon },
            { id: 'wardrobe', label: t("شماعة القطع المميزة"), icon: SlidersHorizontal },
            { id: 'promotions', label: t("العروض الخاصة"), icon: Percent },
            { id: 'orders', label: t("الطلبات وإثبات التوصيل"), icon: BarChart3 },
            { id: 'analytics', label: t("التحليلات"), icon: BarChart2 },
            { id: 'shipping', label: t("الشحن والهوية والنسخ"), icon: Settings },
            { id: 'security', label: t("كلمة المرور"), icon: KeyRound },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setAdminTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-black transition ${
                  adminTab === tab.id
                    ? 'bg-[#0066FF] text-[#0A192F] shadow-[0_0_20px_rgba(0,212,255,0.5)]'
                    : isLight
                    ? 'border border-[#0066FF]/35 bg-white text-[#0A192F]'
                    : 'border border-[#0066FF]/30 bg-[#0A192F]/60 text-white hover:border-[#0066FF]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <button
            onClick={() => { onAdminLogout(); }}
            className="rounded-xl border border-[#0066FF]/40 px-3.5 py-2.5 text-xs font-bold text-[#A0AEC0] hover:text-white"
          >{t("قفل")}</button>
        </div>
      </div>

      {/* طلبات متأخرة: عدّى عليها يومين أو أكثر وماتسلمتش */}
      {staleOrders.length > 0 && (
        <div className="mb-8 rounded-2xl border border-amber-400/60 bg-[#0A192F]/80 p-4 text-white">
          <div className="flex items-center gap-2 text-xs font-black text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            <span>{t("طلبات متأخرة (")}{staleOrders.length}{t(") - عدّى عليها يومين أو أكثر ولم تُسلَّم:")}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {staleOrders.map((o) => (
              <span key={o.id} className="rounded-lg border border-amber-400/45 bg-[#0A192F] px-3 py-1 text-[11px] font-bold text-amber-200">
                {o.orderNumber} — {o.customerName} ({o.status})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* إحصائيات حقيقية */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("إجمالي المبيعات الحقيقية")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {formatEGP(totalSales)}
          </div>
        </div>
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("مبيعات النهاردة (")}{todayOrders.length}  {t("طلب)")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {formatEGP(todaySales)}
          </div>
        </div>
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("طلبات لسه ماتسلمتش")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {pendingOrders}
          </div>
        </div>
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("المنتجات المضافة")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {store.products.length}
          </div>
        </div>
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("العروض الخاصة")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {store.promotions.length}
          </div>
        </div>
        <div className={`rounded-2xl border border-[#0066FF]/30 p-4 ${isLight ? 'bg-white' : 'bg-[#0A192F]/60'}`}>
          <div className={`text-xs ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("التقييمات الحقيقية")}</div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="mt-1 text-xl font-black text-[#0066FF]">
            {store.reviews.length}
          </div>
        </div>
      </div>

      {adminTab === 'products' && (
        <AdminProductsWithFileUpload store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'stock' && (
        <AdminStockManager store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'categories' && (
        <AdminCategoriesManager store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'promotions' && (
        <AdminPromotionsEngine store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'orders' && (
        <AdminOrdersList store={store} setStore={setStore} isLight={isLight} onViewReceipt={onViewReceipt} notify={notify} />
      )}
      {adminTab === 'analytics' && (
        <AdminAnalyticsView store={store} isLight={isLight} />
      )}

      {adminTab === 'banners' && (
        <AdminBannersManager store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'wardrobe' && (
        <AdminWardrobeManager store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'shipping' && (
        <AdminShippingAndBrand store={store} setStore={setStore} isLight={isLight} notify={notify} />
      )}

      {adminTab === 'security' && (
        <AdminPasswordChanger isLight={isLight} notify={notify} onChangePassword={onChangeAdminPassword} />
      )}
    </div>
  );
}

// ============================================================================
// 14-ب. شماعة القطع المميزة: اختيار القطع وترتيبها من لوحة الإدارة
// ============================================================================
function AdminWardrobeManager({ store, setStore, isLight, notify }) {
  const products = (store.products || []).filter((p) => p.isActive !== false);
  const savedIds = Array.isArray(store.settings?.wardrobeIds) ? store.settings.wardrobeIds.map(String) : [];
  const [query, setQuery] = useState('');
  const card = `rounded-2xl border p-4 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0A192F]/60'}`;
  const input = `w-full rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`;
  const muted = `text-[11px] font-bold ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`;
  const findProduct = (id) => products.find((p) => String(p.id) === String(id)) || (store.products || []).find((p) => String(p.id) === String(id));
  const setIds = (ids) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, wardrobeIds: ids } }));
  const setTitle = (value) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, sectionTitles: { ...(prev.settings.sectionTitles || {}), wardrobe: value } } }));
  const toggle = (id) => {
    const s = String(id);
    setIds(savedIds.includes(s) ? savedIds.filter((x) => x !== s) : [...savedIds, s]);
  };
  const move = (index, dir) => {
    const next = [...savedIds];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setIds(next);
  };
  const remove = (id) => setIds(savedIds.filter((x) => x !== String(id)));
  const search = query.trim().toLowerCase();
  const matches = products.filter((p) => !search || String(p.title || '').toLowerCase().includes(search)).slice(0, 60);
  const thumb = (p) => ((p && p.images) || [])[0] || '';
  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="text-sm font-black text-[#0066FF]">{t("شماعة القطع المميزة")}</h3>
        <p className={`mt-1 ${muted}`}>{t("اختار القطع اللي تظهر على الشماعة في الصفحة الرئيسية ورتّبها. أول قطعة في القائمة هي اللي بتظهر في النص أول ما الصفحة تفتح. لو مفيش اختيار محفوظ، القسم بيرجع للأكثر مبيعًا تلقائيًا.")}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className={`mb-1 block ${muted}`}>{t("عنوان القسم")}</span>
            <input className={input} placeholder={t("القطع المميزة")} value={store.settings?.sectionTitles?.wardrobe || ''} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="flex items-end">
            <button type="button" onClick={() => { setIds([]); notify(t("رجّعنا الشماعة للأكثر مبيعًا")); }} className={`h-9 rounded-xl border px-3 text-[11px] font-black ${isLight ? 'border-slate-300 bg-white text-[#0A192F]' : 'border-white/20 bg-white/5 text-white'}`}>{t("رجّع الافتراضي (الأكثر مبيعًا)")}</button>
          </div>
        </div>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-[#0066FF]">{t("القطع المختارة")} ({savedIds.length})</h3>
          <span className={muted}>{t("الحفظ بيحصل تلقائي")}</span>
        </div>
        {savedIds.length === 0 ? (
          <p className={`mt-2 rounded-xl border border-dashed px-3 py-4 text-center text-[11px] font-bold ${isLight ? 'border-slate-300 text-slate-500' : 'border-white/20 text-[#A0AEC0]'}`}>{t("مفيش اختيار محفوظ — القسم حاليًا بيظهر الأكثر مبيعًا تلقائيًا.")}</p>
        ) : (
          <ol className="mt-2 space-y-2">
            {savedIds.map((id, index) => {
              const p = findProduct(id);
              return (
                <li key={`${id}-${index}`} className={`flex items-center gap-2 rounded-xl border px-2 py-2 ${isLight ? 'border-slate-200 bg-[#F3F8FF]' : 'border-white/10 bg-[#0A192F]/50'}`}>
                  <span className={`w-6 text-center text-[11px] font-black ${index === 0 ? 'text-[#0066FF]' : ''}`}>{index + 1}</span>
                  {thumb(p) ? <img src={thumb(p)} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-slate-200" />}
                  <span className="min-w-0 flex-1 truncate text-[11px] font-bold">{p ? p.title : t("منتج مش موجود في المتجر")}</span>
                  {index === 0 && <span className="rounded-full bg-[#0066FF]/15 px-2 py-0.5 text-[10px] font-black text-[#0066FF]">{t("في النص")}</span>}
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className={`h-7 w-7 rounded-lg border text-xs font-black disabled:opacity-30 ${isLight ? 'border-slate-300 bg-white' : 'border-white/20 bg-white/5'}`}>↑</button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === savedIds.length - 1} className={`h-7 w-7 rounded-lg border text-xs font-black disabled:opacity-30 ${isLight ? 'border-slate-300 bg-white' : 'border-white/20 bg-white/5'}`}>↓</button>
                  <button type="button" onClick={() => remove(id)} className="h-7 w-7 rounded-lg border border-rose-300 text-xs font-black text-rose-500">✕</button>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className={card}>
        <h3 className="text-sm font-black text-[#0066FF]">{t("أضف قطع من منتجات المتجر")}</h3>
        <input className={`${input} mt-2`} placeholder={t("ابحث باسم المنتج...")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {matches.map((p) => {
            const on = savedIds.includes(String(p.id));
            return (
              <button key={p.id} type="button" onClick={() => toggle(p.id)} className={`overflow-hidden rounded-xl border text-right transition ${on ? 'border-[#0066FF] ring-2 ring-[#0066FF]/40' : isLight ? 'border-slate-200' : 'border-white/10'}`}>
                {thumb(p) ? <img src={thumb(p)} alt="" className="h-24 w-full object-cover" /> : <div className="h-24 w-full bg-slate-200" />}
                <span className="block px-2 py-1.5">
                  <span className="block truncate text-[11px] font-bold">{p.title}</span>
                  <span className={`mt-0.5 block text-[10px] font-black ${on ? 'text-[#0066FF]' : isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{on ? t("على الشماعة") : t("أضف")}</span>
                </span>
              </button>
            );
          })}
          {matches.length === 0 && <p className={`col-span-full ${muted}`}>{t("مفيش منتجات مطابقة للبحث.")}</p>}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 15. إدارة مناديب التوصيل (إضافة وحذف مناديب لتخصيص الطلبات لهم)
// ============================================================================

function AdminCategoriesManager({ store, setStore, isLight, notify }) {
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [description, setDescription] = useState('');
  const categories = store.categories || DEFAULT_CATEGORIES;
  const countFor = (id) => store.products.filter((p) => p.categoryId === id).length;
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editIcon, setEditIcon] = useState('');
  const [editImage, setEditImage] = useState('');
  const startEdit = (cat) => { setEditId(cat.id); setEditName(cat.name); setEditNameEn(cat.nameEn || ''); setEditDesc(cat.description || ''); setEditIcon(cat.icon || ''); setEditImage(cat.image || DEFAULT_CATEGORY_IMAGES[cat.id] || ''); };
  const pickImage = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setEditImage(await compressAndUploadImage(f, 700, 0.72, 'categories')); } catch (err) { notify(err?.message || t("تعذر قراءة الصورة")); } };
  const [addImage, setAddImage] = useState('');
  const pickAddImage = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setAddImage(await compressAndUploadImage(f, 700, 0.72, 'categories')); } catch (err) { notify(err?.message || t("تعذر قراءة الصورة")); } };
  const saveEdit = () => {
    const clean = editName.trim();
    if (!clean) { notify(t("اسم القسم مطلوب")); return; }
    if (categories.some((c) => c.id !== editId && c.name.trim() === clean)) { notify(t("القسم موجود بالفعل")); return; }
    setStore((prev) => ({ ...prev, categories: (prev.categories || DEFAULT_CATEGORIES).map((c) => c.id === editId ? { ...c, name: clean, nameEn: editNameEn.trim(), description: editDesc.trim(), icon: editIcon.trim() || c.icon || '', image: editImage } : c) }));
    setEditId('');
    notify(t("تم تعديل القسم"));
  };
  const moveProduct = (productId, categoryId) => {
    setStore((prev) => ({ ...prev, products: prev.products.map((p) => p.id === productId ? { ...p, categoryId } : p) }));
    notify(t("تم نقل المنتج للقسم الجديد"));
  };
  const inputCls = `rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`;

  const addCategory = (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { notify(t("اكتب اسم القسم الأول")); return; }
    if (categories.some((c) => c.name.trim() === clean)) { notify(t("القسم موجود بالفعل")); return; }
    const created = { id: `cat-${Date.now()}`, name: clean, nameEn: nameEn.trim(), description: description.trim(), image: addImage };
    setStore((prev) => ({ ...prev, categories: [...(prev.categories || DEFAULT_CATEGORIES), created] }));
    setName('');
    setNameEn('');
    setDescription('');
    setAddImage('');
    notify(t('تمت إضافة القسم "{0}"', clean));
  };

  const deleteCategory = (cat) => {
    const used = countFor(cat.id);
    if (used > 0) { notify(t('لا يمكن حذف "{0}" لأن فيه {1} منتج. انقل المنتجات لقسم آخر أولاً.', cat.name, used)); return; }
    if (categories.length <= 1) { notify(t("لازم يفضل قسم واحد على الأقل")); return; }
    if (!window.confirm(t('حذف القسم "{0}"؟', cat.name))) return;
    setStore((prev) => ({ ...prev, categories: (prev.categories || DEFAULT_CATEGORIES).filter((c) => c.id !== cat.id) }));
    notify(t('تم حذف القسم "{0}"', cat.name));
  };

  return (
    <div className="space-y-6">
      <form noValidate onSubmit={addCategory} className={`space-y-4 rounded-3xl border border-[#0066FF]/35 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/70'}`}>
        <h3 className="text-base font-black text-[#0066FF]">{t("إضافة قسم جديد")}</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input type="text" required placeholder={t("اسم القسم *")} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          <input type="text" dir="ltr" placeholder={t("اسم القسم بالإنجليزي (اختياري)")} value={nameEn} onChange={(e) => setNameEn(e.target.value)} className={inputCls} />
          <input type="text" placeholder={t("وصف مختصر (اختياري)")} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
          <button type="submit" className="rounded-xl bg-[#0066FF] px-5 py-2.5 text-xs font-black text-[#0A192F]">{t("+ إضافة القسم")}</button>
        </div>
        <div className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3 ${isLight ? 'border-slate-200 bg-[#F3F8FF]' : 'border-white/10 bg-[#0A192F]/60'}`}>
          <div className="flex flex-col items-center gap-1">
            {addImage
              ? <img src={addImage} alt="" className="h-14 w-24 rounded-lg border border-[#0066FF]/30 object-cover" />
              : <span className={`flex h-14 w-24 items-center justify-center rounded-lg border border-dashed border-[#0066FF]/40 text-[10px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{t("مفيش صورة")}</span>}
            <span className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-[#A0AEC0]'}`}>{t("الصورة الحالية")}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-black text-[#0066FF]">{t("صورة القسم — بتظهر في قسم الأقسام في الصفحة الرئيسية")}</span>
            <label className="cursor-pointer rounded-lg border border-[#0066FF]/40 px-3 py-2 text-[11px] font-black text-[#0066FF]">{t("تغيير صورة القسم")}<input type="file" accept="image/*" onChange={pickAddImage} className="hidden" /></label>
          </div>
        </div>
      </form>
      <div className={`space-y-3 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-sm font-black">{t("أقسام المتجر (")}{categories.length})</h3>
        {categories.map((cat) => (
          <div key={cat.id} className={`flex items-center justify-between rounded-2xl border border-[#0066FF]/25 p-4 text-xs ${isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'}`}>
            {editId === cat.id ? (
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className={`${inputCls} min-w-0 flex-1`} />
                <input type="text" dir="ltr" placeholder={t("بالإنجليزي")} value={editNameEn} onChange={(e) => setEditNameEn(e.target.value)} className={`${inputCls} w-32`} />
                <input type="text" value={editIcon} onChange={(e) => setEditIcon(e.target.value)} placeholder={t("أيقونة")} maxLength={4} className={`${inputCls} w-16`} />
                <div className="flex items-center gap-2">
                  <div className="flex flex-col items-center gap-0.5">
                    {editImage ? <img src={editImage} alt="" className="h-10 w-14 rounded-lg object-cover" /> : <span className="flex h-10 w-14 items-center justify-center rounded-lg bg-gradient-to-br from-[#0A2A5E] to-[#061026] text-[10px] text-white/70">{t("مفيش صورة")}</span>}
                    <span className="text-[9px] text-[#A0AEC0]">{t("الصورة الحالية")}</span>
                  </div>
                  <label className="cursor-pointer rounded-lg border border-[#0066FF]/40 px-3 py-2 text-[11px] font-black text-[#0066FF]">{t("تغيير صورة القسم")}<input type="file" accept="image/*" onChange={pickImage} className="hidden" /></label>
                  {editImage && <button type="button" onClick={() => setEditImage('')} className="rounded-lg border border-[#0066FF]/40 px-2 py-2 text-[11px] font-black text-[#A0AEC0]">{t("حذف الصورة")}</button>}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={saveEdit} className="rounded-lg bg-[#0066FF] px-3 py-2 text-xs font-black text-white">{t("حفظ")}</button>
                  <button type="button" onClick={() => setEditId('')} className="rounded-lg border border-[#0066FF]/40 px-3 py-2 text-xs font-black text-[#A0AEC0]">{t("إلغاء")}</button>
                </div>
              </div>
            ) : (
            <>
            <div>
              <div className="font-black text-[#0066FF]">{pick(t(cat.name), cat.nameEn)}</div>
              <div className="text-[#A0AEC0]">{countFor(cat.id)}  {t("منتج")}{cat.description ? ` — ${cat.description}` : ''}</div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => startEdit(cat)} className="rounded-lg border border-[#0066FF]/40 px-3 py-2 text-[11px] font-black text-[#0066FF]">{t("تعديل")}</button>
            <button type="button" aria-label={t("حذف {0}", cat.name)} onClick={() => deleteCategory(cat)} className="rounded-lg border border-[#0066FF]/40 p-2 text-[#A0AEC0] hover:text-[#0066FF]">
              <Trash2 className="h-4 w-4" />
            </button>
            </div>
            </>
            )}
          </div>
        ))}
      </div>
      <div className={`space-y-3 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-sm font-black">{t("توزيع المنتجات على الأقسام (")}{store.products.length})</h3>
        {store.products.map((p) => (
          <div key={p.id} className={`flex flex-col gap-2 rounded-2xl border border-[#0066FF]/25 p-3 text-xs sm:flex-row sm:items-center sm:justify-between ${isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'}`}>
            <span className="min-w-0 break-words font-black">{p.title}</span>
            <select value={categories.some((c) => c.id === p.categoryId) ? p.categoryId : ''} onChange={(e) => moveProduct(p.id, e.target.value)} className={`${inputCls} sm:w-56`}>
              {!categories.some((c) => c.id === p.categoryId) && <option value="">{t("بدون قسم - اختر قسماً")}</option>}
              {categories.map((c) => <option key={c.id} value={c.id}>{pick(t(c.name), c.nameEn)}</option>)}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}


// ============================================================================
// 16. تغيير كلمة مرور الإدارة من داخل لوحة التحكم
// ============================================================================

function AdminPasswordChanger({ isLight, notify, onChangePassword }) {
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPass.trim().length < 8) {
      notify(t("كلمة المرور الجديدة يجب أن تكون 8 أحرف أو أكثر"));
      return;
    }
    if (newPass !== confirmPass) {
      notify(t("تأكيد كلمة المرور غير متطابق"));
      return;
    }
    try {
      await onChangePassword(newPass.trim());
      setNewPass('');
      setConfirmPass('');
      notify(t("تم تحديث كلمة مرور حساب الإدارة بنجاح"));
    } catch (error) {
      notify(error?.message || t("تعذر تغيير كلمة المرور"));
    }
  };

  return (
    <form noValidate
      onSubmit={handleChangePassword}
      className={`max-w-lg space-y-4 rounded-3xl border border-[#0066FF]/35 p-6 ${
        isLight ? 'bg-white' : 'bg-[#0A192F]/70'
      }`}
    >
      <div className="flex items-center gap-2 text-[#0066FF]">
        <KeyRound className="h-5 w-5" />
        <h3 className="text-base font-black">{t("تغيير كلمة مرور الإدارة")}</h3>
      </div>
      <p className="text-xs text-[#A0AEC0]">
         {t("يتم تحديث كلمة المرور مباشرة في Supabase Auth، ولا تُخزّن داخل كود المتجر.")} </p>

      <input
        type="password"
        required
        placeholder={t("كلمة المرور الجديدة *")}
        value={newPass}
        onChange={(e) => setNewPass(e.target.value)}
        className={`w-full rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
          isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
        }`}
      />
      <input
        type="password"
        required
        placeholder={t("تأكيد كلمة المرور الجديدة *")}
        value={confirmPass}
        onChange={(e) => setConfirmPass(e.target.value)}
        className={`w-full rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
          isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
        }`}
      />

      <button
        type="submit"
        className="rounded-xl bg-[#0066FF] px-6 py-3 text-xs font-black text-[#0A192F] shadow-[0_0_22px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
      >
         {t("حفظ كلمة المرور الجديدة")} </button>
    </form>
  );
}

// ============================================================================
// 17. إدارة المنتجات مع ضغط الصور التلقائي + حد التنبيه للمخزون + نسخ منتج
// ============================================================================

function AdminProductsWithFileUpload({ store, setStore, isLight, notify }) {
  const fileInputRef = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('REMONTADA');
  const [sportId, setSportId] = useState(store.sports[0]?.id || '');
  const [categoryId, setCategoryId] = useState((store.categories || PRODUCT_CATEGORIES)[0]?.id || 'tracksuits');
  const [gender, setGender] = useState('unisex');
  const [basePrice, setBasePrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [description, setDescription] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [supportsNamePrinting, setSupportsNamePrinting] = useState(false);
  const [uploadedImages, setUploadedImages] = useState([]);
  const [colorImages, setColorImages] = useState({});
  const [imageUrlInput, setImageUrlInput] = useState('');
  const freshVariants = () => [
    { id: 'v1', size: 'M', colorName: t("أزرق كهربائي"), colorHex: '#0066FF', stockQty: 10 },
    { id: 'v2', size: 'L', colorName: t("أسود فضائي"), colorHex: '#0A192F', stockQty: 10 },
  ];
  const [variants, setVariants] = useState(freshVariants);

  const handleFilesSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      const uploadedList = await Promise.all(
        files.map((f) => compressAndUploadImage(f, 960, 0.78, 'products'))
      );
      setUploadedImages((prev) => [...prev, ...uploadedList]);
      notify(t("تم رفع {0} صورة بنجاح", uploadedList.length));
    } catch (err) {
      notify(err.message || t("تعذر تحميل الصور"));
    }
    e.target.value = '';
  };

  const handleAddUrlImage = () => {
    if (!imageUrlInput.trim()) return;
    setUploadedImages((prev) => [...prev, imageUrlInput.trim()]);
    setImageUrlInput('');
  };

  const handleSaveProduct = (e) => {
    e.preventDefault();
    if (!title.trim() || Number(basePrice) <= 0) {
      notify(t("يرجى كتابة اسم المنتج والسعر بالجنيه المصري"));
      return;
    }
    if (Number(oldPrice) > 0 && Number(oldPrice) <= Number(basePrice)) {
      notify(t("السعر قبل الخصم لازم يكون أكبر من سعر البيع"));
      return;
    }

    const cleanVariants = variants
      .filter((v) => v.size.trim())
      .map((v, idx) => ({
        ...v,
        id: v.id || `var-${Date.now()}-${idx}`,
        stockQty: Math.max(0, Number(v.stockQty || 0)),
      }));

    const payload = {
      title: title.trim(),
      brand: brand.trim() || 'REMONTADA',
      sportId: sportId || store.sports[0]?.id || '',
      categoryId,
      gender,
      basePrice: Number(basePrice),
      oldPrice: Number(oldPrice) > 0 ? Number(oldPrice) : 0,
      titleEn: titleEn.trim(),
      descriptionEn: descriptionEn.trim(),
      description: description.trim(),
      supportsNamePrinting,
      images: uploadedImages,
      colorImages: (() => {
        const clean = {};
        Object.entries(colorImages || {}).forEach(([name, val]) => {
          const key = String(name || '').trim();
          const i = Number(val);
          if (key && Number.isInteger(i) && i >= 0 && i < uploadedImages.length) clean[key] = i;
        });
        return clean;
      })(),
      isActive: true,
      variants: cleanVariants,
    };

    // كميات المقاسات قبل الحفظ — بنقارن بيها عشان نعرف إيه اللي اتغيّر فعلًا
    const prevQty = new Map<string, number>(
      (editingId ? ((store.products.find((p) => p.id === editingId)?.variants || []) as any[]) : [])
        .map((v: any) => [String(v.id), Number(v.stockQty || 0)] as [string, number])
    );
    let savedProduct = null;
    if (editingId) {
      const existing = store.products.find((p) => p.id === editingId) || {};
      savedProduct = { ...existing, ...payload };
      setStore((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === editingId ? savedProduct : p)),
      }));
      setEditingId(null);
      notify(t("تم تحديث المنتج وصوره بنجاح"));
    } else {
      const newProd = {
        id: `prod-${Date.now()}`,
        createdAt: new Date().toISOString(),
        ...payload,
      };
      savedProduct = newProd;
      setStore((prev) => ({ ...prev, products: [newProd, ...prev.products] }));
      notify(t('تمت إضافة "{0}" للواجهة الرئيسية والمتجر', newProd.title));
    }

    // المقاس/اللون الجديد لازم يبقى له صف في المخزون المركزي، وإلا الكاشير والواجهة يشوفوه ناقص
    const productSession = readAdminSession();
    if (savedProduct && productSession?.access_token) {
      const changedVariants = ((savedProduct as any).variants || []).filter(
        (v: any) => prevQty.has(String(v.id)) && Number(v.stockQty || 0) !== Number(prevQty.get(String(v.id)) || 0)
      );
      ensureProductInventoryRows(productSession, savedProduct)
        .then(async (created) => {
          if (created > 0) notify(t("اتعمل رصيد افتتاحي للمقاسات الجديدة في المخزون"));
          // الموقع بيقرأ الكمية من المخزون المركزي مش من بيانات المنتج،
          // فأي كمية اتعدلت في محرّر المنتج لازم تتكتب هناك بنفس مسار شاشة المخزون السريعة
          if (!changedVariants.length) return;
          const failed: string[] = [];
          let updated = 0;
          for (const variant of changedVariants) {
            try {
              await setInventoryVariantStock(
                productSession,
                savedProduct,
                variant,
                Math.max(0, Math.floor(Number(variant.stockQty || 0))),
                Math.max(0, Math.floor(Number((variant as any).lowStockThreshold ?? 3)))
              );
              updated += 1;
            } catch (error) {
              failed.push(String(variant.size || variant.colorName || variant.id));
              console.warn(t("تعذر تحديث المخزون المركزي:"), error);
            }
          }
          if (failed.length) notify(t("اتحفظ المنتج، لكن المخزون المركزي مااتحدّثش في: ") + failed.join('، '));
          else if (updated > 0) notify(t("اتحدّث المخزون المركزي للكميات المعدّلة"));
        })
        .catch((error) => console.warn(t("تعذر مزامنة المخزون بعد حفظ المنتج:"), error));
    }

    setTitle('');
    setBasePrice('');
    setOldPrice('');
    setTitleEn('');
    setDescriptionEn('');
    setDescription('');
    setSupportsNamePrinting(false);
    setUploadedImages([]);
    setColorImages({});
    setImageUrlInput('');
    setVariants(freshVariants());
  };

  const handleDuplicateProduct = (prod) => {
    const copy = {
      ...prod,
      id: `prod-${Date.now()}`,
      title: t("{0} (نسخة)", prod.title),
      variants: (prod.variants || []).map((v, i) => ({
        ...v,
        id: `var-${Date.now()}-${i}`,
      })),
      createdAt: new Date().toISOString(),
    };
    setStore((prev) => ({ ...prev, products: [copy, ...prev.products] }));
    notify(t('تم نسخ "{0}"', prod.title));
  };

  return (
    <div className="space-y-8">
      <form noValidate
        onSubmit={handleSaveProduct}
        className={`space-y-5 rounded-3xl border border-[#0066FF]/35 p-6 ${
          isLight ? 'bg-white' : 'bg-gradient-to-br from-[#0A192F]/80 to-[#0A192F]'
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-[#0066FF]">
            {editingId ? t("تعديل المنتج") : t("إضافة منتج جديد (مع ضغط الصور التلقائي)")}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setBasePrice('');
                setOldPrice('');
                setTitleEn('');
                setDescriptionEn('');
                setDescription('');
                setSupportsNamePrinting(false);
                setUploadedImages([]);
                setColorImages({});
                setImageUrlInput('');
                setVariants(freshVariants());
              }}
              className="text-xs text-[#A0AEC0] underline"
            >
               {t("إلغاء التعديل")} </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <input
            type="text"
            required
            placeholder={t("اسم المنتج *")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none focus:border-[#0066FF] ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <input
            type="text"
            placeholder={t("الماركة (REMONTADA)")}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            {(store.categories || PRODUCT_CATEGORIES).map((category) => (
              <option key={category.id} value={category.id}>{pick(t(category.name), category.nameEn)}</option>
            ))}
          </select>
          <select
            value={sportId}
            onChange={(e) => setSportId(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            {store.sports.map((s) => (
              <option key={s.id} value={s.id}>{t(s.name)}</option>
            ))}
          </select>
          <label className="block text-[11px] font-bold text-[#0066FF]">{t("سعر بيع القطعة الواحدة (ج.م)")}</label>
          <input
            type="text" inputMode="decimal" data-num="num"
            required
            min={1}
            placeholder={t("مثال: 850 جنيه")}
            value={basePrice}
            onChange={(e) => setBasePrice(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none focus:border-[#0066FF] ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <label className="block text-[11px] font-bold text-[#0066FF]">{t("السعر قبل الخصم (اختياري)")}</label>
          <input
            type="text" inputMode="decimal" data-num="num"
            placeholder={t("مثال: 1500")}
            value={oldPrice}
            onChange={(e) => setOldPrice(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none focus:border-[#0066FF] ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <p className="md:col-span-2 text-[11px] font-bold text-[#A0AEC0]">{t("لو كتبت سعر قبل الخصم أكبر من سعر البيع، هيظهر مشطوب جنب السعر الجديد في صفحة المنتج (زي: 1500 مشطوب و 1000 السعر الحالي).")}</p>
        </div>

        <div
          className={`space-y-3 rounded-2xl border border-[#0066FF]/35 p-4 ${
            isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/75'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-black text-[#0066FF]">{t("صور المنتج — دي اللي بتظهر في كارت المنتج وصفحة المنتج (الأولى هي الصورة الرئيسية، وتُضغط تلقائياً)")}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-[#0A192F] shadow-[0_0_16px_rgba(0,212,255,0.45)] hover:bg-[#0066FF]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t("اختر صور من الجهاز")}</span>
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              placeholder={t("أو الصق رابط صورة مباشر (https://...)")}
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
              className={`flex-1 rounded-xl border border-[#0066FF]/30 px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F]/50 text-white'
              }`}
            />
            <button
              type="button"
              onClick={handleAddUrlImage}
              className="rounded-xl border border-[#0066FF]/40 px-4 py-2 text-xs font-bold text-[#0066FF] hover:bg-[#0066FF]/15"
            >
               {t("إضافة الرابط")} </button>
          </div>

          {uploadedImages.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-2">
              {uploadedImages.map((img, idx) => (
                <div
                  key={idx}
                  className="relative h-20 w-20 overflow-hidden rounded-xl border border-[#0066FF]/50 bg-white"
                >
                  <img src={img} alt="" className="h-full w-full object-contain" />
                  {idx === 0 && (
                    <span className="absolute bottom-0 inset-x-0 bg-[#0066FF] text-center text-[9px] font-black text-white">{t("رئيسية")}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setUploadedImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1 left-1 rounded-md bg-[#0A192F]/85 px-1.5 py-0.5 text-[10px] font-black text-[#0066FF]"
                  >
                    ×
                  </button>
                  <div className="absolute top-1 right-1 flex flex-col gap-0.5">
                    <button
                      type="button"
                      aria-label={t("حرّك الصورة للأمام")}
                      onClick={() => setUploadedImages((prev) => {
                        if (idx === 0) return prev;
                        const next = [...prev];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        return next;
                      })}
                      className="rounded bg-[#0A192F]/85 px-1 text-[9px] font-black text-[#0066FF]"
                    >◀</button>
                    <button
                      type="button"
                      aria-label={t("حرّك الصورة للخلف")}
                      onClick={() => setUploadedImages((prev) => {
                        if (idx === prev.length - 1) return prev;
                        const next = [...prev];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        return next;
                      })}
                      className="rounded bg-[#0A192F]/85 px-1 text-[9px] font-black text-[#0066FF]"
                    >▶</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {(() => {
          const formColors = [];
          (variants || []).forEach((v) => {
            const name = String(v.colorName || '').trim();
            if (name && !formColors.some((c) => c.name === name)) formColors.push({ name, hex: v.colorHex || '#0066FF' });
          });
          if (formColors.length === 0 || uploadedImages.length === 0) return null;
          return (
            <div
              className={`space-y-3 rounded-2xl border border-[#0066FF]/35 p-4 ${
                isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/75'
              }`}
            >
              <div className="space-y-1">
                <span className="block text-xs font-black text-[#0066FF]">{t("صورة اللون — اختار لكل لون الصورة اللي تظهر لما العميل يختار اللون ده")}</span>
                <p className="text-[11px] font-bold text-[#A0AEC0]">{t("لو سبت اللون من غير اختيار، هياخد الصورة اللي بترتيبه في صور المنتج زي الأول.")}</p>
              </div>
              <div className="space-y-2">
                {formColors.map((c) => {
                  const chosenRaw = colorImages[c.name];
                  const chosen = Number(chosenRaw);
                  const hasChosen = chosenRaw !== undefined && chosenRaw !== null && chosenRaw !== '' && Number.isInteger(chosen) && chosen >= 0 && chosen < uploadedImages.length;
                  return (
                    <div
                      key={c.name}
                      className={`flex flex-wrap items-center gap-3 rounded-xl border border-[#0066FF]/20 p-2 ${
                        isLight ? 'bg-white' : 'bg-[#0A192F]/50'
                      }`}
                    >
                      <div className="flex min-w-[110px] items-center gap-2">
                        <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ background: c.hex }} />
                        <span className={`text-xs font-black ${isLight ? 'text-[#0A192F]' : 'text-white'}`}>{c.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {uploadedImages.map((img, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setColorImages((prev) => ({ ...prev, [c.name]: i }))}
                            title={t("صورة {0}", i + 1)}
                            className={`h-12 w-12 overflow-hidden rounded-lg border-2 transition ${
                              hasChosen && chosen === i
                                ? 'border-[#0066FF] ring-2 ring-[#0066FF]/40'
                                : 'border-slate-300/60 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img src={img} alt="" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-[#A0AEC0]">
                          {hasChosen ? t("الصورة المختارة: {0}", chosen + 1) : t("بالترتيب (تلقائي)")}
                        </span>
                        {hasChosen && (
                          <button
                            type="button"
                            onClick={() => setColorImages((prev) => {
                              const next = { ...prev };
                              delete next[c.name];
                              return next;
                            })}
                            className="rounded-lg border border-[#0066FF]/40 px-2 py-1 text-[10px] font-bold text-[#0066FF] hover:bg-[#0066FF]/15"
                          >
                            {t("إلغاء الربط")}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        <label className={`flex items-center gap-2 rounded-xl border border-[#0066FF]/30 p-3 text-xs font-bold ${isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/60'}`}>
          <input type="checkbox" checked={supportsNamePrinting} onChange={(e) => setSupportsNamePrinting(e.target.checked)} className="accent-[#0066FF]" />
          <span>{t("السماح بطباعة اسم على هذا المنتج (مثل تيشيرتات الكورة)")}</span>
        </label>
        <textarea
          rows={2}
          placeholder={t("وصف المنتج (اختياري)...")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={`w-full rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
            isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
          }`}
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <input
            type="text"
            placeholder={t("اسم المنتج بالإنجليزي (اختياري)")}
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            dir="ltr"
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none focus:border-[#0066FF] ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <input
            type="text"
            placeholder={t("وصف المنتج بالإنجليزي (اختياري)")}
            value={descriptionEn}
            onChange={(e) => setDescriptionEn(e.target.value)}
            dir="ltr"
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none focus:border-[#0066FF] ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
        </div>

        <div
          className={`space-y-2 rounded-2xl border border-[#0066FF]/25 p-4 ${
            isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/60'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-black text-[#0066FF]">{t("المقاسات والألوان والمخزون وحد التنبيه")}</span>
              <span className="text-[11px] font-bold text-emerald-500">{t("إجمالي القطع في هذا المنتج: {0} قطعة", variants.reduce((sum, item) => sum + Math.max(0, Number(item.stockQty || 0)), 0))}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setVariants((prev) => [
                  ...prev,
                  {
                    id: `v-${Date.now()}`,
                    size: 'XL',
                    colorName: t("أبيض نقي"),
                    colorHex: '#FFFFFF',
                    stockQty: 8,
                  },
                ])
              }
              className="rounded-lg border border-[#0066FF]/40 px-3 py-1 text-xs font-bold text-[#0066FF]"
            >
               {t("+ إضافة مقاس")} </button>
          </div>

          {variants.map((v, idx) => (
            <div key={v.id} className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <input
                type="text"
                placeholder={t("المقاس")}
                value={v.size}
                onChange={(e) => {
                  const copy = [...variants];
                  copy[idx] = { ...copy[idx], size: e.target.value };
                  setVariants(copy);
                }}
                className={`rounded-xl border border-[#0066FF]/30 px-3 py-2 text-xs outline-none ${
                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F]/50 text-white'
                }`}
              />
              <input
                type="text"
                placeholder={t("اللون")}
                value={v.colorName}
                onChange={(e) => {
                  const copy = [...variants];
                  copy[idx] = { ...copy[idx], colorName: e.target.value };
                  setVariants(copy);
                }}
                className={`rounded-xl border border-[#0066FF]/30 px-3 py-2 text-xs outline-none ${
                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F]/50 text-white'
                }`}
              />
              <input
                type="color"
                value={v.colorHex}
                onChange={(e) => {
                  const copy = [...variants];
                  copy[idx] = { ...copy[idx], colorHex: e.target.value };
                  setVariants(copy);
                }}
                className="h-9 w-full cursor-pointer rounded-xl border border-[#0066FF]/30 bg-transparent"
              />
              <label className="text-[10px] font-bold text-[#0066FF]">{t("عدد القطع المتاحة")}</label>
              <input
                type="text" inputMode="decimal" data-num="num"
                min={0}
                placeholder={t("مثال: 12 قطعة")}
                value={v.stockQty}
                onChange={(e) => {
                  const copy = [...variants];
                  copy[idx] = { ...copy[idx], stockQty: Number(e.target.value) };
                  setVariants(copy);
                }}
                className={`rounded-xl border border-[#0066FF]/30 px-3 py-2 text-xs outline-none ${
                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F]/50 text-white'
                }`}
              />
              <button
                type="button"
                onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                className="rounded-xl border border-[#0066FF]/30 text-xs text-[#A0AEC0] hover:text-[#0066FF]"
              >
                 {t("حذف")} </button>
            </div>
          ))}
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-6 py-3 text-xs font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
        >
          <Plus className="h-4 w-4" />
          <span>{editingId ? t("حفظ التعديلات") : t("نشر المنتج في الواجهة الرئيسية والمتجر")}</span>
        </button>
      </form>

      <div className={`rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="mb-4 text-sm font-black">{t("المنتجات المسجلة (")}{store.products.length})</h3>
        {store.products.length === 0 ? (
          <p className="text-xs text-[#A0AEC0]">{t("لا توجد منتجات مسجلة بعد.")}</p>
        ) : (
          <div className="space-y-3">
            {store.products.map((p) => {
              const eff = getEffectivePrice(p.basePrice, p.id, p.sportId, store.promotions);
              return (
                <div
                  key={p.id}
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0066FF]/25 p-4 ${
                    isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 overflow-hidden rounded-xl bg-[#0A192F]">
                      {p.images?.[0] && <img loading="lazy" decoding="async" src={p.images[0]} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div>
                      <div className="text-sm font-extrabold">{p.title}</div>
                      <div className="text-xs font-bold text-[#0066FF]">
                        {formatEGP(eff.finalPrice)}
                        {(Number(p.oldPrice) > eff.finalPrice || eff.hasDiscount) && (
                          <span className="ms-2 text-[#A0AEC0] line-through">{formatEGP(Math.max(Number(p.oldPrice) || 0, eff.hasDiscount ? p.basePrice : 0))}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleDuplicateProduct(p)}
                      className="rounded-lg border border-[#0066FF]/40 p-2 text-[#0066FF]"
                      title={t("نسخ المنتج")}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setEditingId(p.id);
                        setTitle(p.title);
                        setBrand(p.brand || '');
                        setSportId(p.sportId || '');
                        setCategoryId(p.categoryId || 'tracksuits');
                        setGender(p.gender || 'unisex');
                        setBasePrice(String(p.basePrice));
                        setOldPrice(p.oldPrice ? String(p.oldPrice) : '');
                        setTitleEn(p.titleEn || '');
                        setDescriptionEn(p.descriptionEn || '');
                        setDescription(p.description || '');
                        setSupportsNamePrinting(Boolean(p.supportsNamePrinting));
                        setUploadedImages(p.images || []);
                        setColorImages(p.colorImages || {});
                        setVariants(p.variants || []);
                      }}
                      className="rounded-lg border border-[#0066FF]/40 p-2 text-[#0066FF]"
                      title={t("تعديل")}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setStore((prev) => ({
                          ...prev,
                          products: prev.products.filter((x) => x.id !== p.id),
                        }));
                        notify(t("تم حذف المنتج"));
                      }}
                      className="rounded-lg border border-[#0066FF]/40 p-2 text-[#A0AEC0] hover:text-[#0066FF]"
                      title={t("حذف")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// إدارة المخزون السريعة — تعديل الكميات مباشرة من لوحة الموقع
// ============================================================================
function AdminStockManager({ store, setStore, isLight, notify }) {
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState({});
  const [savingRows, setSavingRows] = useState({});
  const products = (store.products || []).filter((p) =>
    String(p.title || '').toLowerCase().includes(query.toLowerCase())
  );
  const rows = products.flatMap((p) => (p.variants || []).map((v) => ({
    product: p, variant: v,
    qty: Number(drafts[v.id] ?? v.stockQty ?? 0),
  })));
  const totalUnits = (store.products || []).reduce((sum, p) =>
    sum + (p.variants || []).reduce((n, v) => n + Math.max(0, Number(v.stockQty || 0)), 0), 0);
  const updateQty = (variantId, value) => {
    setDrafts((prev) => ({ ...prev, [variantId]: Math.max(0, Math.floor(Number(value) || 0)) }));
  };
  const saveRow = async (product, variant) => {
    const qty = Math.max(0, Math.floor(Number(drafts[variant.id] ?? variant.stockQty ?? 0)));
    const threshold = Math.max(0, Math.floor(Number(variant.lowStockThreshold ?? 3))); // قيمة قديمة محفوظة بس، مش بتتعرض ولا بتتعدّل
    setSavingRows((prev) => ({ ...prev, [variant.id]: true }));
    try {
      await setInventoryVariantStock(readAdminSession(), product, variant, qty, threshold);
      setStore((prev) => ({
        ...prev,
        products: prev.products.map((p) => p.id !== product.id ? p : ({
          ...p,
          variants: (p.variants || []).map((v) => v.id !== variant.id ? v : { ...v, stockQty: qty }),
        })),
      }));
      setDrafts((prev) => { const next = { ...prev }; delete next[variant.id]; return next; });
      notify(t("تم تحديث المخزون المركزي بنجاح"));
    } catch (error) {
      notify(error?.message || t("تعذر حفظ كمية المخزون"));
    } finally {
      setSavingRows((prev) => ({ ...prev, [variant.id]: false }));
    }
  };
  return (
    <section className={`space-y-5 rounded-3xl border border-[#0066FF]/30 p-5 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#0066FF]">{t("إدارة كميات المخزون")}</h2>
          <p className="mt-1 text-xs text-[#A0AEC0]">{t("عدّل رصيد كل مقاس ولون مباشرة. التغييرات تُحفظ على قاعدة بيانات الموقع مع حفظ الإدارة.")}</p>
        </div>
        <div className="rounded-xl border border-[#0066FF]/40 px-4 py-3">
          <div className="text-[11px] text-[#A0AEC0]">{t("إجمالي القطع المسجلة")}</div>
          <div className="text-2xl font-black text-[#0066FF]">{totalUnits}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ابحث باسم المنتج...")} className={`min-w-[220px] flex-1 rounded-xl border border-[#0066FF]/35 px-4 py-3 text-sm outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
      </div>
      {rows.length === 0 ? <p className="rounded-xl border border-[#0066FF]/20 p-6 text-center text-sm text-[#A0AEC0]">{t("لا توجد مقاسات مطابقة للبحث.")}</p> : (
        <div className="overflow-x-auto rounded-2xl border border-[#0066FF]/20">
          <table className="w-full min-w-[620px] text-right text-xs">
            <thead className={isLight ? 'bg-[#EAF4FF]' : 'bg-[#0A192F]'}>
              <tr className="text-[#0066FF]"><th className="p-3">{t("المنتج")}</th><th className="p-3">{t("المقاس / اللون")}</th><th className="p-3">{t("عدد القطع المتاحة")}</th><th className="p-3">{t("الحالة")}</th><th className="p-3">{t("حفظ")}</th></tr>
            </thead>
            <tbody>
              {rows.map(({ product, variant, qty }) => (
                <tr key={product.id + '-' + variant.id} className="border-t border-[#0066FF]/15">
                  <td className="p-3 font-bold">{product.title}</td>
                  <td className="p-3">{variant.size || '—'} / {variant.colorName || '—'}</td>
                  <td className="p-3"><input aria-label={t("الكمية المتاحة")} type="text" inputMode="decimal" data-num="num" min="0" value={qty} onChange={(e) => updateQty(variant.id, e.target.value)} className={`w-24 rounded-lg border border-[#0066FF]/40 px-3 py-2 text-center font-black ${isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} /></td>
                  <td className="p-3"><span className={qty === 0 ? 'font-bold text-red-500' : 'font-bold text-emerald-500'}>{qty === 0 ? t("نفد") : t("متوفر")}</span></td>
                  <td className="p-3"><button type="button" disabled={!!savingRows[variant.id]} onClick={() => saveRow(product, variant)} className="rounded-lg bg-[#0066FF] px-3 py-2 font-black text-[#0A192F] disabled:opacity-50">{savingRows[variant.id] ? t("جارٍ الحفظ") : t("حفظ")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-[#A0AEC0]">{t("ملحوظة: الكمية تُحدّث في بيانات المتجر المشتركة، وتُستخدم لمنع طلب كمية أكبر من المتاح. اكتب 0 لإيقاف بيع هذا المقاس مؤقتاً.")}</p>
    </section>
  );
}

// ============================================================================
// 18. إدارة العروض الخاصة والخصومات والكوبونات
// ============================================================================

function AdminPromotionsEngine({ store, setStore, isLight, notify }) {
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState('percentage');
  const [discountValue, setDiscountValue] = useState(20);
  const [scope, setScope] = useState('all');
  const [targetId, setTargetId] = useState('');
  const [endsAt, setEndsAt] = useState('');

  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState('percentage');
  const [couponValue, setCouponValue] = useState(10);

  const handleSavePromo = (e) => {
    e.preventDefault();
    if (!title.trim()) { notify(t("اكتب اسم العرض")); return; }
    if (!(Number(discountValue) > 0)) { notify(t("اكتب قيمة خصم صحيحة (أرقام)")); return; }

    const payload = {
      title: title.trim(),
      discountType,
      discountValue: Number(discountValue),
      scope,
      targetId: scope === 'all' ? '' : targetId,
      endsAt,
      isActive: true,
    };

    if (editingId) {
      setStore((prev) => ({
        ...prev,
        promotions: prev.promotions.map((p) => (p.id === editingId ? { ...p, ...payload } : p)),
      }));
      setEditingId(null);
      notify(t("تم تعديل العرض الخاص وتحديث الواجهة الرئيسية"));
    } else {
      setStore((prev) => ({
        ...prev,
        promotions: [{ id: `promo-${Date.now()}`, ...payload }, ...prev.promotions],
      }));
      notify(t("تم إضافة العرض الخاص وإظهاره في الواجهة الرئيسية فوراً"));
    }

    setTitle('');
    setDiscountValue(20);
    setTargetId('');
    setEndsAt('');
  };

  const handleAddCoupon = (e) => {
    e.preventDefault();
    if (!couponCode.trim()) { notify(t("اكتب كود الخصم")); return; }
    if (!(Number(couponValue) > 0)) { notify(t("اكتب قيمة خصم صحيحة (أرقام)")); return; }
    setStore((prev) => ({
      ...prev,
      coupons: [
        {
          id: `cpn-${Date.now()}`,
          code: couponCode.trim().toUpperCase(),
          discountType: couponType,
          discountValue: Number(couponValue),
          isActive: true,
        },
        ...prev.coupons,
      ],
    }));
    setCouponCode('');
    notify(t("تم إنشاء كوبون الخصم"));
  };

  return (
    <div className="space-y-8">
      <form noValidate
        onSubmit={handleSavePromo}
        className={`space-y-4 rounded-3xl border border-[#0066FF]/35 p-6 ${
          isLight ? 'bg-white' : 'bg-gradient-to-br from-[#0A192F]/80 to-[#0A192F]'
        }`}
      >
        <h3 className="text-base font-black text-[#0066FF]">
          {editingId ? t("تعديل العرض الخاص") : t("إنشاء عرض خاص أو خصم (يظهر في قسم عروض خاصة بالواجهة الرئيسية)")}
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <input
            type="text"
            required
            placeholder={t("عنوان العرض الخاص *")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            <option value="percentage">{t("نسبة مئوية (%)")}</option>
            <option value="fixed">{t("مبلغ ثابت (ج.م)")}</option>
          </select>
          <label className="block text-[11px] font-bold text-[#0066FF]">{t("قيمة الخصم (")}{discountType === "percentage" ? t("نسبة مئوية %") : t("جنيه مصري")})</label>
          <input
            type="text" inputMode="decimal" data-num="num"
            required
            min={1}
            value={discountValue}
            onChange={(e) => setDiscountValue(Number(e.target.value))}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            <option value="all">{t("على كل منتجات المتجر")}</option>
            <option value="sport">{t("على رياضة محددة")}</option>
            <option value="product">{t("على منتج محدد")}</option>
          </select>

          {scope === 'sport' && (
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            >
              <option value="">{t("اختر الرياضة")}</option>
              {store.sports.map((s) => (
                <option key={s.id} value={s.id}>{t(s.name)}</option>
              ))}
            </select>
          )}

          {scope === 'product' && (
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            >
              <option value="">{t("اختر المنتج")}</option>
              {store.products.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
        </div>

        <button
          type="submit"
          className="rounded-xl bg-[#0066FF] px-6 py-3 text-xs font-black text-[#0A192F] shadow-[0_0_24px_rgba(0,212,255,0.5)] hover:bg-[#0066FF]"
        >
          {editingId ? t("حفظ التعديلات") : t("نشر العرض الخاص")}
        </button>
      </form>

      <div className={`space-y-3 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-sm font-black">{t("العروض الخاصة المسجلة (")}{store.promotions.length})</h3>
        {store.promotions.length === 0 ? (
          <p className="text-xs text-[#A0AEC0]">{t("لا توجد عروض مسجلة بعد.")}</p>
        ) : (
          store.promotions.map((pr) => (
            <div
              key={pr.id}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0066FF]/25 p-4 ${
                isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'
              }`}
            >
              <div>
                <div className="text-sm font-extrabold">
                  {pr.title}{' '}
                  <span className="mr-2 rounded bg-[#0066FF] px-2.5 py-0.5 text-xs font-black text-[#0A192F]">
                    {pr.discountType === 'percentage' ? `${pr.discountValue}%` : formatEGP(pr.discountValue)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-bold text-[#0066FF]">
                  {pr.isActive ? t("مفعّل وظاهر بالواجهة") : t("معطّل")}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    setStore((prev) => ({
                      ...prev,
                      promotions: prev.promotions.map((x) =>
                        x.id === pr.id ? { ...x, isActive: !x.isActive } : x
                      ),
                    }))
                  }
                  className="rounded-lg border border-[#0066FF]/40 p-2 text-[#0066FF]"
                  title={t("تفعيل / تعطيل")}
                >
                  <Power className="h-4 w-4" />
                </button>
                <button
                  onClick={() => {
                    setEditingId(pr.id);
                    setTitle(pr.title);
                    setDiscountType(pr.discountType);
                    setDiscountValue(pr.discountValue);
                    setScope(pr.scope);
                    setTargetId(pr.targetId || '');
                    setEndsAt(pr.endsAt || '');
                  }}
                  className="rounded-lg border border-[#0066FF]/40 p-2 text-[#0066FF]"
                  title={t("تعديل")}
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  onClick={() =>
                    setStore((prev) => ({
                      ...prev,
                      promotions: prev.promotions.filter((x) => x.id !== pr.id),
                    }))
                  }
                  className="rounded-lg border border-[#0066FF]/40 p-2 text-[#A0AEC0] hover:text-[#0066FF]"
                  title={t("حذف")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className={`space-y-4 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-sm font-black text-[#0066FF]">{t("كوبونات الخصم للسلة (")}{store.coupons.length})</h3>
        <form noValidate onSubmit={handleAddCoupon} className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            placeholder={t("كود الخصم (مثال: RMT15)")}
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <select
            value={couponType}
            onChange={(e) => setCouponType(e.target.value)}
            className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          >
            <option value="percentage">{t("نسبة (%)")}</option>
            <option value="fixed">{t("مبلغ (ج.م)")}</option>
          </select>
          <label className="block text-[11px] font-bold text-[#0066FF]">{t("قيمة الكوبون (")}{couponType === "percentage" ? t("نسبة مئوية %") : t("جنيه مصري")})</label>
          <input
            type="text" inputMode="decimal" data-num="num"
            min={1}
            value={couponValue}
            onChange={(e) => setCouponValue(Number(e.target.value))}
            className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <button
            type="submit"
            className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-[#0A192F]"
          >
             {t("إضافة كوبون")} </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 19. إدارة الطلبات + إسناد مندوب التوصيل + عرض صورة الإثبات والتحصيل
// ============================================================================

function AdminOrdersList({ store, setStore, isLight, onViewReceipt, notify }) {
  const [mirror, setMirror] = useState({});
  useEffect(() => {
    const tok = readAdminSession()?.access_token;
    if (!tok) return;
    fetch(`${API_BASE}/api/admin-orders`, { headers: { Authorization: `Bearer ${tok}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.orders) setMirror(Object.fromEntries(d.orders.map((x) => [x.order_number, x]))); })
      .catch(() => {});
  }, [store.orders.length]);
  const exportOrdersCsv = () => {
    const rows = [[t("رقم الطلب"), t("التاريخ"), t("العميل"), t("الموبايل"), t("المحافظة"), t("المدينة"), t("طريقة الدفع"), t("الإجمالي"), t("الحالة")]];
    for (const o of store.orders) {
      rows.push([o.orderNumber, o.createdAt ? new Date(o.createdAt).toLocaleString('ar-EG') : '', o.customerName, o.customerPhone, o.governorate, o.city, o.paymentMethod || '', o.total, o.status]);
    }
    const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `remontada-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t("تم تصدير الطلبات كملف CSV"));
  };
  return (
    <div className={`space-y-4 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-black text-[#0066FF]">{t("الطلبات وإثباتات التوصيل (")}{store.orders.length})</h3>
        {store.orders.length > 0 && (
          <button type="button" onClick={exportOrdersCsv} className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/45 bg-[#0A192F] px-4 py-2 text-xs font-bold text-[#0066FF]">
            <Download className="h-3.5 w-3.5" />
            <span>{t("تصدير الطلبات CSV")}</span>
          </button>
        )}
      </div>
      {store.orders.length === 0 ? (
        <p className="text-xs text-[#A0AEC0]">{t("لا توجد طلبات مسجلة حتى الآن.")}</p>
      ) : (
        store.orders.map((ord) => (
          <div
            key={ord.id}
            className={`space-y-3 rounded-2xl border border-[#0066FF]/25 p-4 ${
              isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/75'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-sm font-black text-[#0066FF]">
                  {ord.orderNumber}
                </div>
                <div className="text-xs font-bold">{ord.customerName} — {ord.customerPhone}</div>
                <div className="text-[11px] text-[#A0AEC0]">
                  {placeLabel(ord.governorate, ord.city)}  {t("| الإجمالي:")} {formatEGP(ord.total)}  {t("(شامل شحن")} {formatEGP(ord.shippingFee)}{t(") | التحصيل:")} {ord.cashCollected ? t("تم أخذ المال ✓") : t("لم يُحصّل بعد")}
                </div>
                {(ord.paymentMethod === 'wallet' || ord.paymentMethod === 'instapay') && (
                  <div className="mt-1 space-y-1 rounded-xl border border-[#0066FF]/30 p-2 text-[11px]">
                    <div className="font-black">{ord.paymentMethodLabel || (ord.paymentMethod === 'instapay' ? t("إنستاباي (InstaPay)") : t("كاش من محفظة"))}{ord.walletProvider ? ` — ${ord.walletProvider}` : ''} {t("— الحالة:")} {ord.paymentStatus === 'تم التأكيد' ? t("تم التأكيد ✓") : 'بانتظار التأكيد'}</div>
                    {ord.transferNumber && <div>{t("اتحوّل على:")} <span dir="ltr" className="font-bold">{ord.transferNumber}</span></div>}
                    {ord.payerPhone && <div>{t("رقم المُحوِّل:")} <span dir="ltr" className="font-bold">{ord.payerPhone}</span></div>}
                    {ord.paymentRef && <div>{t("رقم العملية:")} <span dir="ltr" className="font-bold">{ord.paymentRef}</span></div>}
                    {ord.paymentProof && <a href={ord.paymentProof} target="_blank" rel="noreferrer"><img src={ord.paymentProof} alt={t("صورة التحويل")} className="h-20 rounded-lg border border-[#0066FF]/40" /></a>}
                    {ord.paymentStatus !== 'تم التأكيد' && (
                      <button type="button" onClick={() => { setStore((prev) => ({ ...prev, orders: prev.orders.map((x) => x.id === ord.id ? { ...x, paymentStatus: 'تم التأكيد', paymentConfirmedAt: new Date().toISOString() } : x) })); notify(t("تم تأكيد استلام الدفع للطلب ") + ord.orderNumber); }} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-white">{t("تم الدفع ✓ (أكدت وصول الفلوس)")}</button>
                    )}
                  </div>
                )}
                {(ord.createdAt || mirror[ord.orderNumber]?.created_at) && (
                  <div className="text-[11px] font-bold text-[#A0AEC0]">{t("التاريخ والوقت:")} {formatDateTime(ord.createdAt || mirror[ord.orderNumber]?.created_at)}</div>
                )}
                {(ord.address || mirror[ord.orderNumber]?.address) && (
                  <div className="text-[11px] text-[#A0AEC0]">{t("العنوان:")} {ord.address || mirror[ord.orderNumber]?.address}</div>
                )}
                {(ord.location?.lat || mirror[ord.orderNumber]?.lat) && (
                  <a
                    href={`https://www.google.com/maps?q=${ord.location?.lat ?? mirror[ord.orderNumber].lat},${ord.location?.lng ?? mirror[ord.orderNumber].lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-black text-[#0066FF] hover:underline"
                  >
                     {t("افتح موقع العميل على الخريطة ↗")} </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={ord.status}
                  onChange={async (e) => {
                    const next = e.target.value;
                    if (next === 'ملغي' && ord.status !== 'ملغي') {
                      try {
                        await releaseOnlineInventory(ord.id);
                      } catch (error) {
                        notify(error?.message || t("تعذر تحرير المخزون لهذا الطلب"));
                        return;
                      }
                    }
                    setStore((prev) => ({
                      ...prev,
                      orders: prev.orders.map((x) => (x.id === ord.id ? { ...x, status: next } : x)),
                      ...(next === 'ملغي' ? {
                        products: prev.products.map((product) => {
                          const canceledItems = (ord.items || []).filter((item) => item.productId === product.id);
                          if (!canceledItems.length) return product;
                          return {
                            ...product,
                            variants: product.variants.map((variant) => {
                              const canceled = canceledItems.find((item) =>
                                item.variantId != null
                                  ? item.variantId === variant.id
                                  : item.size === variant.size && item.colorName === variant.colorName
                              );
                              return canceled
                                ? { ...variant, stockQty: Number(variant.stockQty || 0) + Number(canceled.qty || 0) }
                                : variant;
                            }),
                          };
                        }),
                      } : {}),
                    }));
                    notify(next === 'ملغي' ? t("تم إلغاء الطلب وإعادة الكمية للمخزون إن كان محجوزًا") : t("تم تحديث حالة الطلب إلى {0}", t(next)));
                    // مزامنة الحالة لمرآة التقارير حتى تظهر للعميل في صفحة «تتبع طلبك»
                    const syncTok = readAdminSession()?.access_token;
                    if (syncTok) {
                      fetch(`${API_BASE}/api/order-status`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${syncTok}` },
                        body: JSON.stringify({ orderNumber: ord.orderNumber, status: next }),
                      }).catch(() => {});
                    }
                  }}
                  disabled={ord.status === 'ملغي' || ord.status === 'تم الشحن' || ord.status === 'تم التسليم' || ord.cashCollected}
                  className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs font-bold outline-none disabled:opacity-50 ${
                    isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'
                  }`}
                >
                  {['جديد', 'قيد التجهيز', 'تم الشحن', 'تم التسليم', 'ملغي'].map((s) => (
                    <option key={s} value={s}>{t(s)}</option>
                  ))}
                </select>

                <button
                  onClick={() => onViewReceipt(ord)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/40 px-3.5 py-2 text-xs font-bold text-[#0066FF]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t("الفاتورة")}</span>
                </button>

                {ord.customerPhone && (
                  <a
                    href={customerWhatsAppLink(ord)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{t("واتساب العميل")}</span>
                  </a>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#0066FF]/20 bg-[#0A192F]/40 p-3 text-[11px]">
              {(ord.items || []).map((it, idx) => <div key={idx} className="mb-1"><b>{it.productTitle}</b> — {it.size}/{it.colorName} × {it.qty}{it.printNames?.length ? <div className="font-bold text-[#0066FF]">{t("الطباعة:")} {it.printNames.map((name, i) => `${i + 1}) ${name}${it.printNumbers?.[i] ? ' #' + it.printNumbers[i] : ''}`).join(' | ')}</div> : null}</div>)}
            </div>
            {ord.deliveryPhoto && (
              <div className="flex items-center gap-3 border-t border-[#0066FF]/15 pt-3">
                <img src={ord.deliveryPhoto} alt={t("إثبات التوصيل")} className="h-16 w-16 rounded-xl border border-[#0066FF]/40 object-cover" />
                <div className="text-xs">
                  <div className="font-bold text-[#0066FF]">{t("صورة إثبات التوصيل مسجلة")}</div>
                  {ord.deliveryNote && <div className="text-[#A0AEC0]">{ord.deliveryNote}</div>}
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ============================================================================
// 20. إدارة الشحن المدفوع وتخصيص الهوية + تصدير/استيراد النسخة الاحتياطية + SEO
// ============================================================================

function AdminShippingAndBrand({ store, setStore, isLight, notify }) {
  const [newGovernorateName, setNewGovernorateName] = useState('');
  const [newGovernorateFee, setNewGovernorateFee] = useState('');
  const logoUploadRef = useRef(null);
  const backupImportRef = useRef(null);

  const handleUploadBrandImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAndUploadImage(file, 960, 0.85, 'brand');
      setStore((prev) => ({
        ...prev,
        settings: { ...prev.settings, customHeroImage: compressed },
      }));
      notify(t("تم تحديث صورة اللوجو / الواجهة الرئيسية بنجاح"));
    } catch (err) {
      notify(err.message || t("تعذر تحميل الصورة"));
    }
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `remontada-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t("تم تحميل نسخة احتياطية كاملة من بيانات المتجر"));
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || typeof parsed !== 'object') throw new Error(t("ملف غير صالح"));
        setStore((prev) => ({
          ...INITIAL_STATE,
          ...prev,
          ...parsed,
        }));
        notify(t("تم استيراد واستعادة النسخة الاحتياطية بنجاح"));
      } catch (err) {
        notify(t("فشل استيراد الملف — تأكد أنه ملف JSON صحيح من المتجر"));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      <div className={`space-y-4 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-black text-[#0066FF]">{t("تخصيص الهوية البصرية والنسخ الاحتياطي")}</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/45 bg-[#0A192F] px-4 py-2 text-xs font-bold text-[#0066FF]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t("تصدير نسخة احتياطية")}</span>
            </button>
            <input ref={backupImportRef} type="file" accept="application/json" onChange={handleImportBackup} className="hidden" />
            <button
              type="button"
              onClick={() => backupImportRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066FF]/45 bg-[#0A192F] px-4 py-2 text-xs font-bold text-[#0066FF]"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>{t("استيراد نسخة احتياطية")}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input ref={logoUploadRef} type="file" accept="image/*" onChange={handleUploadBrandImage} className="hidden" />
          <button
            type="button"
            onClick={() => logoUploadRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-5 py-2.5 text-xs font-black text-[#0A192F]"
          >
            <Upload className="h-4 w-4" />
            <span>{t("رفع صورة لوجو / غلاف مخصصة")}</span>
          </button>
          {store.settings.customHeroImage && <img src={store.settings.customHeroImage} alt="" className="h-12 w-20 rounded-lg border border-[#0066FF]/30 object-cover" />}
          <span className="text-[10px] text-[#A0AEC0]">{store.settings.customHeroImage ? t("صورة اللوجو / الغلاف الحالية") : t("مفيش صورة")}</span>
          {store.settings.customHeroImage && (
            <button
              type="button"
              onClick={() =>
                setStore((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, customHeroImage: '' },
                }))
              }
              className="rounded-xl border border-[#0066FF]/40 px-4 py-2.5 text-xs font-bold text-[#0066FF]"
            >
               {t("استعادة شعار الوعل النيوني الرسمي")} </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-2">
          <input
            type="text"
            placeholder={t("نص الشريط العلوي (مثال: شحن مجاني لأي أوردر أكثر من 1500 ج.م)")}
            value={store.settings.announcementText}
            onChange={(e) =>
              setStore((prev) => ({
                ...prev,
                settings: { ...prev.settings, announcementText: e.target.value, announcementConfigured: true },
              }))
            }
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={store.settings.announcementActive}
              onChange={(e) =>
                setStore((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, announcementActive: e.target.checked, announcementConfigured: true },
                }))
              }
              className="accent-[#0066FF]"
            />
            <span>{t("تفعيل شريط الإعلانات العلوي")}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={store.settings.showMatches !== false}
              onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, showMatches: e.target.checked } }))}
              className="accent-[#0066FF]"
            />
            <span>{t("إظهار قسم \"مباريات اليوم\" في المتجر")}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={store.settings.showLeagueTable !== false}
              onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, showLeagueTable: e.target.checked } }))}
              className="accent-[#0066FF]"
            />
            <span>{t("إظهار قسم \"ترتيب الدوري\" في المتجر")}</span>
          </label>
          <div className="md:col-span-2">
            <p className="mb-2 text-xs font-black text-[#0066FF]">{t("عناصر المنيو اللي تظهر في المتجر")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { key: 'home', label: t("الرئيسية") },
                { key: 'categories', label: t("الفئات") },
                { key: 'matches', label: t("المباريات") },
                { key: 'discounts', label: t("الخصومات") },
                { key: 'stats', label: t("الإحصائيات") },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={(store.settings.menuItems?.[item.key] ?? true) !== false}
                    onChange={(e) =>
                      setStore((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, menuItems: { ...(prev.settings.menuItems || {}), [item.key]: e.target.checked } },
                      }))
                    }
                    className="accent-[#0066FF]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="mb-2 text-xs font-black text-[#0066FF]">{t("خيارات نافذة المنتج")}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={(store.settings.showShareButton ?? true) !== false}
                  onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, showShareButton: e.target.checked } }))}
                  className="accent-[#0066FF]"
                />
                <span>{t("زرار مشاركة المنتج (واتساب)")}</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={(store.settings.showSuggestedProducts ?? true) !== false}
                  onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, showSuggestedProducts: e.target.checked } }))}
                  className="accent-[#0066FF]"
                />
                <span>{t("قسم \"منتجات مقترحة\" جوه النافذة")}</span>
              </label>
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="mb-2 text-xs font-black text-[#0066FF]">{t("أقسام الصفحة الرئيسية — إظهار وترتيب (الرقم الأصغر يظهر الأول)")}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { key: 'categories', label: t("شريط الأقسام") },
                { key: 'promotions', label: t("العروض الحالية") },
                { key: 'recent', label: t("شفتها مؤخرًا") },
                { key: 'bestsellers', label: t("الأكثر مبيعاً") },
                { key: 'wardrobe', label: t("الخزانة (تنسيقات)") },
                { key: 'latest', label: t("أحدث المنتجات") },
                { key: 'howto', label: t("اطلب في 3 خطوات") },
                { key: 'matches', label: t("مباريات اليوم") },
                { key: 'league', label: t("ترتيب الدوري") },
              ].map((sec, i) => (
                <div key={sec.key} className="flex items-center justify-between gap-2 rounded-xl border border-[#0066FF]/20 px-2.5 py-2">
                  <label className="flex items-center gap-2 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={(store.settings.homeSections?.[sec.key] ?? true) !== false}
                      onChange={(e) =>
                        setStore((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, homeSections: { ...(prev.settings.homeSections || {}), [sec.key]: e.target.checked } },
                        }))
                      }
                      className="accent-[#0066FF]"
                    />
                    <span>{sec.label}</span>
                  </label>
                  <input
                    type="text" inputMode="decimal" data-num="num"
                    min="1"
                    max="20"
                    value={(store.settings.homeOrder && store.settings.homeOrder.length ? store.settings.homeOrder : ['categories','promotions','recent','bestsellers','latest','howto','matches','league']).indexOf(sec.key) + 1 || i + 1}
                    onChange={(e) => {
                      const target = Math.max(1, Number(e.target.value) || 1);
                      setStore((prev) => {
                        const base = (prev.settings.homeOrder && prev.settings.homeOrder.length ? [...prev.settings.homeOrder] : ['categories','promotions','recent','bestsellers','latest','howto','matches','league']).filter((k) => k !== sec.key);
                        base.splice(Math.min(target - 1, base.length), 0, sec.key);
                        return { ...prev, settings: { ...prev.settings, homeOrder: base } };
                      });
                    }}
                    className={`w-14 rounded-lg border border-[#0066FF]/35 px-2 py-1 text-center text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="mb-2 text-xs font-black text-[#0066FF]">{t("عناوين الأقسام")}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { key: 'recent', placeholder: t("شفتها مؤخرًا") },
                { key: 'bestsellers', placeholder: t("الأكثر مبيعاً") },
                { key: 'latest', placeholder: t("أحدث المنتجات") },
                { key: 'howto', placeholder: t("اطلب في 3 خطوات") },
              ].map((field) => (
                <input
                  key={field.key}
                  type="text"
                  placeholder={field.placeholder}
                  value={store.settings.sectionTitles?.[field.key] || ''}
                  onChange={(e) =>
                    setStore((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, sectionTitles: { ...(prev.settings.sectionTitles || {}), [field.key]: e.target.value } },
                    }))
                  }
                  className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}
                />
              ))}
            </div>
          </div>
          {[
            { key: 'facebookUrl', placeholder: t("لينك فيسبوك (https://www.facebook.com/...)") },
            { key: 'instagramUrl', placeholder: t("لينك إنستجرام (https://www.instagram.com/...)") },
            { key: 'tiktokUrl', placeholder: t("لينك تيك توك (https://www.tiktok.com/@...)") },
          ].map((field) => (
            <input
              key={field.key}
              type="text"
              placeholder={field.placeholder}
              value={store.settings[field.key] || ''}
              onChange={(e) =>
                setStore((prev) => ({ ...prev, settings: { ...prev.settings, [field.key]: e.target.value } }))
              }
              className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2 text-xs outline-none ${
                isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
              }`}
            />
          ))}
          <label className="flex items-center gap-2 text-xs font-bold md:col-span-2">
            <span>{t("شحن مجاني لو إجمالي الطلب أكثر من (ج.م، 0 = بدون):")}</span>
            <input
              type="text" inputMode="decimal" data-num="num"
              min="0"
              value={store.settings.freeShippingMin ?? 1500}
              onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, freeShippingMin: Math.max(0, Number(e.target.value) || 0) } }))}
              className={`w-28 rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`}
            />
          </label>

          <input
            type="text"
            placeholder={t("معرف Meta Pixel ID (اختياري)")}
            value={store.settings.metaPixelId || ''}
            onChange={(e) =>
              setStore((prev) => ({
                ...prev,
                settings: { ...prev.settings, metaPixelId: e.target.value },
              }))
            }
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <input
            type="text"
            placeholder={t("معرف Google Analytics ID (اختياري)")}
            value={store.settings.gaMeasurementId || ''}
            onChange={(e) =>
              setStore((prev) => ({
                ...prev,
                settings: { ...prev.settings, gaMeasurementId: e.target.value },
              }))
            }
            className={`rounded-xl border border-[#0066FF]/35 px-3.5 py-2 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
        </div>
      </div>

      <div className={`space-y-4 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-base font-black text-[#0066FF]">{t("التواصل مع العملاء وطرق الدفع")}</h3>
        <div>
          <label className="block text-xs font-bold text-[#0066FF]">{t("رقم واتساب المتجر (يظهر كزر تواصل في المتجر)")}</label>
          <input
            type="text"
            inputMode="tel"
            dir="ltr"
            placeholder={t("مثال: 2012XXXXXXXX أو 012XXXXXXXX")}
            value={store.settings.whatsappNumber || ''}
            onChange={(e) =>
              setStore((prev) => ({
                ...prev,
                settings: { ...prev.settings, whatsappNumber: e.target.value },
              }))
            }
            className={`mt-1.5 w-full max-w-xs rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${
              isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'
            }`}
          />
          <p className={`mt-1 text-[11px] ${isLight ? 'text-[#3B5278]' : 'text-[#A0AEC0]'}`}>{t("اتركه فارغًا لإخفاء زر الواتساب من المتجر تمامًا.")}</p>
        </div>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={!!store.settings.codEnabled} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, codEnabled: e.target.checked } }))} className="accent-[#0066FF]" />
            <span>{t("الدفع عند الاستلام (COD)")}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={store.settings.instapayEnabled !== false} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, instapayEnabled: e.target.checked } }))} className="accent-[#0066FF]" />
            <span>{t("إنستاباي (InstaPay)")}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <span>{t("عنوان/رقم إنستاباي:")}</span>
            <input type="text" dir="ltr" value={store.settings.instapayHandle || ''} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, instapayHandle: e.target.value } }))} placeholder="name@instapay" className={`w-44 rounded-xl border border-[#0066FF]/35 px-3 py-1.5 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={!!store.settings.walletEnabled} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, walletEnabled: e.target.checked, walletConfigured: true } }))} className="accent-[#0066FF]" />
            <span>{t("كاش من أي محفظة")}</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <span>{t("رقم التحويل:")}</span>
            <input type="text" dir="ltr" value={store.settings.walletNumber || ''} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, walletNumber: e.target.value } }))} className={`w-40 rounded-xl border border-[#0066FF]/35 px-3 py-1.5 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
          </label>
        </div>
      </div>

      <div className={`space-y-3 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-base font-black text-[#0066FF]">{t("إعدادات طباعة أسماء تيشيرتات الكورة")}</h3>
        <label className="block text-xs font-bold text-[#0066FF]">{t("سعر طباعة الاسم على القطعة الواحدة (ج.م)")}</label>
        <input type="text" inputMode="decimal" data-num="num" min={0} step="1" value={store.settings.namePrintingFee ?? 0} onChange={(e) => setStore((prev) => ({ ...prev, settings: { ...prev.settings, namePrintingFee: Math.max(0, Number(e.target.value) || 0) } }))} className={`w-full max-w-xs rounded-xl border border-[#0066FF]/35 px-3.5 py-2.5 text-xs outline-none ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} placeholder={t("مثال: 50 جنيه")} />
        <p className="text-[11px] text-[#A0AEC0]">{t("السعر بيتحسب لكل قطعة عليها طباعة، وتقدر تغيّره في أي وقت.")}</p>
      </div>

      <div className={`space-y-3 rounded-3xl border border-[#0066FF]/30 p-6 ${isLight ? 'bg-white' : 'bg-[#0A192F]/50'}`}>
        <h3 className="text-base font-black text-[#0066FF]">{t("تكاليف الشحن المدفوع حسب المحافظة (ج.م)")}</h3>
        <form noValidate onSubmit={(e) => { e.preventDefault(); const name = newGovernorateName.trim(); const fee = Number(newGovernorateFee); if (!name || !Number.isFinite(fee) || fee < 1) { notify(t("اكتب اسم المحافظة ورسوم شحن صحيحة")); return; } if (store.governorates.some((g) => g.name.trim() === name)) { notify(t("المحافظة موجودة بالفعل")); return; } setStore((prev) => ({ ...prev, governorates: [...prev.governorates, { id: `gov-${Date.now()}`, name, fee, active: true }] })); setNewGovernorateName(''); setNewGovernorateFee(''); notify(t("تمت إضافة المحافظة ورسوم الشحن")); }} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input required value={newGovernorateName} onChange={(e) => setNewGovernorateName(e.target.value)} placeholder={t("اسم المحافظة الجديدة")} className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
          <input required type="text" inputMode="decimal" data-num="num" min={1} value={newGovernorateFee} onChange={(e) => setNewGovernorateFee(e.target.value)} placeholder={t("رسوم الشحن (ج.م)")} className={`rounded-xl border border-[#0066FF]/35 px-3 py-2 text-xs ${isLight ? 'bg-[#F3F8FF] text-[#0A192F]' : 'bg-[#0A192F] text-white'}`} />
          <button type="submit" className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-black text-[#0A192F]">{t("+ إضافة محافظة")}</button>
        </form>
        {store.governorates.map((g) => (
          <div
            key={g.id}
            className={`flex items-center justify-between rounded-xl border border-[#0066FF]/25 px-4 py-2.5 text-xs ${
              isLight ? 'bg-[#F3F8FF]' : 'bg-[#0A192F]/70'
            }`}
          >
            <span className="font-bold">{t(g.name)}</span>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-bold text-[#0066FF]">{t("رسوم الشحن (ج.م)")}</label>
              <input
                type="text" inputMode="decimal" data-num="num"
                min={1}
                value={g.fee}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value));
                  setStore((prev) => ({
                    ...prev,
                    governorates: prev.governorates.map((x) => (x.id === g.id ? { ...x, fee: val } : x)),
                  }));
                }}
                className={`w-24 rounded-lg border border-[#0066FF]/35 px-2.5 py-1 text-xs outline-none ${
                  isLight ? 'bg-white text-[#0A192F]' : 'bg-[#0A192F] text-white'
                }`}
              />
              <span className="text-[#0066FF]">{t("ج.م")}</span>
              <button type="button" onClick={() => { if (store.governorates.length <= 1) { notify(t("لازم تسيب محافظة واحدة على الأقل")); return; } if (window.confirm(t("حذف محافظة {0}؟", g.name))) { setStore((prev) => ({ ...prev, governorates: prev.governorates.filter((x) => x.id !== g.id) })); notify(t("تم حذف المحافظة")); } }} className="rounded-lg border border-red-400/40 px-2 py-1 text-[10px] font-bold text-red-400">{t("حذف")}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 21. إيصال تأكيد الطلب (OrderReceiptModal)
// ============================================================================

function OrderReceiptModal({ order, onClose, showTrackHint = false, waDigits = '' }) {
  const waOrderText = encodeURIComponent(
    t("طلب رقم {0}", order.orderNumber) + `\n${order.customerName} - ${order.customerPhone}\n` +
    `${order.items.map((it) => `${it.productTitle} (${it.size || ''}) × ${it.qty}`).join('\n')}\n` +
    t("الإجمالي: {0}", formatEGP(order.total))
  );
  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center overflow-y-auto bg-black/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-3xl border border-[#0066FF]/50 bg-[#0A192F] p-6 text-white shadow-[0_0_50px_rgba(0,212,255,0.4)]">
        {showTrackHint && (
          <div className="mb-4 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <div className="mt-2 text-base font-black text-emerald-300">{t("تم تأكيد طلبك بنجاح ✓")}</div>
            <div className="mt-1 text-[12px] font-bold text-white">{t("رقم الطلب:")} {order.orderNumber}</div>
          </div>
        )}
        <div className="flex items-center justify-between border-b border-[#0066FF]/25 pb-4">
          <div className="flex items-center gap-2 text-[#0066FF]">
            <CheckCircle2 className="h-6 w-6" />
            <span style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-lg font-black">
               {t("إيصال طلب #")}{order.orderNumber}
            </span>
            <span className="block text-[11px] font-bold text-[#A0AEC0]">{formatDateTime(order.createdAt)}</span>
          </div>
          <button onClick={onClose} className="rounded-xl border border-[#0066FF]/40 p-2 text-[#0066FF]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {showTrackHint && (
          <div className="mt-4 rounded-xl border border-[#0066FF]/40 bg-[#0066FF]/10 px-4 py-3 text-[11px] font-bold leading-6 text-[#0066FF]">
             {t("احتفظ برقم الطلب — تقدر تتابع حالة طلبك في أي وقت من صفحة «تتبع طلبك» برقم الطلب ورقم موبايلك.")} </div>
        )}

        {waDigits && (
          <a
            href={`https://wa.me/${waDigits}?text=${waOrderText}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-xs font-black text-[#052a14]"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z" /></svg>
            <span>{t("ابعت تفاصيل الطلب على واتساب المتجر")}</span>
          </a>
        )}

        <div className="my-4 space-y-2 text-xs">
          <div>{t("العميل:")} <span className="font-bold">{order.customerName}</span> ({order.customerPhone})</div>
          <div>{t("العنوان:")} {placeLabel(order.governorate, order.city)} — {order.address}</div>
          <div className="space-y-1.5 border-y border-[#0066FF]/20 py-3">
            {order.items.map((it, idx) => (
              <div key={idx} className="flex justify-between">
                <span>{it.productTitle} ({it.size} / {it.colorName}) × {it.qty}{it.printNames?.length ? <span className="mt-1 block text-[11px] font-bold text-[#0066FF]">{t("الطباعة:")} {it.printNames.map((name, i) => t("قطعة {0}: {1}", i + 1, name + (it.printNumbers?.[i] ? ' #' + it.printNumbers[i] : ''))).join(' — ')}</span> : null}</span>
                <span className="font-bold text-[#0066FF]">{formatEGP(it.lineTotal)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[#A0AEC0]">
            <span>{t("المجموع الفرعي:")}</span>
            <span>{formatEGP(order.subtotal)}</span>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between font-bold text-[#0066FF]">
              <span>{t("الخصم:")}</span>
              <span>- {formatEGP(order.discount)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>{t("تكلفة التوصيل (مدفوع):")}</span>
            <span className="text-[#0066FF]">{formatEGP(order.shippingFee)}</span>
          </div>
          <div className="flex justify-between pt-2 text-base font-black">
            <span>{t("الإجمالي النهائي:")}</span>
            <span style={{ fontFamily: "'Chakra Petch', sans-serif" }} className="text-[#0066FF]">
              {formatEGP(order.total)}
            </span>
          </div>
        </div>

        {(order.paymentMethod === 'instapay' || order.paymentMethod === 'wallet') && (
          <div className="mb-4 rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-[12px] font-bold leading-6 text-white">
            <div className="mb-1 text-[11px] font-black text-amber-300">{t("خطوة الدفع:")}</div>
            <div>
              {order.paymentMethod === 'instapay'
                ? t("حوّل {0} على إنستاباي للرقم أو العنوان: {1}", formatEGP(order.total), order.transferNumber || '')
                : t("حوّل {0} كاش من محفظتك ({1}) للرقم: {2}", formatEGP(order.total), order.walletProvider || '', order.transferNumber || '')}
            </div>
            <div>{t("لو لسه ما حوّلتش، حوّل وابعت صورة التأكيد على واتساب المتجر.")}</div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0066FF] px-5 py-2.5 text-xs font-black text-[#0A192F]"
          >
            <Printer className="h-4 w-4" />
            <span>{t("طباعة الفاتورة")}</span>
          </button>
          <button
            onClick={onClose}
            className="rounded-xl border border-[#0066FF]/40 px-5 py-2.5 text-xs font-bold"
          >
             {t("إغلاق")} </button>
        </div>
      </div>
    </div>
  );
}