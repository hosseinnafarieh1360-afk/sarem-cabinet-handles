// SAREM Admin Dashboard — GitHub-Backed Static CMS (Zero Backend Required)
(function () {
  "use strict";

  const TOKEN_KEY = "sarem_admin_gh_token";
  const SESSION_KEY = "sarem_admin_authed";

  const CATEGORIES = {
    linear: "دستگیره خطی و دوپیچ",
    knobs: "تک‌پیچ، دکمه‌ای و قلاب",
    profile: "پروفیلی و شاخه‌ای (سری V)",
    recessed: "توکار و درب ریلی",
    classic: "کلاسیک و ترکیبی سنگی"
  };

  const MATERIALS = {
    zamak: "آلیاژ زاماک + آبکاری مقاوم",
    aluminum: "پروفیل آلومینیوم اکسترودشده",
    zamak_stone: "آلیاژ زاماک + سنگ تزئینی"
  };

  const state = {
    config: null,
    token: "",
    catalog: null,
    agents: null,
    editingCode: null, // null = creating new, string = editing existing
    editingDealerId: null, // null = creating new, string = editing existing
    editingProvinceId: null, // null = creating new, string = editing existing
    modalPhotos: [], // { src, colorKey, labelFa, labelEn, previewUrl?, bytes?, isNew? }
    deleteTarget: null, // { type: "dealer" | "province", id: string }
    dirtyProducts: false,
    dirtyAgents: false,
    pendingChangesCount: 0,
    pendingProductHtmlCodes: new Set(),
    pendingImageFiles: new Map(), // path -> Uint8Array
    busy: false
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, type = "info") {
    const container = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${type === "ok" ? "toast--ok" : type === "error" ? "toast--error" : ""}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4800);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeXml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function uint8ToBase64(bytes) {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function utf8ToBase64(str) {
    return uint8ToBase64(new TextEncoder().encode(str));
  }

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function getSavedToken() {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function saveToken(token, remember) {
    if (remember) {
      localStorage.setItem(TOKEN_KEY, token);
      sessionStorage.removeItem(TOKEN_KEY);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  function clearSavedToken() {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }

  function ghHeaders(extra = {}) {
    return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${state.token}`,
      ...extra
    };
  }

  function ghRepoUrl(path = "") {
    const { owner, repo } = state.config.github;
    return `https://api.github.com/repos/${owner}/${repo}${path}`;
  }

  async function ghJson(path, options = {}) {
    const res = await fetch(ghRepoUrl(path), {
      ...options,
      headers: ghHeaders(options.headers || {})
    });
    if (!res.ok) {
      let detail = "";
      try {
        const errObj = await res.json();
        detail = errObj.message || "";
      } catch (_) {}
      throw new Error(`خطای گیت‌هاب (${res.status})${detail ? `: ${detail}` : ""}`);
    }
    return res.json();
  }

  async function loadConfig() {
    const res = await fetch(`config.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("فایل تنظیمات admin/config.json یافت نشد.");
    state.config = await res.json();
  }

  async function loadCatalogFromGitHub() {
    const { dataPath, agentsPath, branch } = state.config.github;
    const prodUrl = `${ghRepoUrl(`/contents/${dataPath}`)}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`;
    const res = await fetch(prodUrl, {
      headers: ghHeaders({ Accept: "application/vnd.github.raw+json" }),
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`خواندن ${dataPath} از گیت‌هاب ناموفق بود (${res.status}).`);
    state.catalog = await res.json();

    const agPath = agentsPath || "data/agents.json";
    const agUrl = `${ghRepoUrl(`/contents/${agPath}`)}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`;
    const agRes = await fetch(agUrl, {
      headers: ghHeaders({ Accept: "application/vnd.github.raw+json" }),
      cache: "no-store"
    });
    if (agRes.ok) {
      state.agents = await agRes.json();
    } else {
      state.agents = { version: 1, updatedAt: new Date().toISOString(), dealers: [], provinces: [] };
    }
  }

  async function commitChanges(message, updates = [], deletions = []) {
    const { branch } = state.config.github;
    const refData = await ghJson(`/git/ref/heads/${encodeURIComponent(branch)}`);
    const parentSha = refData.object.sha;
    const parentCommit = await ghJson(`/git/commits/${parentSha}`);
    const baseTreeSha = parentCommit.tree.sha;

    let existingPaths = null;
    if (deletions.length > 0) {
      const fullTree = await ghJson(`/git/trees/${baseTreeSha}?recursive=1`);
      existingPaths = new Set((fullTree.tree || []).map((item) => item.path));
    }

    const treeEntries = [];

    for (const item of updates) {
      const b64 = item.bytes ? uint8ToBase64(item.bytes) : utf8ToBase64(item.text);
      const blob = await ghJson("/git/blobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: b64, encoding: "base64" })
      });
      treeEntries.push({
        path: item.path,
        mode: "100644",
        type: "blob",
        sha: blob.sha
      });
    }

    for (const delPath of deletions) {
      if (existingPaths && existingPaths.has(delPath)) {
        treeEntries.push({
          path: delPath,
          mode: "100644",
          type: "blob",
          sha: null
        });
      }
    }

    if (treeEntries.length === 0) return null;

    const newTree = await ghJson("/git/trees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
    });

    const newCommit = await ghJson("/git/commits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        tree: newTree.sha,
        parents: [parentSha]
      })
    });

    await ghJson(`/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sha: newCommit.sha, force: false })
    });

    return newCommit.sha;
  }

  async function watchPagesDeployment(commitSha) {
    if (!commitSha) return;
    const banner = $("deployBanner");
    const bannerText = $("deployBannerText");
    const spinner = $("deploySpinner");
    const badge = $("repoStatusBadge");
    banner.classList.remove("hidden");
    spinner.classList.remove("hidden");
    bannerText.textContent = "تغییرات روی گیت‌هاب ثبت شد؛ در حال انتشار روی سایت (GitHub Pages)...";
    badge.textContent = "در حال بیلد سایت...";
    badge.className = "status-pill status-pill--warn";

    for (let i = 0; i < 18; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      try {
        const build = await ghJson(`/pages/builds/latest?t=${Date.now()}`);
        if (build && build.commit === commitSha && build.status === "built") {
          spinner.classList.add("hidden");
          bannerText.textContent = "✓ تغییرات با موفقیت روی سایت اصلی منتشر شد!";
          badge.textContent = "متصل به گیت‌هاب";
          badge.className = "status-pill status-pill--ok";
          setTimeout(() => banner.classList.add("hidden"), 6000);
          return;
        }
        if (build && build.commit === commitSha && build.status === "errored") {
          spinner.classList.add("hidden");
          bannerText.textContent = "خطا در بیلد GitHub Pages رخ داد.";
          badge.textContent = "خطای بیلد";
          return;
        }
      } catch (_) {}
    }

    spinner.classList.add("hidden");
    bannerText.textContent = "تغییرات در گیت‌هاب ثبت شد (انتشار سایت تا ۱ دقیقه دیگر کامل می‌شود).";
    badge.textContent = "متصل به گیت‌هاب";
    badge.className = "status-pill status-pill--ok";
    setTimeout(() => banner.classList.add("hidden"), 6000);
  }

  function buildProductDetailHtml(p) {
    const slug = p.code.toLowerCase();
    const url = `https://dastgire-sarem.ir/products/${slug}/`;
    const nameFa = p.name?.fa || p.code;
    const nameEn = p.name?.en || nameFa;
    const descFa = p.desc?.fa || nameFa;
    const shortTagFa = p.shortTag?.fa || CATEGORIES[p.category] || p.code;
    const colorsObj = state.catalog.colors || {};
    const colorNamesFa = (p.colors || []).map((k) => (colorsObj[k] ? colorsObj[k].fa : k));
    const sizesStr = (p.sizes || []).join("، ") || "استاندارد";
    const firstPhoto = (p.photos && p.photos[0] && p.photos[0].src) || "assets/brand/sarem-logo-tagline.webp";
    const ogImg = `https://dastgire-sarem.ir/${firstPhoto}`;

    const ldJson = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Product",
          name: nameFa,
          alternateName: nameEn,
          url,
          sku: p.code,
          mpn: p.code,
          brand: { "@type": "Brand", name: "دستگیره صارم | SAREM" },
          manufacturer: { "@type": "Organization", name: "گروه صنعتی صارم (SAREM CO.)" },
          category: CATEGORIES[p.category] || "یراق‌آلات کابینت",
          description: descFa,
          material: MATERIALS[p.material] || MATERIALS.zamak,
          size: sizesStr,
          color: colorNamesFa,
          image: ogImg
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "صفحه اصلی", item: "https://dastgire-sarem.ir/" },
            { "@type": "ListItem", position: 2, name: "محصولات", item: "https://dastgire-sarem.ir/products/" },
            { "@type": "ListItem", position: 3, name: p.code, item: url }
          ]
        }
      ]
    };

    return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>دستگیره صارم مدل ${escapeHtml(p.code)} | ${escapeHtml(nameFa)} — خرید عمده و صادراتی</title>
  <meta name="description" content="${escapeHtml(descFa)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#1A1C1E" />

  <meta property="og:type" content="product" />
  <meta property="og:title" content="دستگیره صارم مدل ${escapeHtml(p.code)} | ${escapeHtml(nameFa)}" />
  <meta property="og:description" content="${escapeHtml(descFa)}" />
  <meta property="og:image" content="${escapeHtml(ogImg)}" />

  <link rel="icon" type="image/webp" href="../../assets/brand/sarem-logo-clean.webp" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Tajawal:wght@400;500;700;800&family=Vazirmatn:wght@300;400;500;600;700;800&display=swap" onload="this.onload=null;this.rel='stylesheet'" />
  <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Tajawal:wght@400;500;700;800&family=Vazirmatn:wght@300;400;500;600;700;800&display=swap" /></noscript>
  <link rel="canonical" href="${escapeHtml(url)}" />
  <meta property="og:url" content="${escapeHtml(url)}" />
  <link rel="alternate" hreflang="fa" href="${escapeHtml(url)}" />
  <link rel="alternate" hreflang="en" href="${escapeHtml(url)}?lang=en" />
  <link rel="alternate" hreflang="ar" href="${escapeHtml(url)}?lang=ar" />
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(url)}" />
  <link rel="stylesheet" href="../../css/styles.css?v=20261213a" />

  <script type="application/ld+json">
