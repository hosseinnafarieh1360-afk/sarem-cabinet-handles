// SAREM CO. — Multi-Page Corporate & Real-Photos-Only Catalog Controller

(function () {
  const STORAGE_LANG = "sarem_lang";
  const pageType = document.body.dataset.page || "home";
  const root = document.body.dataset.root || ".";
  const detailCode = document.body.dataset.product || "";

  // ---- GA4 / GTM Event Tracking Helper ----
  window.dataLayer = window.dataLayer || [];
  function trackEvent(eventName, extra = {}) {
    const payload = {
      product_code: extra.product_code || detailCode || "",
      page_path: window.location.pathname + window.location.search,
      ...extra
    };
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    } else {
      window.dataLayer.push({ event: eventName, ...payload });
    }
  }
  window.saremTrackEvent = trackEvent;

  const urlParams = new URLSearchParams(window.location.search);
  const initialCat = document.body.dataset.category || urlParams.get("cat") || "all";
  const paramLang = urlParams.get("lang");
  const savedLang = localStorage.getItem(STORAGE_LANG);
  const initialLang = ["fa", "en", "ar"].includes(paramLang)
    ? paramLang
    : ["fa", "en", "ar"].includes(savedLang)
      ? savedLang
      : "fa";

  const state = {
    lang: initialLang,
    heroModels: [],
    heroModel: null,
    heroColor: null,
    activeCategory: initialCat,
    searchQuery: "",
    cardColors: {},
    detailColor: null
  };

  function initStateFromCatalog() {
    const allProds = window.SAREM_PRODUCTS || [];
    const pool = allProds.filter((p) => p && p.visible !== false);
    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    state.heroModels = shuffled.slice(0, 6).map((p) => p.code);
    state.heroModel = state.heroModels[0] || null;
    state.heroColor = null;

    allProds.forEach((p) => {
      const pdfList = (window.SAREM_PDF_PHOTOS && window.SAREM_PDF_PHOTOS[p.code]) || [];
      if (pdfList.length > 0) {
        state.cardColors[p.code] = pdfList[0].colorKey || null;
      } else {
        const cols = Array.isArray(p.colors) && p.colors.length > 0 ? p.colors : ["Golden"];
        state.cardColors[p.code] = cols.includes("Golden") ? "Golden" : cols[0];
      }
    });

    if (detailCode) {
      const dp = window.SAREM_PRODUCTS.find((p) => p.code === detailCode);
      if (dp) {
        const pdfList = (window.SAREM_PDF_PHOTOS && window.SAREM_PDF_PHOTOS[dp.code]) || [];
        const cols = Array.isArray(dp.colors) && dp.colors.length > 0 ? dp.colors : ["Golden"];
        state.detailColor = pdfList.length > 0 ? pdfList[0].colorKey || null : cols.includes("Golden") ? "Golden" : cols[0];
      }
    }
  }

  initStateFromCatalog();

  const ASSET_VER = "20261231d";

  function assetUrl(relPath) {
    if (!relPath) return "";
    const sep = relPath.includes("?") ? "&" : "?";
    const bust = `${relPath}${sep}v=${ASSET_VER}`;
    if (root === ".") return bust;
    return `${root}/${bust}`;
  }

  function productPageUrl(code) {
    const slug = code.toLowerCase();
    if (pageType === "products") return `${slug}/`;
    if (pageType === "product-detail") return `../${slug}/`;
    return root === "." ? `products/${slug}/` : `${root}/products/${slug}/`;
  }

  function t(path) {
    const dict = window.SAREM_I18N[state.lang];
    return path.split(".").reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : path), dict);
  }

  function getColorLabel(colorKey) {
    if (!colorKey) {
      if (state.lang === "ar") return "المظهر الرئيسي للمنتج";
      return state.lang === "fa" ? "نمای اصلی محصول" : "Main Product View";
    }
    const c = window.SAREM_COLORS[colorKey];
    return c ? c[state.lang] || c.en : colorKey;
  }

  function getPhotosForProduct(code) {
    return (window.SAREM_PDF_PHOTOS && window.SAREM_PDF_PHOTOS[code]) || [];
  }

  function findRealPhoto(code, colorKey) {
    const list = getPhotosForProduct(code);
    if (list.length === 0) return null;
    return list.find((item) => item.colorKey === colorKey) || list[0];
  }

  function formatSizeLabel(sizeStr) {
    if (!sizeStr) return "";
    if (/تک.?پیچ/i.test(sizeStr)) {
      if (state.lang === "ar") return "مسمار واحد (Single Screw)";
      if (state.lang === "en") return /Knob/i.test(sizeStr) ? "Single Knob" : "Single Screw";
      return sizeStr;
    }
    if (/دو.?پیچ/i.test(sizeStr)) {
      if (state.lang === "ar") return "تثبيت بمسمارين (2-Screw)";
      if (state.lang === "en") return "2-Screw Mount";
      return sizeStr;
    }
    return sizeStr;
  }

  function buildSeoAltText(p, colorKey, fallbackFa, fallbackEn) {
    if (!p) return "گروه صنعتی صارم | دستگیره صارم";
    const finishLabel = colorKey
      ? getColorLabel(colorKey)
      : state.lang === "ar"
        ? "تشكيلة الألوان الكاملة"
        : state.lang === "fa"
          ? (fallbackFa || "رنگ‌بندی کامل")
          : (fallbackEn || "all finishes");
    const appFa = p.category === "profile" ? "کمددیواری و کلوزت مدرن" : p.category === "classic" ? "کابینت لوکس و نئوکلاسیک" : "کابینت آشپزخانه و کمددیواری";
    const appEn = p.category === "profile" ? "tall wardrobes and modern cabinetry" : p.category === "classic" ? "luxury neoclassical kitchens" : "modern kitchen cabinets and wardrobes";
    const appAr = p.category === "profile" ? "للدواليب الطويلة وغرف الملابس" : p.category === "classic" ? "للمطابخ الكلاسيكية والفاخرة" : "لخزائن المطبخ والدواليب العصرية";

    if (state.lang === "ar") {
      return `مقبض صارم موديل ${p.code} — ${finishLabel}`;
    }
    if (state.lang === "en") {
      return `SAREM cabinet handle ${p.code} — ${finishLabel}`;
    }
    return `دستگیره صارم مدل ${p.code} — ${finishLabel}`;
  }

  function renderVisualForColor(code, colorKey, eager = false) {
    const p = window.SAREM_PRODUCTS.find((item) => item.code === code);
    const photo = findRealPhoto(code, colorKey);
    if (photo) {
      const alt = buildSeoAltText(p, photo.colorKey, photo.labelFa, photo.labelEn);
      const imgAttrs = eager
        ? 'width="800" height="600" loading="eager" fetchpriority="high" decoding="sync"'
        : 'width="800" height="600" loading="lazy" decoding="async"';
      return `<img src="${assetUrl(photo.src)}" alt="${alt}" class="real-pdf-photo" ${imgAttrs} />`;
    }
    const pendingTitle =
      state.lang === "ar" ? `موديل ${code}` : state.lang === "fa" ? `مدل ${code}` : `Model ${code}`;
    const pendingDesc =
      state.lang === "ar"
        ? "صورة الاستوديو المعتمدة قيد الإضافة"
        : state.lang === "fa"
          ? "تصویر استودیویی در انتظار بارگذاری"
          : "Approved studio photo pending";
    return `
      <div class="brand-pending-vitrine">
        <img src="${assetUrl("assets/brand/sarem-logo-tagline.webp")}" alt="لوگوی گروه صنعتی صارم SAREM - ${pendingTitle}" loading="lazy" decoding="async" />
        <strong>${pendingTitle}</strong>
        <span>${pendingDesc}</span>
      </div>
    `;
  }

  function buildWhatsappUrl(code, colorKey) {
    const phone = window.SAREM_COMPANY.whatsappPrimary;
    let msg;
    if (code) {
      const colorName = getColorLabel(colorKey);
      if (state.lang === "ar") {
        msg = `مرحباً، أود الاستعلام عن أسعار الجملة لمقبض صارم موديل ${code} (${colorName}).`;
      } else if (state.lang === "fa") {
        msg = `سلام وقت بخیر، از سایت گروه صنعتی صارم برای استعلام قیمت دستگیره مدل ${code} (${colorName}) پیام می‌دهم.`;
      } else {
        msg = `Hello SAREM Sales Team, I would like to inquire about wholesale pricing for model ${code} (${colorName}).`;
      }
    } else {
      if (state.lang === "ar") {
        msg = "مرحباً، أود الاستعلام عن أسعار الجملة ومعرفة أقرب وكيل معتمد لمجموعة صارم.";
      } else if (state.lang === "fa") {
        msg = "سلام وقت بخیر، از وب‌سایت گروه صنعتی صارم برای استعلام قیمت عمده و معرفی نمایندگی پیام می‌دهم.";
      } else {
        msg = "Hello SAREM Sales Team, I would like to inquire about wholesale pricing and authorized dealers.";
      }
    }
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }

  function syncSeoMetadata() {
    let pageTitle = document.title;
    let pageDesc = "";
    if (pageType === "home") {
      pageTitle = t("home.pageTitle");
      pageDesc = t("home.metaDesc");
    } else if (pageType === "products") {
      pageTitle = t("catalog.pageTitle");
      pageDesc = t("catalog.metaDesc");
    } else if (pageType === "agents") {
      pageTitle = t("agents.pageTitle");
      pageDesc = t("agents.metaDesc");
    } else if (pageType === "about") {
      pageTitle = t("about.pageTitle");
      pageDesc = t("about.metaDesc");
    } else if (pageType === "contact") {
      pageTitle = t("contact.pageTitle");
      pageDesc = t("contact.metaDesc");
    } else if (pageType === "product-detail" && detailCode) {
      const p = window.SAREM_PRODUCTS.find((item) => item.code === detailCode);
      if (p) {
        const sizesStr = (p.sizes || []).map((s) => formatSizeLabel(s)).join(", ");
        const colorsStr = (p.colors || []).map((ck) => getColorLabel(ck)).join(", ");
        const pNameAr = (p.name && (p.name.ar || p.name.fa || p.name.en)) || p.code;
        const pNameFa = (p.name && (p.name.fa || p.name.en)) || p.code;
        const pNameEn = (p.name && (p.name.en || p.name.fa)) || p.code;
        if (state.lang === "ar") {
          pageTitle = `مقبض صارم موديل ${p.code} | ${pNameAr} — مصنع بالجملة والتصدير`;
          pageDesc = `المواصفات الفنية والمقاسات (${sizesStr}) بسبيكة الزاماك الثقيلة وطلاء PVD التصديري وألوان (${colorsStr}) لموديل ${p.code} من مصنع مقابض صارم (dastgire-sarem.ir).`;
        } else if (state.lang === "fa") {
          pageTitle = `دستگیره صارم مدل ${p.code} | ${pNameFa} — خرید عمده و صادراتی`;
          pageDesc = `مشخصات فنی و سایز پیچ تا پیچ دستگیره صارم مدل ${p.code} (${sizesStr}) با آلیاژ زاماک سنگین و کیفیت آبکاری PVD صادرکننده در ${(p.colors || []).length} رنگ (${colorsStr}) — dastgire-sarem.ir.`;
        } else {
          pageTitle = `SAREM Cabinet Handle ${p.code} | ${pNameEn} — Wholesale & Export Manufacturer`;
          pageDesc = `Premium cabinet handles manufacturer specs for SAREM ${p.code} (${sizesStr}), heavy-duty Zamak/aluminum alloy and export PVD plating (${colorsStr}) — dastgire-sarem.ir.`;
        }
      }
    }

    document.title = pageTitle;
    const setMeta = (sel, val) => {
      const el = document.querySelector(sel);
      if (el && typeof val === "string" && val.length > 0) el.setAttribute("content", val);
    };
    const pathRel = pageType === "home"
      ? "/"
      : pageType === "products"
        ? "/products/"
        : pageType === "agents"
          ? "/agents/"
          : pageType === "about"
            ? "/about/"
            : pageType === "contact"
              ? "/contact/"
              : `/products/${detailCode.toLowerCase()}/`;
    const canonicalBase = `https://dastgire-sarem.ir${pathRel}`;
    const canonicalUrl = state.lang === "fa" ? canonicalBase : `${canonicalBase}?lang=${state.lang}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute("href", canonicalUrl);

    setMeta('meta[name="description"]', pageDesc);
    setMeta('meta[property="og:url"]', canonicalUrl);
    setMeta('meta[property="og:title"]', pageTitle);
    setMeta('meta[property="og:description"]', pageDesc);
    setMeta('meta[name="twitter:title"]', pageTitle);
    setMeta('meta[name="twitter:description"]', pageDesc);
    const localeMap = { fa: "fa_IR", en: "en_US", ar: "ar_AE" };
    setMeta('meta[property="og:locale"]', localeMap[state.lang] || "fa_IR");
  }

  function setLangMenuOpen(isOpen) {
    const dropdown = document.getElementById("langToggle");
    const trigger = document.getElementById("langTriggerBtn");
    const menu = document.getElementById("langMenu");
    if (!dropdown || !trigger || !menu) return;
    menu.classList.toggle("hidden", !isOpen);
    dropdown.classList.toggle("is-open", isOpen);
    trigger.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === "en" ? "ltr" : "rtl";

    syncSeoMetadata();

    const triggerLabel = document.getElementById("langTriggerLabel");
    if (triggerLabel) {
      const shortMap = { fa: "FA", en: "EN", ar: "AR" };
      triggerLabel.textContent = shortMap[state.lang] || "FA";
    }

    document.querySelectorAll(".lang-option").forEach((opt) => {
      const active = opt.dataset.lang === state.lang;
      opt.classList.toggle("active", active);
      opt.setAttribute("aria-selected", active ? "true" : "false");
    });

    document.querySelectorAll(".topbar-lang-btn, .lang-pill").forEach((el) => {
      const active = el.dataset.lang === state.lang;
      el.classList.toggle("active", active);
      el.setAttribute("aria-pressed", active ? "true" : "false");
    });

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      const val = t(key);
      if (typeof val === "string") {
        if (/0\d{9,10}/.test(val)) {
          el.innerHTML = val.replace(/(0\d{9,10})/g, '<bdi dir="ltr">$1</bdi>');
        } else {
          el.textContent = val;
        }
      }
    });

    const searchInput = document.getElementById("catalogSearch");
    if (searchInput) {
      searchInput.placeholder = t("catalog.searchPlaceholder");
    }

    const inquiryHeaderBtn = document.getElementById("openGlobalInquiryBtn");
    if (inquiryHeaderBtn) {
      inquiryHeaderBtn.setAttribute("aria-label", t("nav.inquiryBtn"));
    }

    if (pageType === "home") renderHomePage();
    if (pageType === "products") renderProductsPage();
    if (pageType === "product-detail") renderProductDetailPage();
    if (pageType === "agents") renderAgentsPage();
    if (pageType === "about") renderAboutPage();
    if (pageType === "contact") renderContactPage();
    syncMobileMenuContent();
  }

  function localizedText(obj, fallback = "") {
    if (!obj) return fallback;
    if (typeof obj === "string") return obj;
    return obj[state.lang] || obj.fa || obj.en || obj.ar || fallback;
  }

  function renderProductCardHtml(p) {
    const pColors = Array.isArray(p.colors) && p.colors.length > 0 ? p.colors : ["Golden"];
    const pSizes = Array.isArray(p.sizes) ? p.sizes : [];
    const activeColor = state.cardColors[p.code] !== undefined ? state.cardColors[p.code] : pColors[0];
    const photos = getPhotosForProduct(p.code);
    const badgeLabel =
      photos.length > 0
        ? state.lang === "ar"
          ? `${photos.length} صور حقيقية`
          : state.lang === "fa"
            ? `${photos.length} عکس واقعی`
            : `${photos.length} real photos`
        : state.lang === "ar"
          ? `${pColors.length} ألوان`
          : state.lang === "fa"
            ? `${pColors.length} رنگ`
            : `${pColors.length} ${pColors.length === 1 ? "finish" : "finishes"}`;
    const href = productPageUrl(p.code);

    const swatchesHtml = pColors
      .filter((colorKey) => window.SAREM_COLORS && window.SAREM_COLORS[colorKey])
      .map((colorKey) => {
        const c = window.SAREM_COLORS[colorKey];
        const isActive = colorKey === activeColor ? "active" : "";
        return `
          <button
            type="button"
            class="swatch-btn ${isActive}"
            style="background: ${c.swatch};"
            title="${getColorLabel(colorKey)}"
            aria-label="${p.code} ${getColorLabel(colorKey)}"
            data-card-code="${p.code}"
            data-swatch-color="${colorKey}"
          ></button>
        `;
      })
      .join("");

    const sizesHtml = pSizes.map((s) => `<span class="size-pill" dir="auto">${formatSizeLabel(s)}</span>`).join("");

    return `
      <article class="product-card" id="product-${p.code}" data-code="${p.code}">
        <a href="${href}" class="card-stage">
          <div class="card-stage-top">
            <span class="card-code">CODE ${p.code}</span>
            <span class="card-photo-count">${badgeLabel}</span>
          </div>
          <div class="card-img-box" id="card-svg-box-${p.code}">
            ${renderVisualForColor(p.code, activeColor)}
          </div>
        </a>

        <div class="card-body">
          <div>
            <span class="card-tag">${localizedText(p.shortTag, p.code)}</span>
            <h3 class="card-title"><a href="${href}">${localizedText(p.name, p.code)}</a></h3>
            <p class="card-desc">${localizedText(p.desc, "")}</p>
          </div>

          <div class="card-swatches-row">
            <div class="card-swatch-header">
              <span>${t("catalog.colorsLabel")}</span>
              <span class="card-active-color" id="color-label-${p.code}">${getColorLabel(activeColor)}</span>
            </div>
            <div class="card-swatches">
              ${swatchesHtml}
            </div>
          </div>

          <div class="card-sizes">
            ${sizesHtml}
          </div>

          <div class="card-actions">
            <a href="${href}" class="btn-card">
              ${t("catalog.viewDetails")}
            </a>
            <button type="button" class="btn-card btn-card--gold" data-open-inquiry="${p.code}">
              ${t("catalog.inquiryAction")}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function getVisibleProducts() {
    return (window.SAREM_PRODUCTS || []).filter((p) => p.visible !== false);
  }

  function renderHomePage() {
    renderHeroShowcase();

    const visibleProducts = getVisibleProducts();
    const catsGrid = document.getElementById("homeCatsGrid");
    if (catsGrid) {
      const cats = window.SAREM_I18N[state.lang].catalog.categories;
      catsGrid.innerHTML = Object.keys(cats)
        .map((key) => {
          const count = visibleProducts.filter((p) => p.category === key).length;
          const countTxt =
            state.lang === "ar"
              ? `${count} موديلاً`
              : state.lang === "fa"
                ? `${count} مدل تولیدی`
                : `${count} ${count === 1 ? "model" : "models"}`;
          return `
            <a href="products/?cat=${key}" class="home-cat-card">
              <strong>${cats[key]}</strong>
              <span>${countTxt}</span>
            </a>
          `;
        })
        .join("");
    }

    const featuredGrid = document.getElementById("homeFeaturedGrid");
    if (featuredGrid) {
      const order = Array.isArray(window.SAREM_FEATURED_CODES)
        ? window.SAREM_FEATURED_CODES
        : ["S401", "S501", "S901", "S704", "S1001", "S1002"];
      const flagged = visibleProducts.filter((p) => p.featured === true);
      let featured = [];
      if (flagged.length > 0) {
        const orderSet = new Set(order);
        const ordered = order.map((c) => flagged.find((p) => p.code === c)).filter(Boolean);
        const extra = flagged.filter((p) => !orderSet.has(p.code));
        featured = [...ordered, ...extra];
      } else {
        featured = order.map((c) => visibleProducts.find((p) => p.code === c)).filter(Boolean);
        if (featured.length === 0) featured = visibleProducts.slice(0, 6);
      }
      featuredGrid.innerHTML = featured.map(renderProductCardHtml).join("");
    }

    const totalCount = visibleProducts.length;
    const totalFa = totalCount.toLocaleString("fa-IR");
    const uniqueColors = new Set();
    visibleProducts.forEach((p) => (p.colors || []).forEach((c) => uniqueColors.add(c)));
    const totalColors = uniqueColors.size;
    const totalColorsFa = totalColors.toLocaleString("fa-IR");

    const statModelsEl = document.querySelector('[data-i18n="home.statModels"]');
    if (statModelsEl) statModelsEl.textContent = state.lang === "en" ? String(totalCount) : totalFa;
    const statColorsEl = document.querySelector('[data-i18n="home.statColors"]');
    if (statColorsEl) statColorsEl.textContent = state.lang === "en" ? String(totalColors) : totalColorsFa;
    const ctaCatalogEl = document.querySelector('[data-i18n="home.ctaCatalog"]');
    if (ctaCatalogEl) {
      ctaCatalogEl.textContent =
        state.lang === "en"
          ? `Browse All ${totalCount} Products`
          : state.lang === "ar"
            ? `استعراض أرشيف ${totalCount} موديلاً`
            : `مشاهده آرشیو ${totalFa} محصول`;
    }
    const viewAllEl = document.querySelector('[data-i18n="home.viewAllProducts"]');
    if (viewAllEl) {
      viewAllEl.textContent =
        state.lang === "en"
          ? `View All ${totalCount} SAREM Models`
          : state.lang === "ar"
            ? `استعراض جميع الـ ${totalCount} موديلاً`
            : `مشاهده همه ${totalFa} محصول صارم`;
    }

    renderFaqList();
  }

  function renderHeroShowcase() {
    const svgBox = document.getElementById("heroSvgStage");
    const capEl = document.getElementById("heroShowcaseCaption");
    const swatchesEl = document.getElementById("heroSwatchesRow");
    const tabsEl = document.getElementById("heroModelTabs");
    if (!svgBox || !capEl) return;

    const visibleProducts = getVisibleProducts();
    if (!Array.isArray(state.heroModels) || state.heroModels.length === 0) {
      const shuffled = visibleProducts.slice();
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      state.heroModels = shuffled.slice(0, 6).map((item) => item.code);
    }
    if (!state.heroModel || !visibleProducts.some((item) => item.code === state.heroModel)) {
      state.heroModel = state.heroModels[0] || (visibleProducts[0] && visibleProducts[0].code) || null;
      state.heroColor = null;
    }

    const p = visibleProducts.find((item) => item.code === state.heroModel) || visibleProducts[0] || window.SAREM_PRODUCTS[0];
    if (!p) return;
    const photos = getPhotosForProduct(p.code);
    if (state.heroColor && photos.length > 0 && !photos.some((ph) => ph.colorKey === state.heroColor)) {
      state.heroColor = null;
    }

    svgBox.innerHTML = renderVisualForColor(p.code, state.heroColor, true);
    capEl.textContent = `${p.name[state.lang]} — ${getColorLabel(state.heroColor)}`;

    if (tabsEl && state.heroModels.length > 0) {
      tabsEl.innerHTML = state.heroModels
        .map((code) => `<button type="button" class="model-tab ${code === p.code ? "active" : ""}" data-model="${code}">${code}</button>`)
        .join("");
    }

    if (swatchesEl) {
      const photoKeys = photos
        .map((ph) => ph.colorKey)
        .filter((k) => k && window.SAREM_COLORS[k]);
      const rawKeys = photoKeys.length > 0 ? photoKeys : p.colors;
      const swatchKeys = [...new Set(rawKeys)].filter((k) => k && window.SAREM_COLORS[k]);
      swatchesEl.innerHTML = swatchKeys
        .map((colorKey) => {
          const c = window.SAREM_COLORS[colorKey];
          const active = colorKey === state.heroColor ? "active" : "";
          return `
            <button type="button" class="modal-color-pill ${active}" data-hero-color="${colorKey}">
              <span class="swatch-dot" style="background: ${c.swatch};"></span>
              <span>${getColorLabel(colorKey)}</span>
            </button>
          `;
        })
        .join("");
    }
  }

  function renderProductsPage() {
    renderCategoryTabs();
    renderCatalogGrid();
  }

  function renderCategoryTabs() {
    const tabsEl = document.getElementById("categoryTabs");
    if (!tabsEl) return;
    const visibleProducts = getVisibleProducts();
    const cats = window.SAREM_I18N[state.lang].catalog.categories;
    const allItems = [
      { key: "all", label: t("catalog.allCategories"), count: visibleProducts.length },
      ...Object.keys(cats).map((key) => ({
        key,
        label: cats[key],
        count: visibleProducts.filter((p) => p.category === key).length
      }))
    ];

    tabsEl.innerHTML = allItems
      .map(
        (cat) => `
        <button type="button" class="cat-tab ${state.activeCategory === cat.key ? "active" : ""}" data-category="${cat.key}" role="tab">
          <span>${cat.label}</span>
          <span class="cat-count">(${cat.count})</span>
        </button>
      `
      )
      .join("");
  }

  function renderCatalogGrid() {
    const grid = document.getElementById("productsGrid");
    if (!grid) return;
    const emptyState = document.getElementById("emptyState");
    const countNum = document.getElementById("resultsCountNum");

    const q = state.searchQuery.trim().toLowerCase();
    const list = getVisibleProducts().filter((p) => {
      if (state.activeCategory !== "all" && p.category !== state.activeCategory) return false;
      if (q) {
        const hay = [
          p.code,
          p.name.fa,
          p.name.en,
          p.name.ar,
          p.shortTag.fa,
          p.shortTag.en,
          p.shortTag.ar,
          p.desc.fa,
          p.desc.en,
          p.desc.ar,
          ...p.sizes,
          ...p.colors
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (countNum) countNum.textContent = list.length;

    if (list.length === 0) {
      grid.innerHTML = "";
      if (emptyState) emptyState.classList.remove("hidden");
      return;
    }

    if (emptyState) emptyState.classList.add("hidden");
    grid.innerHTML = list.map(renderProductCardHtml).join("");
  }

  function renderProductDetailPage() {
    const p = window.SAREM_PRODUCTS.find((item) => item.code === detailCode);
    if (!p) return;

    if (p.visible === false) {
      const gridWrap = document.querySelector(".product-detail-grid");
      if (gridWrap) {
        const msg =
          state.lang === "en"
            ? "This product is currently being finalized and is temporarily hidden."
            : state.lang === "ar"
              ? "هذا المنتج قيد الإعداد حالياً ومخفي مؤقتاً."
              : "این محصول در حال تکمیل است و در حال حاضر در سایت نمایش داده نمی‌شود.";
        const backLabel = state.lang === "en" ? "Back to Catalog" : state.lang === "ar" ? "العودة للمنتجات" : "بازگشت به کاتالوگ محصولات";
        gridWrap.innerHTML = `<div class="page-hero-card" style="grid-column:1/-1; text-align:center; padding:3rem 1.5rem;"><h1>${p.code}</h1><p>${msg}</p><a href="../" class="btn btn-gold" style="margin-top:1rem;">${backLabel}</a></div>`;
      }
      return;
    }

    const bcHome = document.getElementById("bcHome");
    const bcProducts = document.getElementById("bcProducts");
    const bcCurrent = document.getElementById("bcCurrent");
    if (bcHome) bcHome.textContent = t("productDetail.breadcrumbHome");
    if (bcProducts) bcProducts.textContent = t("productDetail.breadcrumbProducts");
    if (bcCurrent) bcCurrent.textContent = `${p.code} — ${localizedText(p.shortTag, p.code)}`;

    const mainStage = document.getElementById("detailMainSvg");
    const captionEl = document.getElementById("detailActiveCaption");
    if (mainStage) {
      mainStage.innerHTML = renderVisualForColor(p.code, state.detailColor, true);
    }
    if (captionEl) {
      captionEl.textContent = getColorLabel(state.detailColor);
    }

    // Gallery Grid: show ONLY real approved photos for this product (zero graphic handle illustrations)
    const galleryGrid = document.getElementById("detailGalleryGrid");
    const photos = getPhotosForProduct(p.code);
    if (galleryGrid) {
      if (photos.length > 0) {
        galleryGrid.innerHTML = photos
          .map((ph) => {
            const activeClass = ph.colorKey === state.detailColor ? "active" : "";
            const cap = ph.colorKey
              ? getColorLabel(ph.colorKey)
              : state.lang === "ar"
                ? "عرض المجموعة الكاملة"
                : state.lang === "fa"
                  ? ph.labelFa
                  : ph.labelEn;
            const altTxt = buildSeoAltText(p, ph.colorKey, ph.labelFa, ph.labelEn);
            return `
              <button type="button" class="gallery-thumb-card ${activeClass}" data-detail-color="${ph.colorKey}">
                <div class="gallery-thumb-svg">
                  <img src="${assetUrl(ph.src)}" alt="${altTxt}" class="real-pdf-photo" width="800" height="600" loading="lazy" decoding="async" />
                </div>
                <span class="gallery-thumb-caption">${cap}</span>
              </button>
            `;
          })
          .join("");
      } else {
        const noPhotoMsg =
          state.lang === "ar"
            ? "ستُضاف صور الاستوديو المعتمدة لهذا الموديل قريباً. تواصل مع قسم المبيعات للحصول على ورقة الكتالوج الرسمية."
            : state.lang === "fa"
              ? "تصاویر واقعی این مدل پس از تأیید نهایی شرکت در این بخش قرار می‌گیرند. برای دریافت تصویر کاتالوگ از واحد فروش استعلام بگیرید."
              : "Approved studio photos for this model will be added here soon. Contact our sales team for the official catalog sheet.";
        galleryGrid.innerHTML = `<p style="margin:0; font-size:0.86rem; color:var(--text-secondary); grid-column:1/-1;">${noPhotoMsg}</p>`;
      }
    }

    const catPill = document.getElementById("detailCategoryPill");
    const titleEl = document.getElementById("detailTitle");
    const descEl = document.getElementById("detailDesc");
    if (catPill) catPill.textContent = t(`catalog.categories.${p.category}`);
    if (titleEl) titleEl.textContent = localizedText(p.name, p.code);
    if (descEl) descEl.textContent = localizedText(p.desc, "");

    const specCatVal = document.getElementById("specCategoryVal");
    const specSizesVal = document.getElementById("specSizesVal");
    const specMatVal = document.getElementById("specMaterialVal");
    const specColorsVal = document.getElementById("specColorsCountVal");
    if (specCatVal) specCatVal.textContent = t(`catalog.categories.${p.category}`);
    if (specSizesVal) {
      const sep = state.lang === "en" ? ", " : " ، ";
      specSizesVal.innerHTML = p.sizes
        .map((s) => `<bdi dir="auto" class="spec-size-token">${formatSizeLabel(s)}</bdi>`)
        .join(sep);
    }
    if (specMatVal) specMatVal.textContent = t(`catalog.materials.${p.material}`);
    if (specColorsVal) {
      specColorsVal.textContent =
        state.lang === "ar"
          ? `${p.colors.length} لوناً رسمياً`
          : state.lang === "fa"
            ? `${p.colors.length} رنگ رسمی`
            : `${p.colors.length} official finishes`;
    }

    const colorsWrap = document.getElementById("detailColorsGrid");
    if (colorsWrap) {
      colorsWrap.innerHTML = (p.colors || [])
        .filter((colorKey) => window.SAREM_COLORS && window.SAREM_COLORS[colorKey])
        .map((colorKey) => {
          const c = window.SAREM_COLORS[colorKey];
          const active = colorKey === state.detailColor ? "active" : "";
          return `
            <button type="button" class="modal-color-pill ${active}" data-detail-color="${colorKey}">
              <span class="swatch-dot" style="background: ${c.swatch};"></span>
              <span>${getColorLabel(colorKey)}</span>
            </button>
          `;
        })
        .join("");
    }

    const waBtn = document.getElementById("detailWhatsappBtn");
    if (waBtn) waBtn.href = buildWhatsappUrl(p.code, state.detailColor);

    const techBlock = document.getElementById("productTechSeoBlock");
    if (techBlock) {
      const alloyTitle =
        p.material === "aluminum"
          ? t("productDetail.techSeo.h3AlloyAlum")
          : p.material === "zamak_stone"
            ? t("productDetail.techSeo.h3AlloyStone")
            : t("productDetail.techSeo.h3AlloyZamak");
      const alloyDesc =
        p.material === "aluminum"
          ? t("productDetail.techSeo.alloyAlumDesc")
          : p.material === "zamak_stone"
            ? t("productDetail.techSeo.alloyStoneDesc")
            : t("productDetail.techSeo.alloyZamakDesc");
      techBlock.innerHTML = `
        <div class="tech-seo-item">
          <h3>${alloyTitle}</h3>
          <p>${alloyDesc}</p>
        </div>
        <div class="tech-seo-item">
          <h3>${t("productDetail.techSeo.h3Plating")}</h3>
          <p>${t("productDetail.techSeo.platingDesc")}</p>
        </div>
      `;
    }

    const relatedGrid = document.getElementById("relatedProductsGrid");
    if (relatedGrid) {
      const related = getVisibleProducts().filter((item) => item.category === p.category && item.code !== p.code).slice(0, 3);
      relatedGrid.innerHTML = related.map(renderProductCardHtml).join("");
    }
  }

  function renderAgentsPage() {
    const cardsGrid = document.getElementById("dealersCardsGrid");
    if (!cardsGrid) return;
    const faCards = [
      {
        badge: "دفتر مرکزی پخش و هماهنگی",
        title: "دفتر مرکزی فروش صارم — تهران",
        address: "تهران، بزرگراه جلال آل‌احمد، محدوده شهرک آزمایش",
        managers: "دپارتمان فروش: اسماعیلی (09121134673) | شبکه نمایندگی‌ها: اکبری (09121200508)",
        note: "معرفی نزدیک‌ترین نمایندگی فعال در استان شما، ثبت سفارش عمده همکاران و هماهنگی ارسال بار به سراسر کشور."
      },
      {
        badge: "شبکه نمایندگی‌های استانی",
        title: "عاملان پخش و نمایندگی‌های مجاز (از جمله صارم یراق)",
        address: "پوشش سراسری در تهران و مراکز استان‌های ایران",
        managers: "تأمین ویژه بنکداران، فروشندگان یراق‌آلات و کارگاه‌های کابینت‌سازی",
        note: "برای دریافت آدرس و شماره تماس دقیق نمایندگی رسمی صارم در شهر یا استان خود، از طریق تماس، واتساپ یا تلگرام با واحد فروش در ارتباط باشید."
      },
      {
        badge: "همکاری و اعطای نمایندگی",
        title: "درخواست اخذ نمایندگی فروش صارم",
        address: "ویژه پخش‌کنندگان معتبر یراق‌آلات کابینت در سراسر کشور",
        managers: "شرایط همکاری عمده و تأمین مستمر سبد کامل ۳۹ مدل صارم",
        note: "مجموعه‌های فعال در زمینه توزیع یراق‌آلات دکوراسیون می‌توانند جهت بررسی شرایط اخذ نمایندگی با دپارتمان فروش تماس بگیرند."
      }
    ];
    const enCards = [
      {
        badge: "Central Distribution Hub",
        title: "SAREM Central Sales Office — Tehran",
        address: "Jalal Al-Ahmad Hwy, Shahrak-e Azmayesh, Tehran",
        managers: "Sales Dept: Esmaeili (09121134673) | Dealers Network: Akbari (09121200508)",
        note: "Locate your nearest provincial dealer, coordinate bulk orders, and arrange nationwide freight dispatch."
      },
      {
        badge: "Provincial Dealers",
        title: "Authorized Distributors (Including Sarem Yaragh)",
        address: "Serving Tehran and major provinces across Iran",
        managers: "Dedicated supply for hardware wholesalers and cabinetry workshops",
        note: "Contact our sales department via Phone, WhatsApp, or Telegram to receive exact local dealer contact details."
      },
      {
        badge: "Dealer Partnership",
        title: "Apply for Authorized Dealership",
        address: "Open to established cabinet hardware distributors nationwide",
        managers: "Full 31-model product line support & wholesale terms",
        note: "Established hardware distributors interested in representing SAREM in their province can reach out directly."
      }
    ];
    const arCards = [
      {
        badge: "المركز الرئيسي للمبيعات والتوزيع",
        title: "المكتب الرئيسي لمبيعات صارم — طهران",
        address: "طهران، طريق جلال آل أحمد السريع، منطقة شهرك آزمايش",
        managers: "قسم المبيعات: إسماعيلي (09121134673) | شبكة الوكلاء: أكبري (09121200508)",
        note: "توجيهكم إلى أقرب وكيل معتمد، تنسيق طلبات الجملة، وترتيب الشحن لجميع المناطق."
      },
      {
        badge: "شبكة الوكلاء في المحافظات",
        title: "الموزعون والوكلاء المعتمدون (بما في ذلك صارم يراق)",
        address: "تغطية شاملة في طهران وعواصم المحافظات",
        managers: "توريد متخصص لتجار الجملة وورش الخزائن والمطابخ",
        note: "للحصول على عنوان ورقم أقرب وكيل رسمي في مدينتكم تواصلوا مباشرة عبر الهاتف أو واتساب أو تيليجرام."
      },
      {
        badge: "شراكة الوكالة المعتمدة",
        title: "طلب اعتماد وكالة مبيعات صارم",
        address: "متاح للموزعين المعتمدين لإكسسوارات الخزائن",
        managers: "دعم كامل لمجموعة الـ ٣٩ موديلاً بشروط الجملة",
        note: "يمكن لشركات التوزيع المتخصصة التواصل مع قسم المبيعات لمناقشة شروط الوكالة."
      }
    ];
    const esc = (s) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const jsonAgents = window.SAREM_AGENTS;
    const list =
      jsonAgents && Array.isArray(jsonAgents.dealers)
        ? jsonAgents.dealers
            .filter((d) => d.visible !== false)
            .map((d) => ({
              badge: localizedText(d.badge, ""),
              title: localizedText(d.title, ""),
              address: localizedText(d.address, ""),
              managers: localizedText(d.managers, ""),
              note: localizedText(d.note, "")
            }))
        : state.lang === "ar"
          ? arCards
          : state.lang === "fa"
            ? faCards
            : enCards;
    cardsGrid.innerHTML = list
      .map(
        (c) => `
        <article class="dealer-card">
          ${c.badge ? `<span class="dealer-badge">${esc(c.badge)}</span>` : ""}
          <h3>${esc(c.title)}</h3>
          ${c.address ? `<p class="dealer-address">${esc(c.address)}</p>` : ""}
          ${c.managers ? `<p class="dealer-managers">${esc(c.managers)}</p>` : ""}
          ${c.note ? `<p class="dealer-note">${esc(c.note)}</p>` : ""}
        </article>
      `
      )
      .join("");

    const provincesGrid = document.querySelector("#provincesCoverage .provinces-grid");
    const provinces =
      jsonAgents && Array.isArray(jsonAgents.provinces)
        ? jsonAgents.provinces
            .filter((pr) => pr.visible !== false)
            .map((pr) => ({
              name: localizedText(pr.name, ""),
              cities: localizedText(pr.cities, "")
            }))
        : t("agents.provinces");
    if (provincesGrid && Array.isArray(provinces)) {
      provincesGrid.innerHTML = provinces
        .map(
          (pr) => `
          <div class="province-card">
            <strong>${esc(pr.name)}</strong>
            <span>${esc(pr.cities)}</span>
          </div>
        `
        )
        .join("");
    }
  }

  function renderAboutPage() {
    const pillarsGrid = document.getElementById("pillarsGrid");
    if (pillarsGrid) {
      pillarsGrid.innerHTML = window.SAREM_I18N[state.lang].about.pillars
        .map(
          (item) => `
          <article class="pillar-card">
            <span class="pillar-num gold-gradient-text">${item.num}</span>
            <h3>${item.title}</h3>
            <p>${item.text}</p>
          </article>
        `
        )
        .join("");
    }

    const craftGrid = document.getElementById("craftGrid");
    if (craftGrid) {
      craftGrid.innerHTML = window.SAREM_I18N[state.lang].about.craftCards
        .map(
          (c) => `
          <article class="craft-card">
            <span class="craft-badge">${c.badge}</span>
            <h3>${c.title}</h3>
            <p>${c.text}</p>
          </article>
        `
        )
        .join("");
    }

    const strip = document.getElementById("paletteStrip");
    if (strip) {
      strip.innerHTML = Object.keys(window.SAREM_COLORS)
        .map((key) => {
          const c = window.SAREM_COLORS[key];
          return `
            <div class="palette-chip">
              <span class="palette-chip-swatch" style="background: ${c.swatch};"></span>
              <span class="palette-chip-name">${c[state.lang]}</span>
            </div>
          `;
        })
        .join("");
    }
  }

  function renderContactPage() {
    const info = window.SAREM_COMPANY;
    const fac = document.getElementById("factoryAddressText");
    const off = document.getElementById("officeAddressText");
    if (fac) fac.textContent = info.factory[state.lang];
    if (off) off.textContent = info.office[state.lang];

    const phonesList = document.getElementById("phonesList");
    if (phonesList) {
      phonesList.innerHTML = info.salesContacts
        .map((c) => {
          const lbl = state.lang === "ar" ? c.labelAr : state.lang === "fa" ? c.labelFa : c.labelEn;
          const disp = state.lang === "ar" ? c.displayAr : state.lang === "fa" ? c.displayFa : c.displayEn;
          return `
          <a href="tel:${c.number}" class="phone-box" aria-label="${lbl} ${c.number}">
            <span class="phone-box-head">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>${lbl}</span>
            </span>
            <strong>${disp}</strong>
          </a>
        `;
        })
        .join("");
    }

    renderFaqList();
  }

  function renderFaqList() {
    const list = document.getElementById("faqList");
    if (!list) return;
    const items = window.SAREM_I18N[state.lang].faq.items;
    list.innerHTML = items
      .map(
        (item, idx) => `
        <details class="faq-item" ${idx === 0 ? "open" : ""}>
          <summary>${item.q}</summary>
          <p>${item.a}</p>
        </details>
      `
      )
      .join("");
  }

  function setMobileNavOpen(isOpen) {
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    const mobileNav = document.getElementById("mobileNav");
    if (!mobileMenuBtn || !mobileNav) return;
    mobileNav.hidden = !isOpen;
    mobileNav.setAttribute("aria-hidden", isOpen ? "false" : "true");
    mobileNav.classList.toggle("open", isOpen);
    mobileMenuBtn.classList.toggle("is-open", isOpen);
    mobileMenuBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function syncMobileMenuContent() {
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    const mobileNav = document.getElementById("mobileNav");
    if (!mobileNav) return;

    if (mobileMenuBtn) {
      const menuAria =
        state.lang === "ar"
          ? "فتح وإغلاق القائمة"
          : state.lang === "fa"
            ? "باز و بسته کردن منو"
            : "Toggle navigation menu";
      mobileMenuBtn.setAttribute("aria-label", menuAria);
    }

    const activeKeyMap = {
      home: "nav.home",
      products: "nav.products",
      "product-detail": "nav.products",
      agents: "nav.agents",
      about: "nav.about",
      contact: "nav.contact"
    };
    const activeI18n = activeKeyMap[pageType] || "nav.home";
    mobileNav.querySelectorAll(".mobile-nav-link").forEach((link) => {
      link.classList.toggle("active", link.getAttribute("data-i18n") === activeI18n);
    });

    let footerBox = mobileNav.querySelector(".mobile-nav-footer");
    if (!footerBox) {
      footerBox = document.createElement("div");
      footerBox.className = "mobile-nav-footer";
      mobileNav.appendChild(footerBox);
    }

    const inquiryLabel = t("nav.inquiryBtn");
    footerBox.innerHTML = `
      <button type="button" class="btn btn-gold mobile-nav-inquiry" id="mobileNavInquiryBtn">
        ${inquiryLabel}
      </button>
      <div class="mobile-nav-socials">
        <a href="${buildWhatsappUrl(detailCode || null, state.detailColor)}" target="_blank" rel="noopener noreferrer" class="mobile-social-chip mobile-social-chip--wa" aria-label="WhatsApp 09121200508">
          <svg class="icon-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm5.8 14.07c-.24.68-1.41 1.31-1.95 1.39-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.19-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1-2.41.26-.29.57-.36.76-.36.19 0 .38 0 .55.01.18.01.41-.07.65.49.24.58.82 2 .89 2.14.07.14.12.31.02.5-.1.19-.15.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.12.59.17.29.75 1.24 1.61 2 1.11.99 2.04 1.3 2.33 1.44.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.69-.17 1.37z" /></svg>
          <span dir="ltr">09121200508</span>
        </a>
        <a href="https://t.me/dastgire_sarem" target="_blank" rel="noopener noreferrer" class="mobile-social-chip" aria-label="Telegram t.me/dastgire_sarem">
          <svg class="icon-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.93 3.29a1.15 1.15 0 0 0-1.18-.17L2.68 10.6a1.1 1.1 0 0 0 .06 2.07l4.64 1.54 1.77 5.57a1.1 1.1 0 0 0 1.83.46l2.58-2.46 4.74 3.49a1.14 1.14 0 0 0 1.79-.68l2.24-16.1a1.14 1.14 0 0 0-.4-1.2zm-4.18 3.63-7.63 6.89-.3 3.22-1.19-3.73 9.12-6.38z" /></svg>
          <span dir="ltr">t.me/dastgire_sarem</span>
        </a>
      </div>
    `;
  }

  function openInquiryModal(code = null) {
    setMobileNavOpen(false);
    trackEvent("open_price_modal", { product_code: code || detailCode || "" });
    const modal = document.getElementById("inquiryModal");
    if (!modal) return;
    const p = code ? window.SAREM_PRODUCTS.find((item) => item.code === code) : null;
    const colorKey = p ? state.cardColors[p.code] || p.colors[0] : null;
    const waLink = document.getElementById("globalWhatsappLink");
    if (waLink) waLink.href = buildWhatsappUrl(code, colorKey);
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    modal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeInquiryModal() {
    const modal = document.getElementById("inquiryModal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function bindEvents() {
    const langContainer = document.getElementById("langToggle");
    const langTrigger = document.getElementById("langTriggerBtn");
    const langMenu = document.getElementById("langMenu");
    if (langContainer) {
      if (langTrigger && langMenu) {
        langTrigger.addEventListener("click", (e) => {
          e.stopPropagation();
          const willOpen = langMenu.classList.contains("hidden");
          setMobileNavOpen(false);
          setLangMenuOpen(willOpen);
        });
        langMenu.addEventListener("click", (e) => {
          const opt = e.target.closest(".lang-option[data-lang]");
          if (!opt) return;
          const nextLang = opt.dataset.lang;
          setLangMenuOpen(false);
          if (["fa", "en", "ar"].includes(nextLang) && nextLang !== state.lang) {
            state.lang = nextLang;
            localStorage.setItem(STORAGE_LANG, state.lang);
            applyLanguage();
          }
        });
        document.addEventListener("click", (e) => {
          if (!langMenu.classList.contains("hidden") && !e.target.closest("#langToggle")) {
            setLangMenuOpen(false);
          }
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && !langMenu.classList.contains("hidden")) {
            setLangMenuOpen(false);
          }
        });
      } else {
        langContainer.addEventListener("click", (e) => {
          const btn = e.target.closest(".topbar-lang-btn[data-lang], .lang-pill[data-lang]");
          if (btn) e.preventDefault();
          let nextLang;
          if (btn && ["fa", "en", "ar"].includes(btn.dataset.lang)) {
            nextLang = btn.dataset.lang;
          } else {
            const order = ["fa", "en", "ar"];
            nextLang = order[(order.indexOf(state.lang) + 1) % order.length];
          }
          if (nextLang !== state.lang) {
            state.lang = nextLang;
            localStorage.setItem(STORAGE_LANG, state.lang);
            applyLanguage();
          }
          langContainer.querySelectorAll(".topbar-lang-btn[data-lang]").forEach((el) => {
            const isAct = el.dataset.lang === state.lang;
            el.classList.toggle("active", isAct);
            if (isAct) el.setAttribute("aria-current", "page");
            else el.removeAttribute("aria-current");
          });
        });
      }
    }

    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    const mobileNav = document.getElementById("mobileNav");
    if (mobileMenuBtn && mobileNav) {
      mobileMenuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !mobileNav.classList.contains("open");
        setMobileNavOpen(willOpen);
      });
      mobileNav.addEventListener("click", (e) => {
        if (e.target.closest(".mobile-nav-link")) {
          setMobileNavOpen(false);
          return;
        }
        if (e.target.closest("#mobileNavInquiryBtn")) {
          openInquiryModal(detailCode || null);
        }
      });
      document.addEventListener("click", (e) => {
        if (mobileNav.classList.contains("open") && !e.target.closest("#siteHeader")) {
          setMobileNavOpen(false);
        }
      });
      window.addEventListener("resize", () => {
        if (window.innerWidth > 1080 && mobileNav.classList.contains("open")) {
          setMobileNavOpen(false);
        }
      });
    }

    const heroModelTabs = document.getElementById("heroModelTabs");
    if (heroModelTabs) {
      heroModelTabs.addEventListener("click", (e) => {
        const btn = e.target.closest(".model-tab");
        if (!btn) return;
        state.heroModel = btn.dataset.model;
        state.heroColor = null;
        renderHeroShowcase();
      });
    }

    const openGlobalBtn = document.getElementById("openGlobalInquiryBtn");
    if (openGlobalBtn) openGlobalBtn.addEventListener("click", () => openInquiryModal());

    const inquiryCloseBtn = document.getElementById("inquiryCloseBtn");
    if (inquiryCloseBtn) inquiryCloseBtn.addEventListener("click", closeInquiryModal);

    const inquiryModal = document.getElementById("inquiryModal");
    if (inquiryModal) {
      inquiryModal.addEventListener("click", (e) => {
        if (e.target.id === "inquiryModal") closeInquiryModal();
      });
    }

    const categoryTabs = document.getElementById("categoryTabs");
    if (categoryTabs) {
      categoryTabs.addEventListener("click", (e) => {
        const btn = e.target.closest(".cat-tab");
        if (!btn) return;
        state.activeCategory = btn.dataset.category;
        renderCategoryTabs();
        renderCatalogGrid();
      });
    }

    const searchInput = document.getElementById("catalogSearch");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderCatalogGrid();
      });
    }

    const resetBtn = document.getElementById("resetFiltersBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.activeCategory = "all";
        state.searchQuery = "";
        if (searchInput) searchInput.value = "";
        renderCategoryTabs();
        renderCatalogGrid();
      });
    }

    document.addEventListener("click", (e) => {
      const heroColorBtn = e.target.closest("[data-hero-color]");
      if (heroColorBtn) {
        state.heroColor = heroColorBtn.dataset.heroColor;
        renderHeroShowcase();
        return;
      }

      const swatchBtn = e.target.closest("[data-swatch-color]");
      if (swatchBtn) {
        const code = swatchBtn.dataset.cardCode;
        const color = swatchBtn.dataset.swatchColor;
        state.cardColors[code] = color;

        const card = swatchBtn.closest(".product-card");
        if (card) {
          card.querySelectorAll(".swatch-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.swatchColor === color);
          });
          const svgBox = card.querySelector(`#card-svg-box-${code}`);
          if (svgBox) {
            svgBox.innerHTML = renderVisualForColor(code, color);
          }
          const lbl = card.querySelector(".card-active-color");
          if (lbl) lbl.textContent = getColorLabel(color);
        }
        return;
      }

      const inquiryBtn = e.target.closest("[data-open-inquiry]");
      if (inquiryBtn) {
        openInquiryModal(inquiryBtn.dataset.openInquiry);
        return;
      }

      const detailColorBtn = e.target.closest("[data-detail-color]");
      if (detailColorBtn) {
        const val = detailColorBtn.dataset.detailColor;
        state.detailColor = !val || val === "null" ? null : val;
        renderProductDetailPage();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
        closeInquiryModal();
      }
    });

    window.addEventListener("scroll", () => {
      const header = document.getElementById("siteHeader");
      if (header) header.classList.toggle("scrolled", window.scrollY > 24);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.01 }
    );
    document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
  }

  async function loadCatalogJson() {
    const prefix = root === "." ? "" : `${root}/`;
    const prodPromise = fetch(`${prefix}data/products.json`, { cache: "no-cache" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === "object") {
          if (data.colors && typeof data.colors === "object") {
            window.SAREM_COLORS = data.colors;
          }
          if (Array.isArray(data.products)) {
            window.SAREM_PRODUCTS = data.products;
            const photosMap = {};
            data.products.forEach((p) => {
              photosMap[p.code] = Array.isArray(p.photos) ? p.photos : [];
            });
            window.SAREM_PDF_PHOTOS = photosMap;
          }
          if (Array.isArray(data.featuredCodes)) {
            window.SAREM_FEATURED_CODES = data.featuredCodes;
          }
          initStateFromCatalog();
        }
      })
      .catch(() => {});

    const agentsPromise =
      pageType === "agents"
        ? fetch(`${prefix}data/agents.json`, { cache: "no-cache" })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (data && typeof data === "object") {
                window.SAREM_AGENTS = data;
              }
            })
            .catch(() => {})
        : Promise.resolve();

    await Promise.allSettled([prodPromise, agentsPromise]);
  }

  // ---- Dual Theme (Light Default / Velvet Dark) + Scroll Progress + Glow Parallax ----
  const STORAGE_THEME = "sarem_theme";
  const savedTheme = localStorage.getItem(STORAGE_THEME);
  const initialTheme = savedTheme === "dark" || savedTheme === "light" ? savedTheme : "light";
  document.documentElement.setAttribute("data-theme", initialTheme);

  function updateThemeToggleUi(theme) {
    const btn = document.getElementById("themeToggleBtn");
    if (!btn) return;
    const isDark = theme === "dark";
    btn.setAttribute("aria-pressed", isDark ? "true" : "false");
    btn.setAttribute("title", isDark ? "حالت روز" : "حالت شب");
    btn.setAttribute("aria-label", isDark ? "تغییر به حالت روز" : "تغییر به حالت شب");
  }

  function injectThemeAndChrome() {
    // 1. Thin 2px scroll progress bar
    if (!document.getElementById("saremScrollProgress")) {
      const bar = document.createElement("div");
      bar.id = "saremScrollProgress";
      bar.className = "sarem-scroll-progress";
      bar.setAttribute("aria-hidden", "true");
      bar.style.cssText = "position:fixed;top:0;left:0;right:0;height:2px;background:var(--accent,#5C3A47);z-index:9999;pointer-events:none;transform-origin:right center;transform:scaleX(0);";
      document.body.prepend(bar);
    }

    // 2. Pill Sun/Moon toggle next to inquiry button in fixed header
    const inquiryBtn = document.getElementById("openGlobalInquiryBtn");
    if (inquiryBtn && !document.getElementById("themeToggleBtn")) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.id = "themeToggleBtn";
      toggle.className = "theme-toggle-btn";
      toggle.innerHTML =
        '<svg class="theme-icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>' +
        '<svg class="theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
      inquiryBtn.parentNode.insertBefore(toggle, inquiryBtn);
      updateThemeToggleUi(document.documentElement.getAttribute("data-theme") || "light");
      toggle.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") || "light";
        const next = cur === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(STORAGE_THEME, next);
        updateThemeToggleUi(next);
        toggle.classList.remove("sarem-pulse");
        void toggle.offsetWidth;
        toggle.classList.add("sarem-pulse");
      });
    }
  }

  function animateSwap(el) {
    if (!el) return;
    el.classList.remove("sarem-swap");
    void el.offsetWidth;
    el.classList.add("sarem-swap");
  }

  function initScrollAndReveal() {
    const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = document.getElementById("saremScrollProgress");

    let ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const progress = Math.min(1, Math.max(0, window.scrollY / max));
        if (bar) bar.style.transform = `scaleX(${progress})`;
        if (!prefersReduced) {
          // Subtle 0..16px vertical parallax on background radial glows
          const shift = (progress * 16).toFixed(1);
          document.documentElement.style.setProperty("--glow-shift", `${shift}px`);
        }
        ticking = false;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const animGroups = [
      { sel: ".hero-showcase, .showcase-card", cls: "sarem-anim-float", step: 120 },
      { sel: ".hero-glass-copy, .section-header, .craft-card, .dealer-card, .pillar-card, .faq-item, .contact-card", cls: "sarem-anim-side", step: 100 },
      { sel: ".home-cat-card, .cat-card, .stat-card", cls: "sarem-anim-scale", step: 90 },
      { sel: ".palette-chip, .craft-badge, .dealer-badge", cls: "sarem-anim-pop", step: 55 },
      { sel: ".product-card, .material-card, .feature-card, .reveal", cls: "sarem-anim-rise", step: 85 }
    ];
    const animClasses = ["sarem-anim-float", "sarem-anim-side", "sarem-anim-scale", "sarem-anim-pop", "sarem-anim-rise"];

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -28px 0px" }
    );

    function observeAll() {
      const vh = window.innerHeight || 800;
      animGroups.forEach((grp) => {
        const nodes = document.querySelectorAll(grp.sel);
        nodes.forEach((el, idx) => {
          if (el.classList.contains("visible") || el.dataset.saremAnimBound === "1") return;
          if (!animClasses.some((c) => el.classList.contains(c))) {
            el.classList.add(grp.cls);
          }
          el.dataset.saremAnimBound = "1";
          el.style.setProperty("--reveal-delay", `${(idx % 6) * grp.step}ms`);
          const rect = el.getBoundingClientRect();
          const inView = rect.top < vh + 40 && rect.bottom > -40;
          if (prefersReduced || inView) {
            el.classList.add("visible");
          } else {
            obs.observe(el);
          }
        });
      });
    }

    observeAll();
    const mo = new MutationObserver(() => observeAll());
    mo.observe(document.body, { childList: true, subtree: true });

    // Subtle selection pulse & swap animation on interactive controls
    document.addEventListener("click", (e) => {
      const pill = e.target.closest(".cat-tab, .btn-card, .swatch-btn, .btn-outline-gold, .btn-catalog-download, .filter-btn, .cat-filter-btn, .model-tab, .modal-color-pill, .card-swatch-btn, .gallery-thumb-btn, .faq-item summary");
      if (pill && !prefersReduced) {
        pill.classList.remove("sarem-pulse");
        void pill.offsetWidth;
        pill.classList.add("sarem-pulse");
      }
      if (e.target.closest(".model-tab, [data-hero-color]")) {
        animateSwap(document.getElementById("heroSvgStage"));
      }
      if (e.target.closest("[data-detail-color]")) {
        animateSwap(document.getElementById("detailMainSvg"));
      }
    });
  }

  // ---- Agents Short Request Form (WhatsApp / Telegram) ----
  const agentWaBtn = document.getElementById("agentSendWhatsapp");
  const agentTgBtn = document.getElementById("agentSendTelegram");
  if (agentWaBtn || agentTgBtn) {
    const buildAgentMsg = () => {
      const region = (document.getElementById("agentReqRegion")?.value || "").trim() || "نامشخص";
      const reqType = (document.getElementById("agentReqType")?.value || "").trim() || "خرید عمده";
      const phone = (document.getElementById("agentReqPhone")?.value || "").trim() || "نامشخص";
      return `سلام وقت بخیر، درخواست ${reqType} از سایت گروه صنعتی صارم\nاستان/کشور: ${region}\nشماره تماس: ${phone}`;
    };
    if (agentWaBtn) {
      agentWaBtn.addEventListener("click", () => {
        trackEvent("click_whatsapp", { link_url: "https://wa.me/989121200508" });
        window.open(`https://wa.me/989121200508?text=${encodeURIComponent(buildAgentMsg())}`, "_blank", "noopener,noreferrer");
      });
    }
    if (agentTgBtn) {
      agentTgBtn.addEventListener("click", () => {
        trackEvent("click_telegram", { link_url: "https://t.me/dastgire_sarem" });
        window.open("https://t.me/dastgire_sarem", "_blank", "noopener,noreferrer");
      });
    }
  }

  // ---- Global GA4 CTA Tracking ----
  document.addEventListener("click", (e) => {
    const el = e.target.closest("a, button");
    if (!el) return;
    const href = (el.getAttribute("href") || "").trim();
    if (href.startsWith("tel:")) {
      trackEvent("click_phone", { phone_number: href.replace(/^tel:/, "") });
    } else if (/wa\.me\//i.test(href)) {
      trackEvent("click_whatsapp", { link_url: href });
    } else if (/t\.me\//i.test(href)) {
      trackEvent("click_telegram", { link_url: href });
    } else if (el.classList.contains("btn-catalog-download") || /export=download/i.test(href)) {
      trackEvent("download_catalog", { link_url: href });
    }
  });

  injectThemeAndChrome();
  bindEvents();
  applyLanguage();
  initScrollAndReveal();
  loadCatalogJson().then(() => {
    applyLanguage();
  });
})();