${JSON.stringify(ldJson, null, 2)}
  </script>
</head>
<body data-page="product-detail" data-root="../.." data-product="${escapeHtml(p.code)}">
  <div class="ambient-waves" aria-hidden="true"></div>

  <header class="site-header" id="siteHeader">
    <div class="header-topbar">
      <div class="container topbar-inner">
        <span class="topbar-brand-note">SAREM INDUSTRIAL GROUP · ARCHITECTURAL HARDWARE</span>
        <div class="topbar-langs" id="langToggle" role="group" aria-label="انتخاب زبان / Language / اللغة">
          <button type="button" class="topbar-lang-btn active" data-lang="fa" aria-pressed="true">FA</button>
          <span class="topbar-sep">|</span>
          <button type="button" class="topbar-lang-btn" data-lang="en" aria-pressed="false">EN</button>
          <span class="topbar-sep">|</span>
          <button type="button" class="topbar-lang-btn" data-lang="ar" aria-pressed="false">AR</button>
        </div>
      </div>
    </div>
    <div class="container header-inner">
      <a href="../../" class="brand-lockup" aria-label="صفحه اصلی گروه صنعتی صارم">
        <span class="brand-logo-glass">
          <img src="../../assets/brand/sarem-logo-clean.webp" alt="لوگوی اصلی گروه صنعتی صارم - SAREM" class="brand-emblem" width="58" height="52" />
        </span>
        <div class="brand-text">
          <span class="brand-title" data-i18n="brandName">گروه صنعتی صارم</span>
          <span class="brand-subtitle" data-i18n="brandSub">SAREM INDUSTRIAL GROUP</span>
        </div>
      </a>

      <nav class="main-nav" aria-label="منوی اصلی سایت صارم">
        <a href="../../" class="nav-link" data-i18n="nav.home">صفحه اصلی</a>
        <a href="../../products/" class="nav-link active" data-i18n="nav.products">محصولات</a>
        <a href="../../agents/" class="nav-link" data-i18n="nav.agents">نمایندگی‌ها</a>
        <a href="../../about/" class="nav-link" data-i18n="nav.about">درباره ما و متریال</a>
        <a href="../../contact/" class="nav-link" data-i18n="nav.contact">تماس با ما</a>
      </nav>

      <div class="header-actions">
        <button type="button" class="btn-inquiry-header" id="openGlobalInquiryBtn" aria-label="استعلام قیمت">
          <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <span data-i18n="nav.inquiryBtn">استعلام قیمت</span>
        </button>
        <button type="button" class="mobile-menu-btn" id="mobileMenuBtn" aria-label="منو" aria-expanded="false" aria-controls="mobileNav">
          <span></span><span></span><span></span>
        </button>
      </div>
    </div>

    <div class="mobile-nav" id="mobileNav">
      <a href="../../" class="mobile-nav-link" data-i18n="nav.home">صفحه اصلی</a>
      <a href="../../products/" class="mobile-nav-link" data-i18n="nav.products">محصولات</a>
      <a href="../../agents/" class="mobile-nav-link" data-i18n="nav.agents">نمایندگی‌ها</a>
      <a href="../../about/" class="mobile-nav-link" data-i18n="nav.about">درباره ما و متریال</a>
      <a href="../../contact/" class="mobile-nav-link" data-i18n="nav.contact">تماس با ما</a>
    </div>
  </header>

  <main>
    <section class="page-hero">
      <div class="container">
        <nav class="breadcrumbs" aria-label="مسیر صفحه">
          <a href="../../" id="bcHome" data-i18n="productDetail.breadcrumbHome">صفحه اصلی</a>
          <span class="breadcrumb-sep">/</span>
          <a href="../../products/" id="bcProducts" data-i18n="productDetail.breadcrumbProducts">محصولات</a>
          <span class="breadcrumb-sep">/</span>
          <span id="bcCurrent">${escapeHtml(p.code)} — ${escapeHtml(shortTagFa)}</span>
        </nav>
      </div>
    </section>

    <section class="product-detail-section">
      <div class="container">
        <div class="product-detail-grid">
          <div>
            <div class="modal-visual">
              <div class="modal-visual-header">
                <span class="modal-code">CODE ${escapeHtml(p.code)}</span>
                <span class="modal-page">${p.page ? `Catalog P.${escapeHtml(p.page)}` : "SAREM Catalog"}</span>
              </div>
              <figure class="modal-main-figure">
                <div id="detailMainSvg" class="detail-main-svg"></div>
                <figcaption class="modal-active-finish" id="detailActiveCaption"></figcaption>
              </figure>
            </div>

            <div class="modal-gallery-block">
              <div class="modal-gallery-head">
                <h2 style="margin:0; font-size:0.96rem; color:var(--gold-bright);" data-i18n="productDetail.allPhotosTitle">پیش‌نمایش تمام رنگ‌بندی‌های رسمی این مدل</h2>
                <span data-i18n="productDetail.allPhotosHint">روی هر رنگ کلیک کنید تا در نمای بزرگ‌تر مشاهده شود</span>
              </div>
              <div class="modal-gallery-grid" id="detailGalleryGrid"></div>
            </div>
          </div>

          <div class="product-detail-panel">
            <span class="modal-category-pill" id="detailCategoryPill">${escapeHtml(CATEGORIES[p.category] || "")}</span>
            <h1 class="product-detail-title" id="detailTitle">${escapeHtml(nameFa)}</h1>
            <p class="product-detail-desc" id="detailDesc">${escapeHtml(descFa)}</p>

            <h2 style="margin:0 0 0.6rem; font-size:0.95rem; color:var(--gold-bright);" data-i18n="productDetail.specsHeading">مشخصات فنی و سایز پیچ تا پیچ دستگیره</h2>
            <div class="specs-table-wrap">
              <table class="specs-table">
                <tbody>
                  <tr>
                    <th data-i18n="productDetail.specCode">کد اختصاصی محصول</th>
                    <td><strong>${escapeHtml(p.code)}</strong></td>
                  </tr>
                  <tr>
                    <th data-i18n="productDetail.specCategory">گروه محصول</th>
                    <td id="specCategoryVal">${escapeHtml(CATEGORIES[p.category] || "")}</td>
                  </tr>
                  <tr>
                    <th data-i18n="productDetail.specSizes">سایزها / فاصله پیچ (آکس)</th>
                    <td id="specSizesVal">${escapeHtml(sizesStr)}</td>
                  </tr>
                  <tr>
                    <th data-i18n="productDetail.specMaterial">متریال و پوشش سطح</th>
                    <td id="specMaterialVal">${escapeHtml(MATERIALS[p.material] || MATERIALS.zamak)}</td>
                  </tr>
                  <tr>
                    <th data-i18n="productDetail.specColorsCount">تنوع رنگ تولیدی</th>
                    <td id="specColorsCountVal">${colorNamesFa.length} رنگ</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="product-tech-seo-block" id="productTechSeoBlock"></div>

            <div class="modal-section">
              <span class="modal-label" data-i18n="productDetail.availableColors">رنگ‌بندی رسمی تولیدشده:</span>
              <div class="detail-colors-grid" id="detailColorsGrid"></div>
            </div>

            <div class="modal-inquiry-box">
              <span class="modal-label" data-i18n="productDetail.inquiryHeading">استعلام قیمت همکار و ارتباط مستقیم برای این مدل:</span>
              <div class="modal-actions">
                <a href="tel:09121200508" class="btn btn-gold"><span data-i18n="productDetail.btnCallAkbari">اکبری (نمایندگی‌ها) · <bdi dir="ltr">09121200508</bdi></span></a>
                <a href="tel:09121134673" class="btn btn-outline-gold"><span data-i18n="productDetail.btnCallEsmaeili">اسماعیلی (فروش) · <bdi dir="ltr">09121134673</bdi></span></a>
                <a href="https://wa.me/989121200508" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp" id="detailWhatsappBtn"><span dir="ltr">09121200508</span></a>
                <a href="https://t.me/dastgire_sarem" target="_blank" rel="noopener noreferrer" class="btn btn-telegram"><span dir="ltr">t.me/dastgire_sarem</span></a>
              </div>
              <p class="modal-policy">
                <span data-i18n="productDetail.agentsNote">خرید عمده در سراسر ایران از طریق نمایندگی‌های مجاز صارم انجام می‌شود.</span>
                <a href="../../agents/" style="color:var(--gold-bright); text-decoration:underline; margin-inline-start:6px;" data-i18n="productDetail.agentsLink">مشاهده صفحه نمایندگی‌ها</a>
              </p>
            </div>
          </div>
        </div>

        <div style="margin-top: 3.5rem;">
          <div class="section-header" style="margin-bottom: 1.5rem;">
            <h2 class="section-title" style="font-size: 1.55rem;" data-i18n="productDetail.relatedTitle">مدل‌های مشابه در این دسته‌بندی</h2>
          </div>
          <div class="products-grid" id="relatedProductsGrid"></div>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        <span class="brand-logo-glass">
          <img src="../../assets/brand/sarem-logo-tagline.webp" alt="لوگوی اصلی گروه صنعتی صارم SAREM" class="footer-logo" width="85" height="77" />
        </span>
        <div>
          <strong data-i18n="brandName">گروه صنعتی صارم</strong>
          <p data-i18n="footer.sub">تولیدکننده تخصصی دستگیره کابینت و یراق‌آلات لوکس دکوراسیون داخلی در ایران</p>
        </div>
      </div>
      <div class="footer-meta">
        <p data-i18n="footer.rights">© ۲۰۲۵–۲۰۲۶ گروه صنعتی صارم (SAREM CO.) — تمامی حقوق محفوظ است.</p>
      </div>
    </div>
  </footer>

  <div class="modal-backdrop hidden" id="inquiryModal" role="dialog" aria-modal="true" aria-labelledby="inquiryModalTitle">
    <div class="modal-dialog modal-dialog--compact">
      <button type="button" class="modal-close" id="inquiryCloseBtn" aria-label="بستن پنجره استعلام">✕</button>
      <div class="inquiry-modal-head">
        <img src="../../assets/brand/sarem-logo-tagline.webp" alt="لوگوی گروه صنعتی صارم SAREM" class="inquiry-logo" width="120" height="109" />
        <h2 id="inquiryModalTitle" data-i18n="inquiryDialog.title">استعلام قیمت و ارتباط با واحد فروش صارم</h2>
        <p data-i18n="inquiryDialog.subtitle"></p>
      </div>
      <div class="inquiry-channels">
        <a href="tel:09121200508" class="channel-btn channel-btn--gold"><span data-i18n="inquiryDialog.callPrimary">اکبری (نمایندگی‌ها) · <bdi dir="ltr">09121200508</bdi></span></a>
        <a href="tel:09121134673" class="channel-btn channel-btn--gold"><span data-i18n="inquiryDialog.callSecondary">اسماعیلی (فروش) · <bdi dir="ltr">09121134673</bdi></span></a>
        <a href="tel:02165555211" class="channel-btn"><span data-i18n="inquiryDialog.callOffice">دفتر مرکزی · <bdi dir="ltr">02165555211</bdi></span></a>
        <a href="https://wa.me/989121200508" target="_blank" rel="noopener noreferrer" id="globalWhatsappLink" class="channel-btn channel-btn--wa"><span dir="ltr">09121200508</span></a>
        <a href="https://t.me/dastgire_sarem" target="_blank" rel="noopener noreferrer" class="channel-btn channel-btn--tg"><span dir="ltr">t.me/dastgire_sarem</span></a>
        <a href="https://instagram.com/dastgire_sarem" target="_blank" rel="noopener noreferrer" class="channel-btn"><span dir="ltr">@dastgire_sarem</span></a>
      </div>
    </div>
  </div>

  <script src="../../js/data.js?v=20261213a"></script>
  <script src="../../js/pdf-photos.js?v=20261213a"></script>
  <script src="../../js/i18n.js?v=20261213a"></script>
  <script src="../../js/app.js?v=20261213a"></script>
</body>
</html>
`;
  }

  function buildSitemapXml(products) {
    const today = new Date().toISOString().slice(0, 10);
    const corePages = [
      {
        loc: "https://dastgire-sarem.ir/",
        freq: "weekly",
        prio: "1.0",
        img: "https://dastgire-sarem.ir/assets/products/S10/s10-golden.webp",
        title: "دستگیره صارم | تولیدکننده عمده و صادراتی دستگیره کابینت و کمددیواری"
      },
      {
        loc: "https://dastgire-sarem.ir/products/",
        freq: "weekly",
        prio: "0.95",
        img: "https://dastgire-sarem.ir/assets/products/S401/s401-golden.webp",
        title: `کاتالوگ ${products.length} مدل دستگیره کابینت و کمددیواری صارم`
      },
      {
        loc: "https://dastgire-sarem.ir/agents/",
        freq: "monthly",
        prio: "0.9",
        img: "https://dastgire-sarem.ir/assets/brand/sarem-logo-tagline.webp",
        title: "نمایندگی‌های فروش عمده دستگیره صارم در سراسر ایران"
      },
      {
        loc: "https://dastgire-sarem.ir/about/",
        freq: "monthly",
        prio: "0.85",
        img: "https://dastgire-sarem.ir/assets/brand/sarem-logo-clean.webp",
        title: "کارخانه تولید یراق‌آلات زاماک، آلومینیوم و آبکاری PVD صارم"
      },
      {
        loc: "https://dastgire-sarem.ir/contact/",
        freq: "monthly",
        prio: "0.85",
        img: "https://dastgire-sarem.ir/assets/brand/sarem-logo-tagline.webp",
        title: "تماس مستقیم با دپارتمان فروش و صادرات دستگیره صارم"
      }
    ];

    const urlBlocks = [];
    const pushBlock = (loc, freq, prio, imgLoc, imgTitle) => {
      const imgXml = imgLoc
        ? `\n    <image:image><image:loc>${escapeXml(imgLoc)}</image:loc><image:title>${escapeXml(imgTitle)}</image:title></image:image>`
        : "";
      urlBlocks.push(`  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${freq}</changefreq>
    <priority>${prio}</priority>
    <xhtml:link rel="alternate" hreflang="fa" href="${escapeXml(loc)}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(loc)}?lang=en"/>
    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(loc)}?lang=ar"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(loc)}"/>${imgXml}
  </url>`);
    };

    corePages.forEach((c) => pushBlock(c.loc, c.freq, c.prio, c.img, c.title));
    products
      .filter((p) => p.visible !== false)
      .forEach((p) => {
        const slug = p.code.toLowerCase();
        const loc = `https://dastgire-sarem.ir/products/${slug}/`;
        const imgSrc = p.photos && p.photos[0] && p.photos[0].src ? `https://dastgire-sarem.ir/${p.photos[0].src}` : "";
        const title = `دستگیره صارم مدل ${p.code} — ${(p.name && p.name.fa) || p.code}`;
        pushBlock(loc, "monthly", "0.9", imgSrc, title);
      });

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlBlocks.join("\n")}
</urlset>
`;
  }

  async function convertImageFileToWebp(file) {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("تصویر قابل خواندن نیست."));
        el.src = imgUrl;
      });
      const maxW = 1200;
      const maxH = 900;
      let w = img.naturalWidth || 800;
      let h = img.naturalHeight || 600;
      const ratio = Math.min(1, maxW / w, maxH / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.88));
      if (blob) {
        return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: "webp" };
      }
      return { bytes: new Uint8Array(await file.arrayBuffer()), ext: "png" };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  function renderDashboard() {
    const products = state.catalog.products || [];
    const visibleCount = products.filter((p) => p.visible !== false).length;
    $("statTotalProducts").textContent = products.length;
    $("statVisibleProducts").textContent = visibleCount;
    $("statHiddenProducts").textContent = products.length - visibleCount;
    $("statFeaturedProducts").textContent = products.filter((p) => p.featured).length;

    const q = $("adminSearchInput").value.trim().toLowerCase();
    const cat = $("adminCategoryFilter").value;
    const vis = $("adminVisibilityFilter").value;
    const filtered = products.filter((p) => {
      const isVis = p.visible !== false;
      if (cat !== "all" && p.category !== cat) return false;
      if (vis === "visible" && !isVis) return false;
      if (vis === "hidden" && isVis) return false;
      if (q) {
        const hay = `${p.code} ${p.name?.fa || ""} ${p.name?.en || ""} ${p.desc?.fa || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = $("adminProductsList");
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="panel-card" style="grid-column:1/-1; text-align:center;">محصولی مطابق فیلتر پیدا نشد.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((p) => {
        const isVis = p.visible !== false;
        const thumbSrc = p.photos && p.photos[0] && p.photos[0].src ? p.photos[0].src : "";
        let thumbHtml = `<div class="admin-prod-thumb admin-prod-thumb--empty">بدون عکس</div>`;
        if (thumbSrc) {
          const pendingBytes = state.pendingImageFiles.get(thumbSrc);
          const resolvedSrc = pendingBytes
            ? URL.createObjectURL(new Blob([pendingBytes], { type: "image/webp" }))
            : `../${thumbSrc}`;
          thumbHtml = `<img src="${escapeHtml(resolvedSrc)}" alt="${escapeHtml(p.code)}" class="admin-prod-thumb" loading="lazy" />`;
        }
        const featBadge = p.featured ? `<span class="feat-badge">صفحه اصلی</span>` : "";
        const visBadge = isVis
          ? `<span class="vis-badge vis-badge--on">✓ نمایش در سایت</span>`
          : `<span class="vis-badge vis-badge--off">مخفی</span>`;
        return `
          <article class="admin-prod-card ${isVis ? "" : "is-hidden-item"}">
            <div class="admin-prod-top">
              ${thumbHtml}
              <div class="admin-prod-info">
                <div class="admin-prod-badges">
                  <span class="code-badge">${escapeHtml(p.code)}</span>
                  ${visBadge}
                  ${featBadge}
                </div>
                <h3 class="admin-prod-title">${escapeHtml(p.name?.fa || p.code)}</h3>
                <div class="admin-prod-meta">${escapeHtml(CATEGORIES[p.category] || p.category)} · ${(p.photos || []).length} تصویر</div>
              </div>
            </div>
            <p class="admin-prod-desc">${escapeHtml(p.desc?.fa || "")}</p>
            <div class="admin-prod-actions">
              <label class="vis-toggle-label">
                <input type="checkbox" data-toggle-product-vis="${escapeHtml(p.code)}" ${isVis ? "checked" : ""} />
                <span>نمایش</span>
              </label>
              <div class="action-group">
                <a href="../products/${encodeURIComponent(p.code.toLowerCase())}/" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">مشاهده ↗</a>
                <button type="button" class="btn btn-outline btn-sm" data-edit-code="${escapeHtml(p.code)}">ویرایش</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderModalColorsPicker(selectedColors = []) {
    const colorsObj = state.catalog.colors || {};
    const selectedSet = new Set(selectedColors);
    $("prodColorsPicker").innerHTML = Object.keys(colorsObj)
      .map((key) => {
        const c = colorsObj[key];
        const checked = selectedSet.has(key) ? "checked" : "";
        return `
          <label class="color-pick-item">
            <input type="checkbox" value="${escapeHtml(key)}" ${checked} />
            <span class="color-pick-swatch" style="background: ${escapeHtml(c.swatch)};"></span>
            <span>${escapeHtml(c.fa || key)}</span>
          </label>
        `;
      })
      .join("");
  }

  function renderModalPhotosPreview() {
    const colorsObj = state.catalog.colors || {};
    const container = $("prodPhotosPreview");
    if (state.modalPhotos.length === 0) {
      container.innerHTML = "";
      return;
    }

    container.innerHTML = state.modalPhotos
      .map((ph, idx) => {
        const pendingBytes = !ph.previewUrl && ph.src ? state.pendingImageFiles.get(ph.src) : null;
        const imgSrc =
          ph.previewUrl ||
          (pendingBytes ? URL.createObjectURL(new Blob([pendingBytes], { type: "image/webp" })) : `../${ph.src}`);
        const options = [
          `<option value="">نمای عمومی / بدون رنگ خاص</option>`,
          ...Object.keys(colorsObj).map(
            (k) => `<option value="${escapeHtml(k)}" ${ph.colorKey === k ? "selected" : ""}>${escapeHtml(colorsObj[k].fa || k)}</option>`
          )
        ].join("");
        return `
          <div class="photo-preview-item" data-photo-idx="${idx}">
            <img src="${escapeHtml(imgSrc)}" alt="preview" />
            <select data-photo-color="${idx}">${options}</select>
            <button type="button" class="btn btn-danger-outline btn-sm" data-remove-photo="${idx}">حذف تصویر</button>
          </div>
        `;
      })
      .join("");
  }

  function openProductModal(code = null) {
    state.editingCode = code;
    $("productFormError").classList.add("hidden");

    if (code) {
      const p = state.catalog.products.find((item) => item.code === code);
      if (!p) return;
      $("productModalTitle").textContent = `ویرایش محصول ${p.code}`;
      $("prodCode").value = p.code;
      $("prodCode").readOnly = true;
      $("prodSlugPreview").textContent = `URL: /products/${p.code.toLowerCase()}/`;
      $("prodNameFa").value = p.name?.fa || "";
      $("prodNameEn").value = p.name?.en || "";
      $("prodNameAr").value = p.name?.ar || "";
      $("prodShortTagFa").value = p.shortTag?.fa || "";
      $("prodCategory").value = p.category || "linear";
      $("prodMaterial").value = p.material || "zamak";
      $("prodSizes").value = (p.sizes || []).join(", ");
      $("prodDescFa").value = p.desc?.fa || "";
      $("prodDescEn").value = p.desc?.en || "";
      $("prodDescAr").value = p.desc?.ar || "";
      $("prodVisible").checked = p.visible !== false;
      $("prodFeatured").checked = Boolean(p.featured);
      renderModalColorsPicker(p.colors || []);
      state.modalPhotos = (p.photos || []).map((ph) => ({ ...ph, isNew: false }));
    } else {
      $("productModalTitle").textContent = "افزودن محصول جدید";
      $("prodCode").value = "";
      $("prodCode").readOnly = false;
      $("prodSlugPreview").textContent = "URL: /products/...";
      $("prodNameFa").value = "";
      $("prodNameEn").value = "";
      $("prodNameAr").value = "";
      $("prodShortTagFa").value = "";
      $("prodCategory").value = "linear";
      $("prodMaterial").value = "zamak";
      $("prodSizes").value = "160 mm, 192 mm";
      $("prodDescFa").value = "";
      $("prodDescEn").value = "";
      $("prodDescAr").value = "";
      $("prodVisible").checked = true;
      $("prodFeatured").checked = true;
      renderModalColorsPicker(["Golden", "Black"]);
      state.modalPhotos = [];
    }

    renderModalPhotosPreview();
    $("productModal").classList.remove("hidden");
  }

  function closeProductModal() {
    state.modalPhotos.forEach((ph) => {
      if (ph.previewUrl) URL.revokeObjectURL(ph.previewUrl);
    });
    state.modalPhotos = [];
    $("productModal").classList.add("hidden");
  }

  async function handleImageFiles(files) {
    const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) return;

    showToast("در حال بهینه‌سازی تصویر...");
    for (const file of list) {
      try {
        const { bytes, ext } = await convertImageFileToWebp(file);
        const previewUrl = URL.createObjectURL(new Blob([bytes], { type: ext === "webp" ? "image/webp" : "image/png" }));
        state.modalPhotos.push({
          src: "",
          colorKey: "Golden",
          labelFa: "طلایی",
          labelEn: "Golden",
          bytes,
          ext,
          previewUrl,
          isNew: true
        });
      } catch (err) {
        showToast(err.message || "خطا در پردازش تصویر", "error");
      }
    }
    renderModalPhotosPreview();
  }

  function updatePendingBar() {
    const bar = $("pendingSaveBar");
    const txt = $("pendingSaveText");
    const applyBtn = $("applyAllChangesBtn");
    const discardBtn = $("discardChangesBtn");
    const hasChanges = state.dirtyProducts || state.dirtyAgents || state.pendingChangesCount > 0;

    bar.classList.toggle("has-changes", hasChanges);
    applyBtn.disabled = !hasChanges || state.busy;
    discardBtn.classList.toggle("hidden", !hasChanges);

    if (hasChanges) {
      const count = Math.max(1, state.pendingChangesCount);
      txt.textContent = `${count} تغییر آماده اعمال است — برای ثبت نهایی روی سایت، دکمه «اعمال و ذخیره تغییرات روی سایت» را بزنید.`;
    } else {
      txt.textContent = "هیچ تغییر ذخیره‌نشده‌ای وجود ندارد — تغییرات نمایش یا ویرایش را انجام دهید و سپس دکمه اعمال را بزنید.";
    }
  }

  function markPendingChange(kind) {
    if (kind === "products") state.dirtyProducts = true;
    if (kind === "agents") state.dirtyAgents = true;
    state.pendingChangesCount += 1;
    updatePendingBar();
  }

  function clearPendingState() {
    state.dirtyProducts = false;
    state.dirtyAgents = false;
    state.pendingChangesCount = 0;
    state.pendingProductHtmlCodes.clear();
    state.pendingImageFiles.clear();
    updatePendingBar();
  }

  function saveProductSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    const errEl = $("productFormError");
    errEl.classList.add("hidden");

    const rawCode = $("prodCode").value.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(rawCode)) {
      errEl.textContent = "کد محصول فقط می‌تواند شامل حروف انگلیسی، اعداد، خط تیره یا زیرخط باشد.";
      errEl.classList.remove("hidden");
      return;
    }

    if (!state.editingCode && state.catalog.products.some((p) => p.code.toUpperCase() === rawCode)) {
      errEl.textContent = `محصولی با کد ${rawCode} از قبل وجود دارد.`;
      errEl.classList.remove("hidden");
      return;
    }

    const selectedColors = Array.from($("prodColorsPicker").querySelectorAll("input:checked")).map((i) => i.value);
    const sizes = $("prodSizes")
      .value.split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const nameFa = $("prodNameFa").value.trim();
    const nameEn = $("prodNameEn").value.trim() || `SAREM Cabinet Handle ${rawCode} — ${nameFa}`;
    const nameAr = $("prodNameAr").value.trim() || nameFa;
    const descFa = $("prodDescFa").value.trim();
    const descEn = $("prodDescEn").value.trim() || descFa;
    const descAr = $("prodDescAr").value.trim() || descFa;
    const shortTagFa = $("prodShortTagFa").value.trim() || CATEGORIES[$("prodCategory").value];
    const visible = $("prodVisible").checked;
    const featured = $("prodFeatured").checked;

    const colorsObj = state.catalog.colors || {};
    const finalPhotos = [];
    const slug = rawCode.toLowerCase();
    const stamp = Date.now();

    state.modalPhotos.forEach((ph, idx) => {
      const cKey = ph.colorKey || null;
      const cMeta = cKey && colorsObj[cKey] ? colorsObj[cKey] : null;
      const labelFa = cMeta ? cMeta.fa : "نمای اصلی";
      const labelEn = cMeta ? cMeta.en : "Main View";

      if (ph.isNew && ph.bytes) {
        const filePath = `assets/products/${rawCode}/${slug}-${stamp}-${idx + 1}.${ph.ext || "webp"}`;
        state.pendingImageFiles.set(filePath, ph.bytes);
        finalPhotos.push({ src: filePath, colorKey: cKey, labelFa, labelEn });
      } else if (ph.src) {
        finalPhotos.push({ src: ph.src, colorKey: cKey, labelFa, labelEn });
      }
    });

    const existingIdx = state.catalog.products.findIndex((p) => p.code === rawCode);
    const existing = existingIdx >= 0 ? state.catalog.products[existingIdx] : null;

    const productObj = {
      code: rawCode,
      category: $("prodCategory").value,
      material: $("prodMaterial").value,
      page: existing && existing.page ? existing.page : null,
      visible,
      featured,
      name: { fa: nameFa, en: nameEn, ar: nameAr },
      shortTag: {
        fa: shortTagFa,
        en: (existing && existing.shortTag && existing.shortTag.en) || shortTagFa,
        ar: (existing && existing.shortTag && existing.shortTag.ar) || shortTagFa
      },
      desc: { fa: descFa, en: descEn, ar: descAr },
      sizes: sizes.length > 0 ? sizes : ["استاندارد"],
      colors: selectedColors.length > 0 ? selectedColors : ["Golden"],
      photos: finalPhotos
    };

    if (existingIdx >= 0) {
      state.catalog.products[existingIdx] = productObj;
    } else {
      state.catalog.products.unshift(productObj);
    }

    if (featured) {
      if (!Array.isArray(state.catalog.featuredCodes)) state.catalog.featuredCodes = [];
      if (!state.catalog.featuredCodes.includes(rawCode)) {
        state.catalog.featuredCodes.unshift(rawCode);
      }
    } else if (Array.isArray(state.catalog.featuredCodes)) {
      state.catalog.featuredCodes = state.catalog.featuredCodes.filter((c) => c !== rawCode);
    }

    state.pendingProductHtmlCodes.add(rawCode);
    markPendingChange("products");
    closeProductModal();
    renderDashboard();
    showToast(`تغییرات ${rawCode} در لیست ثبت شد. برای انتشار دکمه «اعمال و ذخیره تغییرات» بالا را بزنید.`, "ok");
  }

  function renderAgentsDashboard() {
    const dealers = (state.agents && state.agents.dealers) || [];
    const provinces = (state.agents && state.agents.provinces) || [];
    $("statTotalDealers").textContent = dealers.length;
    $("statTotalProvinces").textContent = provinces.length;

    $("adminDealersList").innerHTML =
      dealers.length === 0
        ? `<div class="panel-card" style="grid-column:1/-1; text-align:center;">هنوز نمایندگی ثبت نشده است.</div>`
        : dealers
            .map((d) => {
              const isVis = d.visible !== false;
              const visBadge = isVis
                ? `<span class="vis-badge vis-badge--on">✓ نمایش در سایت</span>`
                : `<span class="vis-badge vis-badge--off">مخفی</span>`;
              return `
          <article class="agent-admin-card ${isVis ? "" : "is-hidden-item"}">
            <div class="admin-prod-badges">
              <span class="code-badge">${escapeHtml(d.badge?.fa || "")}</span>
              ${visBadge}
            </div>
            <h3>${escapeHtml(d.title?.fa || "")}</h3>
            <p class="agent-admin-meta">📍 ${escapeHtml(d.address?.fa || "")}</p>
            <p class="agent-admin-meta">📞 ${escapeHtml(d.managers?.fa || "")}</p>
            ${d.note?.fa ? `<p class="agent-admin-meta">${escapeHtml(d.note.fa)}</p>` : ""}
            <div class="agent-admin-foot">
              <label class="vis-toggle-label">
                <input type="checkbox" data-toggle-dealer-vis="${escapeHtml(d.id)}" ${isVis ? "checked" : ""} />
                <span>نمایش در سایت</span>
              </label>
              <div class="action-group">
                <button type="button" class="btn btn-outline btn-sm" data-edit-dealer="${escapeHtml(d.id)}">ویرایش</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-delete-dealer="${escapeHtml(d.id)}">حذف</button>
              </div>
            </div>
          </article>
        `;
            })
            .join("");

    $("adminProvincesList").innerHTML =
      provinces.length === 0
        ? `<div class="panel-card" style="grid-column:1/-1; text-align:center;">هنوز استانی ثبت نشده است.</div>`
        : provinces
            .map((pr) => {
              const isVis = pr.visible !== false;
              const visBadge = isVis
                ? `<span class="vis-badge vis-badge--on">✓ نمایش در سایت</span>`
                : `<span class="vis-badge vis-badge--off">مخفی</span>`;
              return `
          <article class="agent-admin-card ${isVis ? "" : "is-hidden-item"}">
            <div class="admin-prod-badges">${visBadge}</div>
            <h3>${escapeHtml(pr.name?.fa || "")}</h3>
            <p class="agent-admin-meta">${escapeHtml(pr.cities?.fa || "")}</p>
            <div class="agent-admin-foot">
              <label class="vis-toggle-label">
                <input type="checkbox" data-toggle-province-vis="${escapeHtml(pr.id)}" ${isVis ? "checked" : ""} />
                <span>نمایش</span>
              </label>
              <div class="action-group">
                <button type="button" class="btn btn-outline btn-sm" data-edit-province="${escapeHtml(pr.id)}">ویرایش</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-delete-province="${escapeHtml(pr.id)}">حذف</button>
              </div>
            </div>
          </article>
        `;
            })
            .join("");
  }

  function stageProductVisibility(code, isVisible) {
    const p = (state.catalog.products || []).find((item) => item.code === code);
    if (!p) return;
    p.visible = isVisible;
    markPendingChange("products");
    renderDashboard();
  }

  function stageBulkProductVisibility(isVisible) {
    const q = $("adminSearchInput").value.trim().toLowerCase();
    const cat = $("adminCategoryFilter").value;
    const vis = $("adminVisibilityFilter").value;
    let changed = 0;
    (state.catalog.products || []).forEach((p) => {
      const curVis = p.visible !== false;
      if (cat !== "all" && p.category !== cat) return;
      if (vis === "visible" && !curVis) return;
      if (vis === "hidden" && curVis) return;
      if (q) {
        const hay = `${p.code} ${p.name?.fa || ""} ${p.name?.en || ""} ${p.desc?.fa || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      if (curVis !== isVisible) {
        p.visible = isVisible;
        changed++;
      }
    });
    if (changed > 0) {
      state.dirtyProducts = true;
      state.pendingChangesCount += changed;
      updatePendingBar();
      renderDashboard();
      showToast(`${changed} محصول در لیست موقت تغییر کرد. برای ذخیره نهایی دکمه اعمال بالا را بزنید.`);
    }
  }

  function stageAgentVisibility(kind, id, isVisible) {
    const list = kind === "dealer" ? state.agents.dealers : state.agents.provinces;
    const item = (list || []).find((x) => x.id === id);
    if (!item) return;
    item.visible = isVisible;
    markPendingChange("agents");
    renderAgentsDashboard();
  }

  function stageBulkAgentVisibility(kind, isVisible) {
    const list = kind === "dealer" ? state.agents.dealers : state.agents.provinces;
    let changed = 0;
    (list || []).forEach((item) => {
      if ((item.visible !== false) !== isVisible) {
        item.visible = isVisible;
        changed++;
      }
    });
    if (changed > 0) {
      state.dirtyAgents = true;
      state.pendingChangesCount += changed;
      updatePendingBar();
      renderAgentsDashboard();
      showToast(`${changed} مورد در بخش نمایندگی‌ها تغییر کرد. برای ذخیره نهایی دکمه اعمال بالا را بزنید.`);
    }
  }

  function openDealerModal(id = null) {
    state.editingDealerId = id;
    if (id) {
      const d = (state.agents?.dealers || []).find((item) => item.id === id);
      if (!d) return;
      $("dealerModalTitle").textContent = "ویرایش نمایندگی";
      $("dealerBadge").value = d.badge?.fa || "";
      $("dealerTitle").value = d.title?.fa || "";
      $("dealerAddress").value = d.address?.fa || "";
      $("dealerManagers").value = d.managers?.fa || "";
      $("dealerNote").value = d.note?.fa || "";
      $("dealerVisible").checked = d.visible !== false;
    } else {
      $("dealerModalTitle").textContent = "افزودن نمایندگی جدید";
      $("dealerForm").reset();
      $("dealerVisible").checked = true;
    }
    $("dealerModal").classList.remove("hidden");
  }

  function openProvinceModal(id = null) {
    state.editingProvinceId = id;
    if (id) {
      const pr = (state.agents?.provinces || []).find((item) => item.id === id);
      if (!pr) return;
      $("provinceModalTitle").textContent = "ویرایش استان تحت پوشش";
      $("provinceName").value = pr.name?.fa || "";
      $("provinceCities").value = pr.cities?.fa || "";
      $("provinceVisible").checked = pr.visible !== false;
    } else {
      $("provinceModalTitle").textContent = "افزودن استان به پوشش نمایندگی‌ها";
      $("provinceForm").reset();
      $("provinceVisible").checked = true;
    }
    $("provinceModal").classList.remove("hidden");
  }

  function openDeleteModal(type, id) {
    state.deleteTarget = { type, id };
    if (type === "dealer") {
      const d = (state.agents?.dealers || []).find((item) => item.id === id);
      $("deleteModalTitle").textContent = "حذف نمایندگی";
      $("deleteConfirmText").textContent = `آیا از حذف «${d?.title?.fa || id}» مطمئن هستید؟`;
      $("deleteConfirmHint").textContent = "پس از تایید، با زدن دکمه «اعمال و ذخیره تغییرات» از سایت حذف می‌شود.";
    } else if (type === "province") {
      const pr = (state.agents?.provinces || []).find((item) => item.id === id);
      $("deleteModalTitle").textContent = "حذف استان از پوشش نمایندگی";
      $("deleteConfirmText").textContent = `آیا از حذف «${pr?.name?.fa || id}» مطمئن هستید؟`;
      $("deleteConfirmHint").textContent = "پس از تایید، با زدن دکمه «اعمال و ذخیره تغییرات» از سایت حذف می‌شود.";
    }
    $("deleteModal").classList.remove("hidden");
  }

  function saveDealerSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    const badge = $("dealerBadge").value.trim();
    const title = $("dealerTitle").value.trim();
    const address = $("dealerAddress").value.trim();
    const managers = $("dealerManagers").value.trim();
    const note = $("dealerNote").value.trim();
    const visible = $("dealerVisible").checked;

    if (!Array.isArray(state.agents.dealers)) state.agents.dealers = [];
    if (state.editingDealerId) {
      const idx = state.agents.dealers.findIndex((d) => d.id === state.editingDealerId);
      if (idx >= 0) {
        const existing = state.agents.dealers[idx];
        state.agents.dealers[idx] = {
          ...existing,
          visible,
          badge: { ...(existing.badge || {}), fa: badge, en: existing.badge?.en || badge, ar: existing.badge?.ar || badge },
          title: { ...(existing.title || {}), fa: title, en: existing.title?.en || title, ar: existing.title?.ar || title },
          address: { ...(existing.address || {}), fa: address, en: existing.address?.en || address, ar: existing.address?.ar || address },
          managers: { ...(existing.managers || {}), fa: managers, en: existing.managers?.en || managers, ar: existing.managers?.ar || managers },
          note: { ...(existing.note || {}), fa: note, en: existing.note?.en || note, ar: existing.note?.ar || note }
        };
      }
    } else {
      state.agents.dealers.push({
        id: `dealer-${Date.now()}`,
        visible,
        badge: { fa: badge, en: badge, ar: badge },
        title: { fa: title, en: title, ar: title },
        address: { fa: address, en: address, ar: address },
        managers: { fa: managers, en: managers, ar: managers },
        note: { fa: note, en: note, ar: note }
      });
    }

    state.editingDealerId = null;
    $("dealerForm").reset();
    $("dealerModal").classList.add("hidden");
    markPendingChange("agents");
    renderAgentsDashboard();
    showToast("تغییرات نمایندگی در لیست ثبت شد. برای اعمال نهایی دکمه بالا را بزنید.", "ok");
  }

  function saveProvinceSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    const name = $("provinceName").value.trim();
    const cities = $("provinceCities").value.trim();
    const visible = $("provinceVisible").checked;

    if (!Array.isArray(state.agents.provinces)) state.agents.provinces = [];
    if (state.editingProvinceId) {
      const idx = state.agents.provinces.findIndex((pr) => pr.id === state.editingProvinceId);
      if (idx >= 0) {
        const existing = state.agents.provinces[idx];
        state.agents.provinces[idx] = {
          ...existing,
          visible,
          name: { ...(existing.name || {}), fa: name, en: existing.name?.en || name, ar: existing.name?.ar || name },
          cities: { ...(existing.cities || {}), fa: cities, en: existing.cities?.en || cities, ar: existing.cities?.ar || cities }
        };
      }
    } else {
      state.agents.provinces.push({
        id: `prov-${Date.now()}`,
        visible,
        name: { fa: name, en: name, ar: name },
        cities: { fa: cities, en: cities, ar: cities }
      });
    }

    state.editingProvinceId = null;
    $("provinceForm").reset();
    $("provinceModal").classList.add("hidden");
    markPendingChange("agents");
    renderAgentsDashboard();
    showToast("تغییرات استان در لیست ثبت شد. برای اعمال نهایی دکمه بالا را بزنید.", "ok");
  }

  function confirmDeleteTarget() {
    if (state.busy || !state.deleteTarget) return;
    const { type, id } = state.deleteTarget;
    if (type === "dealer") {
      state.agents.dealers = (state.agents.dealers || []).filter((d) => d.id !== id);
      markPendingChange("agents");
      renderAgentsDashboard();
      showToast("نمایندگی از لیست حذف شد. برای اعمال نهایی دکمه بالا را بزنید.");
    } else if (type === "province") {
      state.agents.provinces = (state.agents.provinces || []).filter((pr) => pr.id !== id);
      markPendingChange("agents");
      renderAgentsDashboard();
      showToast("استان از لیست حذف شد. برای اعمال نهایی دکمه بالا را بزنید.");
    }
    $("deleteModal").classList.add("hidden");
    state.deleteTarget = null;
  }

  async function applyAllPendingChanges() {
    if (state.busy || (!state.dirtyProducts && !state.dirtyAgents)) return;
    const applyBtn = $("applyAllChangesBtn");
    const discardBtn = $("discardChangesBtn");
    state.busy = true;
    applyBtn.disabled = true;
    discardBtn.disabled = true;
    applyBtn.textContent = "در حال ارسال و ذخیره در گیت‌هاب...";

    try {
      const updates = [];
      const parts = [];

      if (state.dirtyProducts) {
        for (const [filePath, bytes] of state.pendingImageFiles.entries()) {
          updates.push({ path: filePath, bytes });
        }
        state.catalog.updatedAt = new Date().toISOString();
        updates.push({
          path: state.config.github.dataPath,
          text: JSON.stringify(state.catalog, null, 2) + "\n"
        });
        for (const code of state.pendingProductHtmlCodes) {
          const p = state.catalog.products.find((item) => item.code === code);
          if (p) {
            updates.push({
              path: `products/${code.toLowerCase()}/index.html`,
              text: buildProductDetailHtml(p)
            });
          }
        }
        updates.push({
          path: state.config.github.sitemapPath,
          text: buildSitemapXml(state.catalog.products)
        });
        parts.push("products");
      }

      if (state.dirtyAgents) {
        state.agents.updatedAt = new Date().toISOString();
        updates.push({
          path: state.config.github.agentsPath || "data/agents.json",
          text: JSON.stringify(state.agents, null, 2) + "\n"
        });
        parts.push("agents");
      }

      const commitSha = await commitChanges(`cms(${parts.join(",")}): apply ${state.pendingChangesCount} change(s) via /admin`, updates, []);
      clearPendingState();
      renderDashboard();
      renderAgentsDashboard();
      showToast("تمامی تغییرات با موفقیت روی گیت‌هاب ثبت شد!", "ok");
      watchPagesDeployment(commitSha);
    } catch (err) {
      showToast(err.message || "خطا در ثبت تغییرات در گیت‌هاب", "error");
    } finally {
      state.busy = false;
      discardBtn.disabled = false;
      applyBtn.textContent = "✓ اعمال و ذخیره تغییرات روی سایت";
      updatePendingBar();
    }
  }

  async function discardAllPendingChanges() {
    if (state.busy) return;
    state.busy = true;
    try {
      await loadCatalogFromGitHub();
      clearPendingState();
      renderDashboard();
      renderAgentsDashboard();
      showToast("تغییرات ذخیره‌نشده لغو و داده‌های اصلی بازگردانی شد.");
    } catch (err) {
      showToast(err.message || "خطا در بازگردانی اطلاعات", "error");
    } finally {
      state.busy = false;
      updatePendingBar();
    }
  }

  async function verifyAndEnterDashboard(token) {
    state.token = token;
    const repoInfo = await ghJson("");
    if (!repoInfo.permissions || !repoInfo.permissions.push) {
      throw new Error("توکن واردشده دسترسی نوشتن (Push) روی مخزن گیت‌هاب را ندارد.");
    }
    await loadCatalogFromGitHub();
    clearPendingState();
    sessionStorage.setItem(SESSION_KEY, "1");
    $("loginView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    renderDashboard();
    renderAgentsDashboard();
  }

  async function init() {
    if (window.location.search) {
      history.replaceState(null, "", window.location.pathname);
    }
    try {
      await loadConfig();
    } catch (err) {
      $("loginError").textContent = err.message;
      $("loginError").classList.remove("hidden");
      return;
    }

    const savedTok = getSavedToken();
    if (savedTok) {
      $("savedTokenBadge").classList.remove("hidden");
      $("changeSavedTokenBtn").classList.remove("hidden");
      $("tokenInputWrap").classList.add("hidden");

      if (sessionStorage.getItem(SESSION_KEY) === "1") {
        try {
          await verifyAndEnterDashboard(savedTok);
        } catch (_) {
          sessionStorage.removeItem(SESSION_KEY);
        }
      }
    }

    $("toggleLoginPassBtn").addEventListener("click", () => {
      const inp = $("loginPassword");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    $("changeSavedTokenBtn").addEventListener("click", () => {
      $("tokenInputWrap").classList.remove("hidden");
      $("savedTokenBadge").classList.add("hidden");
      $("changeSavedTokenBtn").classList.add("hidden");
      $("loginToken").focus();
    });

    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("loginError");
      errEl.classList.add("hidden");

      const username = $("loginUsername").value.trim();
      const password = $("loginPassword").value;
      const typedToken = $("loginToken").value.trim();
      const tokenToUse = typedToken || getSavedToken();

      if (!tokenToUse) {
        errEl.textContent = "لطفاً توکن اتصال به گیت‌هاب (GitHub PAT) را وارد کنید.";
        errEl.classList.remove("hidden");
        $("tokenInputWrap").classList.remove("hidden");
        return;
      }

      const btn = $("loginSubmitBtn");
      btn.disabled = true;
      btn.textContent = "در حال بررسی و اتصال...";

      try {
        const expectedHash = state.config.auth.passwordHash;
        const computedHash = await sha256Hex(`${state.config.auth.salt}:${password}`);
        if (username !== state.config.auth.username || computedHash !== expectedHash) {
          throw new Error("نام کاربری یا رمز عبور نادرست است.");
        }

        await verifyAndEnterDashboard(tokenToUse);
        if (typedToken || $("rememberTokenChk").checked) {
          saveToken(tokenToUse, $("rememberTokenChk").checked);
        }
      } catch (err) {
        errEl.textContent = err.message || "ورود ناموفق بود.";
        errEl.classList.remove("hidden");
      } finally {
        btn.disabled = false;
        btn.textContent = "ورود به پنل مدیریت";
      }
    });

    $("logoutBtn").addEventListener("click", () => {
      sessionStorage.removeItem(SESSION_KEY);
      $("dashboardView").classList.add("hidden");
      $("loginView").classList.remove("hidden");
      $("loginPassword").value = "";
    });

    document.querySelectorAll(".admin-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".admin-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const target = tab.dataset.tab;
        $("tabProducts").classList.toggle("hidden", target !== "products");
        $("tabAgents").classList.toggle("hidden", target !== "agents");
      });
    });

    $("adminSearchInput").addEventListener("input", renderDashboard);
    $("adminCategoryFilter").addEventListener("change", renderDashboard);
    $("adminVisibilityFilter").addEventListener("change", renderDashboard);
    $("addProductBtn").addEventListener("click", () => openProductModal(null));
    $("closeProductModalBtn").addEventListener("click", closeProductModal);
    $("cancelProductModalBtn").addEventListener("click", closeProductModal);

    $("prodCode").addEventListener("input", (e) => {
      const slug = e.target.value.trim().toLowerCase() || "...";
      $("prodSlugPreview").textContent = `URL: /products/${slug}/`;
    });

    $("triggerUploadBtn").addEventListener("click", () => $("prodImageInput").click());
    $("prodImageInput").addEventListener("change", (e) => {
      handleImageFiles(e.target.files);
      e.target.value = "";
    });

    const dz = $("uploadDropzone");
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("dragover");
    });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      handleImageFiles(e.dataTransfer.files);
    });

    $("prodPhotosPreview").addEventListener("change", (e) => {
      const idx = e.target.dataset.photoColor;
      if (idx !== undefined && state.modalPhotos[idx]) {
        state.modalPhotos[idx].colorKey = e.target.value || null;
      }
    });

    $("prodPhotosPreview").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-photo]");
      if (!btn) return;
      const idx = Number(btn.dataset.removePhoto);
      const removed = state.modalPhotos.splice(idx, 1)[0];
      if (removed && removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      renderModalPhotosPreview();
    });

    $("adminProductsList").addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-code]");
      if (editBtn) {
        openProductModal(editBtn.dataset.editCode);
      }
    });

    $("adminProductsList").addEventListener("change", (e) => {
      const chk = e.target.closest("[data-toggle-product-vis]");
      if (chk) {
        stageProductVisibility(chk.dataset.toggleProductVis, chk.checked);
      }
    });

    $("showAllProductsBtn").addEventListener("click", () => stageBulkProductVisibility(true));
    $("hideAllProductsBtn").addEventListener("click", () => stageBulkProductVisibility(false));

    $("addDealerBtn").addEventListener("click", () => openDealerModal(null));
    $("closeDealerModalBtn").addEventListener("click", () => $("dealerModal").classList.add("hidden"));
    $("cancelDealerModalBtn").addEventListener("click", () => $("dealerModal").classList.add("hidden"));
    $("dealerForm").addEventListener("submit", saveDealerSubmit);
    $("showAllDealersBtn").addEventListener("click", () => stageBulkAgentVisibility("dealer", true));
    $("hideAllDealersBtn").addEventListener("click", () => stageBulkAgentVisibility("dealer", false));

    $("addProvinceBtn").addEventListener("click", () => openProvinceModal(null));
    $("closeProvinceModalBtn").addEventListener("click", () => $("provinceModal").classList.add("hidden"));
    $("cancelProvinceModalBtn").addEventListener("click", () => $("provinceModal").classList.add("hidden"));
    $("provinceForm").addEventListener("submit", saveProvinceSubmit);
    $("showAllProvincesBtn").addEventListener("click", () => stageBulkAgentVisibility("province", true));
    $("hideAllProvincesBtn").addEventListener("click", () => stageBulkAgentVisibility("province", false));

    $("adminDealersList").addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-dealer]");
      if (editBtn) {
        openDealerModal(editBtn.dataset.editDealer);
        return;
      }
      const delBtn = e.target.closest("[data-delete-dealer]");
      if (delBtn) openDeleteModal("dealer", delBtn.dataset.deleteDealer);
    });

    $("adminDealersList").addEventListener("change", (e) => {
      const chk = e.target.closest("[data-toggle-dealer-vis]");
      if (chk) stageAgentVisibility("dealer", chk.dataset.toggleDealerVis, chk.checked);
    });

    $("adminProvincesList").addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-province]");
      if (editBtn) {
        openProvinceModal(editBtn.dataset.editProvince);
        return;
      }
      const delBtn = e.target.closest("[data-delete-province]");
      if (delBtn) openDeleteModal("province", delBtn.dataset.deleteProvince);
    });

    $("adminProvincesList").addEventListener("change", (e) => {
      const chk = e.target.closest("[data-toggle-province-vis]");
      if (chk) stageAgentVisibility("province", chk.dataset.toggleProvinceVis, chk.checked);
    });

    $("applyAllChangesBtn").addEventListener("click", applyAllPendingChanges);
    $("discardChangesBtn").addEventListener("click", discardAllPendingChanges);

    $("productForm").addEventListener("submit", saveProductSubmit);
    $("closeDeleteModalBtn").addEventListener("click", () => $("deleteModal").classList.add("hidden"));
    $("cancelDeleteBtn").addEventListener("click", () => $("deleteModal").classList.add("hidden"));
    $("confirmDeleteBtn").addEventListener("click", confirmDeleteTarget);
  }

  init();
})();
