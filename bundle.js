(() => {
  // ../ext/modules/pageDetector.js
  var STRONG_URL_CONFIDENCE_FLOOR = 0.87;
  var HOMEPAGE_PATH_RE = /^(\/([a-z]{2}(-[a-z]{2})?)?)?\/?$/i;
  function isHomepageEquivalentPath(pathname) {
    const p = (pathname || "").toLowerCase();
    if (p === "/index" || p === "/index.html" || p === "/index.php") return true;
    return HOMEPAGE_PATH_RE.test(p);
  }
  function detectPageType(pageData) {
    const {
      url,
      pathname,
      ogType,
      jsonLdBlocks,
      headings,
      semanticElements,
      wordCount,
      metaDescription,
      title,
      answerFormat,
      eeat
    } = pageData;
    const signals = [];
    const scores = {
      homepage: 0,
      blog_article: 0,
      product_page: 0,
      service_page: 0,
      faq_page: 0,
      about_page: 0,
      category_listing: 0,
      contact_page: 0,
      generic: 0
    };
    const pathLower = (pathname || "").toLowerCase();
    const titleLower = (title || "").toLowerCase();
    const homepagePath = isHomepageEquivalentPath(pathLower);
    let strongUrlType = null;
    if (homepagePath) {
      scores.homepage += 40;
      const localeMatch = pathLower.match(/^\/([a-z]{2}(-[a-z]{2})?)\/?$/i);
      if (localeMatch) {
        signals.push(`URL is locale homepage path (${localeMatch[1]})`);
      } else {
        signals.push("URL is root path (homepage)");
      }
    }
    const blogUrlMatch = /\/(blog|posts?|articles?|news|insights?|journal|stories?)\//i.test(pathLower);
    if (blogUrlMatch) {
      scores.blog_article += 30;
      signals.push("URL contains blog/article path pattern");
    }
    const PRODUCT_URL_RES = [
      /\/products?\//i,
      // /product/ or /products/
      /\/shop\//i,
      // /shop/
      /\/store\//i,
      // /store/
      /\/item\//i,
      // /item/
      /\/goods?\//i,
      // /good/ or /goods/
      /\/p\/[a-z0-9-]/i,
      // /p/<id> (Amazon-style short URLs)
      /\/collections\/[^/]+\/[^/]+/i,
      // /collections/<cat>/<product> (Shopify)
      /-product\/?$/i,
      // segment ending in -product (e.g. /tm7-product/)
      /\/product-[a-z0-9]/i
      // segment starting with product- (legacy schemes)
    ];
    const productUrlMatch = PRODUCT_URL_RES.some((re) => re.test(pathLower));
    if (productUrlMatch) {
      scores.product_page += 35;
      signals.push("URL contains product/shop path pattern");
    }
    if (/\/(faq|faqs|frequently-asked|questions?)\b/i.test(pathLower)) {
      scores.faq_page += 50;
      strongUrlType = "faq_page";
      signals.push("URL contains FAQ path pattern (strong signal)");
    }
    if (/\/(about(-us)?|our-story|our-team|meet-our-team|meet-the-team|team|company|who-we-are|leadership|founders?)\b/i.test(pathLower)) {
      scores.about_page += 50;
      strongUrlType = "about_page";
      signals.push("URL contains about/team path pattern (strong signal)");
    }
    if (/\/(contact|contact-us|get-in-touch|reach-us)\b/i.test(pathLower)) {
      scores.contact_page += 50;
      strongUrlType = "contact_page";
      signals.push("URL contains contact path pattern (strong signal)");
    }
    const SERVICE_URL_RES = [
      /\/(services?|solutions?|offerings?|what-we-do)/i,
      // existing
      /\/features?(?:\/|$)/i,
      // SaaS feature pages: /features, /feature/X
      /\/pricing(?:\/|$)/i,
      // pricing pages
      /\/platform(?:\/|$)/i,
      // platform overview
      /\/how-it-works(?:\/|$)/i,
      // how-it-works pages
      /\/capabilities?(?:\/|$)/i,
      // capabilities pages
      /\/use-cases?(?:\/|$)/i,
      // use case pages
      /\/practice-areas?(?:\/|$)/i
      // legal/consulting practice areas
    ];
    if (SERVICE_URL_RES.some((re) => re.test(pathLower))) {
      scores.service_page += 30;
      signals.push("URL contains service/SaaS page pattern");
    }
    const lastPathSegment = pathLower.split("/").filter(Boolean).pop() || "";
    if (/\/support(?:\/|$)/i.test(pathLower) || lastPathSegment.endsWith("support")) {
      scores.service_page += 25;
      signals.push("URL indicates support/help page");
    }
    if (/\/(category|categories|tag|tags|archive|collections?\/[^/]+$)/i.test(pathLower)) {
      scores.category_listing += 30;
      signals.push("URL contains category/archive path pattern");
    }
    if (/\/(men|women|kids|boys|girls|c|shop|browse|all|new(-arrivals)?|sale|clearance|outlet)(\/|$)/i.test(pathLower)) {
      scores.category_listing += 25;
      signals.push("URL contains commerce taxonomy pattern");
    }
    if (ogType === "article") {
      const articleOgWeight = strongUrlType ? 5 : 15;
      scores.blog_article += articleOgWeight;
      signals.push(strongUrlType ? `og:type = article (+5, damped \u2014 ${strongUrlType} URL takes precedence)` : "og:type = article (+15)");
    }
    if (ogType === "product") {
      scores.product_page += 25;
      signals.push("og:type = product");
    }
    if (ogType === "website") {
      scores.homepage += 10;
      signals.push("og:type = website");
    }
    const schemaTypes = getAllSchemaTypes(jsonLdBlocks || []);
    const LOCAL_TYPES = [
      "LocalBusiness",
      "Plumber",
      "HVACBusiness",
      "Electrician",
      "RoofingContractor",
      "Locksmith",
      "GeneralContractor",
      "HousePainter",
      "MovingCompany",
      "HomeAndConstructionBusiness",
      "Dentist",
      "Physician",
      "MedicalClinic",
      "MedicalBusiness",
      "Attorney",
      "LegalService",
      "ProfessionalService",
      "AutoRepair",
      "BeautySalon",
      "HairSalon",
      "DaySpa",
      "VeterinaryCare",
      "AccountingService",
      "InsuranceAgency",
      "RealEstateAgent",
      "EmergencyService",
      "ChildCare",
      "Optician"
    ];
    const hasLocalSchema = schemaTypes.some((t) => LOCAL_TYPES.includes(t));
    const locationUrlMatch = /\/([a-z]+-)?(locations?|service-areas?|areas-we-serve|areas-served|offices?|clinics?)\/[^/]+/i.test(pathLower);
    const localServiceContext = !homepagePath && !blogUrlMatch && hasLocalSchema && (schemaTypes.includes("Service") || locationUrlMatch);
    const articleTypes = [
      "Article",
      "BlogPosting",
      "NewsArticle",
      "TechArticle",
      "ScholarlyArticle",
      "AnalysisNewsArticle",
      "AskPublicNewsArticle",
      "BackgroundNewsArticle",
      "OpinionNewsArticle",
      "ReportageNewsArticle",
      "ReviewNewsArticle",
      "LiveBlogPosting",
      "Report",
      "SatiricalArticle"
    ];
    if (schemaTypes.some((t) => articleTypes.includes(t))) {
      if (localServiceContext) {
        scores.blog_article += ogType === "article" && !strongUrlType ? 0 : 10;
        signals.push("Article schema on a local service page (CMS default, damped)");
      } else {
        scores.blog_article += 30;
        signals.push("Article/BlogPosting schema detected");
      }
    }
    if (schemaTypes.includes("Product")) {
      if (hasLocalSchema && !productUrlMatch && ogType !== "product") {
        scores.product_page += 10;
        signals.push("Product schema next to LocalBusiness (likely review markup, +10)");
      } else {
        scores.product_page += 35;
        signals.push("Product schema detected");
      }
    }
    if (schemaTypes.includes("ProductGroup")) {
      scores.product_page += 35;
      signals.push("ProductGroup schema detected");
    }
    let hasStrongFaqSchema = false;
    let faqSectionOnly = false;
    if (schemaTypes.includes("FAQPage")) {
      const faqUrlOrTitle = /\/(faq|faqs|frequently-asked|questions?)\b/i.test(pathLower) || /\b(faq|frequently asked questions?)\b/i.test(titleLower);
      if (faqUrlOrTitle || (wordCount || 0) <= 1200) {
        scores.faq_page += 30;
        hasStrongFaqSchema = true;
        signals.push("FAQPage schema detected");
      } else {
        scores.faq_page += 12;
        faqSectionOnly = true;
        signals.push("FAQPage schema on a long page (treated as an FAQ section)");
      }
    }
    if (schemaTypes.includes("QAPage")) {
      scores.faq_page += 25;
      hasStrongFaqSchema = true;
      signals.push("QAPage schema detected");
    }
    if (!homepagePath && hasLocalSchema) {
      scores.service_page += 35;
      signals.push("LocalBusiness schema detected (local service / location page)");
    }
    if (locationUrlMatch) {
      scores.service_page += 20;
      signals.push("URL contains location / service-area pattern");
    } else if (/\/([a-z]+-)?(locations?|service-areas?|areas-we-serve|store-locator|find-a-[a-z-]+|offices)\/?$/i.test(pathLower)) {
      scores.category_listing += 30;
      signals.push("URL is a location finder / index");
    }
    if (schemaTypes.includes("Service")) {
      scores.service_page += 25;
      signals.push("Service schema detected");
    }
    if (schemaTypes.some((t) => ["Organization", "WebSite"].includes(t)) && homepagePath) {
      scores.homepage += 20;
      signals.push("Organization/WebSite schema on homepage-equivalent path");
    }
    if (schemaTypes.includes("HowTo")) {
      scores.blog_article += 15;
      signals.push("HowTo schema detected");
    }
    if (schemaTypes.includes("ItemList") || schemaTypes.includes("CollectionPage")) {
      scores.category_listing += 25;
      signals.push("ItemList/CollectionPage schema detected");
    }
    if (semanticElements) {
      const articleCount = semanticElements.article || 0;
      const hasStrongProductSignal = scores.product_page > 0 || schemaTypes.includes("ProductGroup");
      if (articleCount >= 3) {
        if (!hasStrongProductSignal) {
          scores.category_listing += 15;
          if (homepagePath) scores.homepage += 10;
          signals.push(`${articleCount} <article> elements detected (listing/homepage pattern)`);
        }
      } else if (articleCount === 2 && !homepagePath && !hasStrongProductSignal) {
        scores.blog_article += 8;
        signals.push("2 <article> elements (weak blog signal)");
      } else if (articleCount === 1 && !homepagePath && !hasStrongProductSignal) {
        scores.blog_article += localServiceContext ? 5 : 20;
        signals.push("<article> element present (single \u2014 blog article pattern)");
      }
      const figureCount = semanticElements?.figure || 0;
      if (figureCount >= 10 && !homepagePath && !hasStrongProductSignal) {
        scores.category_listing += 10;
        signals.push(`Figure density: ${figureCount} <figure> element(s) (product grid pattern)`);
      }
    }
    const subHeadings = (headings || []).filter((h) => h.level >= 2 && h.level <= 4);
    const linkedHeadings = subHeadings.filter((h) => h.linked).length;
    const hasArticleSchema = schemaTypes.some((t) => articleTypes.includes(t));
    if (!homepagePath && !hasArticleSchema && linkedHeadings >= 8 && linkedHeadings / Math.max(subHeadings.length, 1) >= 0.4) {
      scores.category_listing += 40;
      signals.push(`${linkedHeadings} of ${subHeadings.length} subheadings are links (headline list pattern)`);
    }
    if (wordCount > 800 && !homepagePath && (headings || []).filter((h) => h.level === 1).length === 1) {
      scores.blog_article += 15;
      signals.push(`Word count: ${wordCount} (article-length content with single H1)`);
    }
    if (wordCount < 300 && homepagePath) {
      scores.homepage += 15;
      signals.push("Short word count on homepage-equivalent path (typical homepage)");
    }
    if (pageData.eeat && pageData.eeat.siteLinks) {
      if (/\/(about|team|company)/i.test(pathLower) && wordCount > 100) {
        scores.about_page += 20;
      }
    }
    if (/\b(about us|our story|who we are)\b/i.test(titleLower)) {
      scores.about_page += 20;
      signals.push('Title contains "about" keywords');
    }
    if (/\b(contact|get in touch|reach us)\b/i.test(titleLower)) {
      scores.contact_page += 20;
      signals.push("Title contains contact keywords");
    }
    const SERVICE_WORDS = /\b(repairs?|installations?|install|replacements?|maintenance|tune-?ups?|cleaning|removal|inspections?|services?|emergency|treatments?|implants?|whitening|braces|lawyers?|attorneys?|plumbers?|plumbing|electricians?|roofers?|roofing|contractors?|hvac|heating|cooling|dentists?|dentistry|orthodontics?|pest control|landscaping|movers?|locksmiths?)\b/i;
    const h1Text = ((headings || []).find((h) => h.level === 1) || {}).text || "";
    const telCount = (pageData.telLinks || []).length;
    const phoneInTitle = /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/.test(title || "");
    const articleLikeTitle = /^(how|what|why|when|where|which|who|can|do|does|is|are|should|\d+\s)/i.test((h1Text || title || "").trim()) || /\?/.test(h1Text);
    if (!homepagePath && !blogUrlMatch && !productUrlMatch && ogType !== "product" && !articleLikeTitle && !strongUrlType && (telCount > 0 || phoneInTitle) && (SERVICE_WORDS.test(titleLower) || SERVICE_WORDS.test(h1Text))) {
      scores.service_page += 25;
      signals.push("Service named in title/H1 with a click-to-call phone");
      const lastSeg = pathLower.replace(/\/+$/, "").split("/").pop() || "";
      if (SERVICE_WORDS.test(lastSeg.replace(/-/g, " "))) {
        scores.service_page += 15;
        signals.push("URL slug names a service");
      }
    }
    if (/\b(faq|frequently asked questions?)\b/i.test(titleLower)) {
      scores.faq_page += 20;
      signals.push("Title contains FAQ keywords");
    }
    const strongFaqFired = strongUrlType === "faq_page" || hasStrongFaqSchema;
    const detailsCount = semanticElements?.details || 0;
    const faqHeadingCount = answerFormat?.faqHeadingsCount || 0;
    let weakFaqScore = 0;
    if (faqHeadingCount >= 5) weakFaqScore += 20;
    else if (faqHeadingCount >= 2) weakFaqScore += 10;
    if (faqHeadingCount >= 1 && detailsCount >= 3) weakFaqScore += 10;
    if (weakFaqScore > 0) {
      signals.push(`FAQ signals: ${faqHeadingCount} question heading(s), ${detailsCount} <details> element(s)`);
    }
    if (homepagePath && !strongFaqFired) {
      weakFaqScore = Math.min(weakFaqScore, 10);
    }
    if (faqSectionOnly && !strongFaqFired) {
      weakFaqScore = Math.min(weakFaqScore, 10);
    }
    scores.faq_page += strongFaqFired ? weakFaqScore : Math.min(weakFaqScore, 25);
    scores.generic = 5;
    const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const [topType, topScore] = sorted[0];
    const [, secondScore] = sorted[1] || ["", 0];
    const gap = topScore - secondScore;
    let confidence;
    if (topScore === 0) {
      confidence = 0.3;
    } else {
      confidence = Math.min(0.99, 0.4 + gap / topScore * 0.6);
      if (topScore < 20) confidence = Math.min(confidence, 0.5);
    }
    if (strongUrlType && topType === strongUrlType) {
      confidence = Math.max(confidence, STRONG_URL_CONFIDENCE_FLOOR);
    }
    return {
      detectedType: topType,
      confidence: Math.round(confidence * 100) / 100,
      signals: signals.slice(0, 8),
      scores,
      // expose all scores for debugging
      runnerUp: sorted[1] && sorted[1][1] > 0 ? { type: sorted[1][0], score: sorted[1][1] } : null,
      override: null
    };
  }
  function getAllSchemaTypes(jsonLdBlocks) {
    const types = [];
    function extract(obj) {
      if (!obj || typeof obj !== "object") return;
      if (Array.isArray(obj)) {
        obj.forEach(extract);
        return;
      }
      if (obj["@type"]) {
        const t = obj["@type"];
        if (Array.isArray(t)) types.push(...t);
        else types.push(t);
      }
      if (obj["@graph"]) extract(obj["@graph"]);
      Object.values(obj).forEach((val) => {
        if (val && typeof val === "object") extract(val);
      });
    }
    jsonLdBlocks.forEach(extract);
    return [...new Set(types)];
  }

  // ../ext/utils/constants.js
  var AI_CRAWLERS = [
    { name: "GPTBot", org: "OpenAI", purpose: "ChatGPT training & search" },
    { name: "OAI-SearchBot", org: "OpenAI", purpose: "ChatGPT search feature" },
    { name: "ChatGPT-User", org: "OpenAI", purpose: "ChatGPT browsing" },
    { name: "ClaudeBot", org: "Anthropic", purpose: "Claude training" },
    { name: "Claude-Web", org: "Anthropic", purpose: "Claude web search" },
    { name: "PerplexityBot", org: "Perplexity", purpose: "Perplexity search" },
    { name: "Google-Extended", org: "Google", purpose: "Gemini training" },
    { name: "GoogleOther", org: "Google", purpose: "Google AI features" },
    { name: "Bytespider", org: "ByteDance", purpose: "TikTok/Doubao AI" },
    { name: "CCBot", org: "Common Crawl", purpose: "Open dataset used by many LLMs" },
    { name: "Applebot-Extended", org: "Apple", purpose: "Apple Intelligence" },
    { name: "cohere-ai", org: "Cohere", purpose: "Cohere LLM training" },
    { name: "Amazonbot", org: "Amazon", purpose: "Alexa/Amazon AI" },
    { name: "meta-externalagent", org: "Meta", purpose: "Meta AI training" }
  ];
  var SCHEMA_REQUIREMENTS = {
    homepage: {
      required: ["Organization"],
      recommended: ["WebSite", "SearchAction", "BreadcrumbList"],
      properties: {
        Organization: {
          required: ["name", "url", "logo"],
          recommended: ["description", "sameAs", "contactPoint", "address"]
        },
        WebSite: {
          required: ["name", "url"],
          recommended: ["potentialAction"]
        }
      }
    },
    blog_article: {
      required: ["Article"],
      recommended: ["BreadcrumbList", "FAQPage", "Organization", "Person"],
      properties: {
        Article: {
          required: ["headline", "datePublished", "author", "image"],
          recommended: ["dateModified", "publisher", "description", "mainEntityOfPage", "wordCount"]
        },
        BlogPosting: {
          required: ["headline", "datePublished", "author", "image"],
          recommended: ["dateModified", "publisher", "description", "mainEntityOfPage", "wordCount"]
        },
        NewsArticle: {
          required: ["headline", "datePublished", "author", "image"],
          recommended: ["dateModified", "publisher", "description", "mainEntityOfPage"]
        }
      }
    },
    product_page: {
      required: ["Product"],
      recommended: ["BreadcrumbList", "Organization", "FAQPage"],
      properties: {
        Product: {
          required: ["name", "image", "description", "offers"],
          recommended: ["brand", "sku", "gtin", "aggregateRating", "review"]
        },
        Offer: {
          required: ["price", "priceCurrency", "availability"],
          recommended: ["url", "priceValidUntil", "seller"]
        }
      }
    },
    faq_page: {
      required: ["FAQPage"],
      recommended: ["BreadcrumbList", "Organization"],
      properties: {
        FAQPage: {
          required: ["mainEntity"],
          recommended: []
        },
        Question: {
          required: ["name", "acceptedAnswer"],
          recommended: []
        }
      }
    },
    service_page: {
      required: ["Service"],
      recommended: ["Organization", "BreadcrumbList", "FAQPage", "AggregateRating"],
      properties: {
        Service: {
          required: ["name", "description", "provider"],
          recommended: ["areaServed", "serviceType", "offers", "review"]
        }
      }
    },
    about_page: {
      required: ["Organization"],
      recommended: ["Person", "BreadcrumbList"],
      properties: {
        Organization: {
          required: ["name", "url", "description", "founder"],
          recommended: ["foundingDate", "numberOfEmployees", "sameAs", "address", "logo"]
        }
      }
    },
    category_listing: {
      required: ["CollectionPage"],
      recommended: ["BreadcrumbList", "ItemList"],
      properties: {
        ItemList: {
          required: ["itemListElement"],
          recommended: ["numberOfItems"]
        }
      }
    },
    contact_page: {
      required: [],
      recommended: ["Organization", "LocalBusiness", "BreadcrumbList"],
      properties: {
        LocalBusiness: {
          required: ["name", "address"],
          recommended: ["telephone", "email", "openingHours", "geo"]
        }
      }
    },
    generic: {
      required: [],
      recommended: ["Organization", "BreadcrumbList", "WebPage"],
      properties: {}
    }
  };
  var SCORING_WEIGHTS = {
    default: {
      crawlerAccess: 0.15,
      schemaReadiness: 0.25,
      contentExtractability: 0.25,
      eeatSignals: 0.2,
      answerFormat: 0.15
    },
    blog_article: {
      crawlerAccess: 0.12,
      schemaReadiness: 0.22,
      contentExtractability: 0.28,
      eeatSignals: 0.23,
      answerFormat: 0.15
    },
    product_page: {
      crawlerAccess: 0.12,
      schemaReadiness: 0.35,
      contentExtractability: 0.2,
      eeatSignals: 0.18,
      answerFormat: 0.15
    },
    faq_page: {
      crawlerAccess: 0.1,
      schemaReadiness: 0.3,
      contentExtractability: 0.15,
      eeatSignals: 0.1,
      answerFormat: 0.35
    },
    homepage: {
      crawlerAccess: 0.2,
      schemaReadiness: 0.3,
      contentExtractability: 0.2,
      eeatSignals: 0.2,
      answerFormat: 0.1
    },
    // Service pages: schema and E-E-A-T matter more than answer format.
    service_page: {
      crawlerAccess: 0.12,
      schemaReadiness: 0.28,
      contentExtractability: 0.22,
      eeatSignals: 0.25,
      answerFormat: 0.13
    },
    // About pages: E-E-A-T is the dominant dimension — these pages exist
    // specifically to establish credibility.  Answer format has almost no
    // relevance (an About page is not trying to answer user questions).
    about_page: {
      crawlerAccess: 0.1,
      schemaReadiness: 0.3,
      contentExtractability: 0.15,
      eeatSignals: 0.4,
      answerFormat: 0.05
    },
    // Category / listing pages: schema (ItemList, CollectionPage) and crawler
    // access dominate; answer format is not a meaningful signal.
    category_listing: {
      crawlerAccess: 0.15,
      schemaReadiness: 0.35,
      contentExtractability: 0.2,
      eeatSignals: 0.15,
      answerFormat: 0.15
    },
    // Contact pages: schema (LocalBusiness, PostalAddress) and E-E-A-T trust
    // signals are most important; content depth and answer format barely apply.
    contact_page: {
      crawlerAccess: 0.1,
      schemaReadiness: 0.4,
      contentExtractability: 0.15,
      eeatSignals: 0.25,
      answerFormat: 0.1
    }
  };
  var VALID_SCHEMA_TYPES = /* @__PURE__ */ new Set([
    "Article",
    "BlogPosting",
    "NewsArticle",
    "TechArticle",
    "ScholarlyArticle",
    "Product",
    "ProductGroup",
    "Offer",
    "AggregateOffer",
    "AggregateRating",
    "Review",
    "Organization",
    "LocalBusiness",
    "Corporation",
    "NGO",
    "Person",
    "Author",
    "WebSite",
    "WebPage",
    "AboutPage",
    "ContactPage",
    "FAQPage",
    "CollectionPage",
    "BreadcrumbList",
    "ListItem",
    "ItemList",
    "Service",
    "ProfessionalService",
    "HowTo",
    "HowToStep",
    "HowToSection",
    "Question",
    "Answer",
    "AcceptedAnswer",
    "Recipe",
    "Event",
    "Place",
    "PostalAddress",
    "ImageObject",
    "VideoObject",
    "AudioObject",
    "SearchAction",
    "EntryPoint",
    "Speakable",
    "SpeakableSpecification",
    "SiteLinksSearchBox"
  ]);
  var WORD_COUNT_BENCHMARKS = {
    blog_article: { min: 800, ideal_max: 3e3, label: "800\u20133,000 words" },
    product_page: { min: 200, ideal_max: 800, label: "200\u2013800 words" },
    faq_page: { min: 300, ideal_max: 2e3, label: "300\u20132,000 words" },
    homepage: { min: 300, ideal_max: 1e3, label: "300\u20131,000 words" },
    service_page: { min: 400, ideal_max: 2e3, label: "400\u20132,000 words" },
    about_page: { min: 300, ideal_max: 1500, label: "300\u20131,500 words" },
    category_listing: { min: 100, ideal_max: 600, label: "100\u2013600 words" },
    contact_page: { min: 50, ideal_max: 400, label: "50\u2013400 words" },
    generic: { min: 200, ideal_max: 2e3, label: "200\u20132,000 words" }
  };
  var RICH_RESULT_PROPERTIES = {
    Article: { required: ["headline", "image", "datePublished", "author"], richReady: ["dateModified", "publisher", "description", "wordCount"] },
    BlogPosting: { required: ["headline", "image", "datePublished", "author"], richReady: ["dateModified", "publisher", "description", "wordCount"] },
    NewsArticle: { required: ["headline", "image", "datePublished", "author"], richReady: ["dateModified", "publisher", "description"] },
    TechArticle: { required: ["headline", "image", "datePublished", "author"], richReady: ["dateModified", "publisher", "description"] },
    Product: { required: ["name", "image", "description"], richReady: ["offers", "aggregateRating", "brand", "sku", "gtin"] },
    ProductGroup: { required: ["name", "hasVariant"], richReady: ["name", "description", "brand", "image", "hasVariant", "variesBy", "productGroupID", "aggregateRating", "review", "url"] },
    FAQPage: { required: ["mainEntity"], richReady: [] },
    Organization: { required: ["name", "url"], richReady: ["logo", "sameAs", "contactPoint", "description"] },
    LocalBusiness: { required: ["name", "address"], richReady: ["telephone", "openingHours", "geo", "priceRange"] },
    Service: { required: ["serviceType"], richReady: ["name", "description", "provider", "areaServed", "offers"] },
    Event: { required: ["name", "startDate", "location"], richReady: ["endDate", "image", "offers", "organizer", "eventStatus"] },
    Recipe: { required: ["name", "image", "recipeIngredient", "recipeInstructions"], richReady: ["author", "cookTime", "nutrition", "aggregateRating", "recipeYield"] },
    HowTo: { required: ["name", "step"], richReady: ["image", "totalTime", "estimatedCost", "supply"] },
    BreadcrumbList: { required: ["itemListElement"], richReady: [] },
    WebSite: { required: ["name", "url"], richReady: ["potentialAction"] },
    Person: { required: ["name"], richReady: ["url", "description", "sameAs", "jobTitle", "image"] },
    Review: { required: ["itemReviewed", "reviewRating", "author"], richReady: ["reviewBody", "datePublished", "publisher"] }
  };
  var SCHEMA_APPROPRIATENESS = {
    homepage: {
      rich_result_host: ["Organization", "WebSite", "LocalBusiness", "BreadcrumbList", "SiteLinksSearchBox"],
      suboptimal: ["Service", "Person", "SearchAction"],
      inappropriate: ["Article", "BlogPosting", "NewsArticle", "Product", "FAQPage", "Recipe", "Event", "HowTo"]
    },
    blog_article: {
      rich_result_host: ["Article", "BlogPosting", "NewsArticle", "TechArticle", "BreadcrumbList", "FAQPage", "HowTo", "Person"],
      suboptimal: ["Organization", "WebSite", "Review"],
      inappropriate: ["Product", "LocalBusiness", "Recipe", "Event", "Service"]
    },
    product_page: {
      rich_result_host: ["Product", "ProductGroup", "BreadcrumbList", "Organization", "AggregateRating", "Review", "FAQPage"],
      suboptimal: ["Service", "LocalBusiness"],
      inappropriate: ["Article", "BlogPosting", "NewsArticle", "Event", "Recipe", "HowTo"]
    },
    faq_page: {
      rich_result_host: ["FAQPage", "BreadcrumbList", "Organization"],
      suboptimal: ["Article", "HowTo", "WebPage"],
      inappropriate: ["Product", "Recipe", "Event", "LocalBusiness"]
    },
    service_page: {
      rich_result_host: ["Service", "LocalBusiness", "Organization", "BreadcrumbList", "FAQPage", "AggregateRating"],
      suboptimal: ["Person", "HowTo"],
      inappropriate: ["Product", "Recipe", "NewsArticle", "BlogPosting"]
    },
    about_page: {
      rich_result_host: ["Organization", "Person", "BreadcrumbList"],
      suboptimal: ["WebSite", "LocalBusiness", "WebPage"],
      inappropriate: ["Product", "Article", "BlogPosting", "NewsArticle", "Recipe", "Event"]
    },
    category_listing: {
      rich_result_host: ["CollectionPage", "BreadcrumbList", "ItemList"],
      suboptimal: ["Organization", "WebPage"],
      inappropriate: ["Article", "BlogPosting", "Product", "Recipe", "FAQPage"]
    },
    contact_page: {
      rich_result_host: ["LocalBusiness", "Organization", "BreadcrumbList"],
      suboptimal: ["Person", "WebPage"],
      inappropriate: ["Article", "BlogPosting", "Product", "FAQPage", "Recipe", "Event"]
    },
    generic: {
      rich_result_host: ["Organization", "WebPage", "BreadcrumbList"],
      suboptimal: ["WebSite"],
      inappropriate: []
    }
  };
  var ID_REFERENCE_PROPERTIES = [
    "author",
    "publisher",
    "provider",
    "brand",
    "organization",
    "isPartOf",
    "hasPart",
    "mainEntityOfPage",
    "subjectOf",
    "about",
    "memberOf",
    "worksFor",
    "itemReviewed",
    "parentOrganization"
  ];
  var PROPERTY_ALIASES = {
    gtin: ["gtin", "gtin8", "gtin12", "gtin13", "gtin14"]
  };
  var CDN_DOMAIN_ALLOWLIST = [
    // Amazon / AWS
    "cloudfront.net",
    "amazonaws.com",
    "s3.amazonaws.com",
    // Fastly / Akamai
    "fastly.net",
    "akamaihd.net",
    "akamai.net",
    "akamaized.net",
    // Cloudflare
    "cloudflare.com",
    "cfimages.com",
    // Azure
    "azureedge.net",
    "blob.core.windows.net",
    // Google
    "googleusercontent.com",
    "gstatic.com",
    "googleapis.com",
    // WordPress / Automattic
    "wp.com",
    "wordpress.com",
    "gravatar.com",
    // Shopify
    "shopifycdn.com",
    "cdn.shopify.com",
    // Social / media CDNs
    "cdninstagram.com",
    "fbcdn.net",
    "twimg.com",
    // Generic
    "imgix.net",
    "cloudinary.com",
    "imagekit.io"
  ];
  var SCHEMA_SUBTYPES = {
    Organization: [
      "NewsMediaOrganization",
      "EducationalOrganization",
      "GovernmentOrganization",
      "NGO",
      "SportsOrganization",
      "PerformingGroup",
      "Corporation",
      "LocalBusiness",
      "OnlineBusiness",
      "MedicalOrganization",
      "FundingAgency",
      "Project",
      "ResearchOrganization",
      "WorkersUnion",
      "Airline",
      "Consortium",
      "LibrarySystem"
    ],
    Article: [
      "NewsArticle",
      "BlogPosting",
      "ScholarlyArticle",
      "TechArticle",
      "Report",
      "SatiricalArticle",
      "AdvertiserContentArticle",
      "SocialMediaPosting",
      "LiveBlogPosting",
      "DiscussionForumPosting",
      "AnalysisNewsArticle",
      "AskPublicNewsArticle",
      "BackgroundNewsArticle",
      "OpinionNewsArticle",
      "ReportageNewsArticle",
      "ReviewNewsArticle",
      "APIReference"
    ],
    Product: [
      "IndividualProduct",
      "ProductModel",
      "ProductCollection",
      "ProductGroup",
      "SomeProducts",
      "Vehicle",
      "Car",
      "Motorcycle",
      "Drug"
    ],
    WebPage: [
      "AboutPage",
      "ContactPage",
      "FAQPage",
      "CollectionPage",
      "ItemPage",
      "MedicalWebPage",
      "ProfilePage",
      "QAPage",
      "RealEstateListing",
      "SearchResultsPage",
      "CheckoutPage"
    ],
    LocalBusiness: [
      "AnimalShelter",
      "AutomotiveBusiness",
      "ChildCare",
      "Dentist",
      "DryCleaningOrLaundry",
      "EmergencyService",
      "EmploymentAgency",
      "EntertainmentBusiness",
      "FinancialService",
      "FoodEstablishment",
      "GovernmentOffice",
      "HealthAndBeautyBusiness",
      "HomeAndConstructionBusiness",
      "InternetCafe",
      "LegalService",
      "Library",
      "LodgingBusiness",
      "MedicalBusiness",
      "ProfessionalService",
      "RadioStation",
      "RealEstateAgent",
      "RecyclingCenter",
      "SelfStorage",
      "ShoppingCenter",
      "SportsActivityLocation",
      "Store",
      "TelevisionStation",
      "TouristInformationCenter",
      "TravelAgency"
    ]
  };
  var SCHEMA_TYPE_ALIASES = {
    AnalysisNewsArticle: "NewsArticle",
    AskPublicNewsArticle: "NewsArticle",
    BackgroundNewsArticle: "NewsArticle",
    OpinionNewsArticle: "NewsArticle",
    ReportageNewsArticle: "NewsArticle",
    ReviewNewsArticle: "NewsArticle",
    LiveBlogPosting: "BlogPosting",
    APIReference: "TechArticle",
    SatiricalArticle: "Article",
    AdvertiserContentArticle: "Article",
    Report: "Article"
  };
  var LOCAL_BUSINESS_TYPES = [
    "LocalBusiness",
    "AnimalShelter",
    "AutomotiveBusiness",
    "AutoRepair",
    "AutoDealer",
    "ChildCare",
    "Dentist",
    "DryCleaningOrLaundry",
    "EmergencyService",
    "EmploymentAgency",
    "EntertainmentBusiness",
    "FinancialService",
    "AccountingService",
    "InsuranceAgency",
    "FoodEstablishment",
    "Restaurant",
    "CafeOrCoffeeShop",
    "Bakery",
    "GovernmentOffice",
    "HealthAndBeautyBusiness",
    "BeautySalon",
    "HairSalon",
    "DaySpa",
    "HealthClub",
    "HomeAndConstructionBusiness",
    "Electrician",
    "GeneralContractor",
    "HVACBusiness",
    "HousePainter",
    "Locksmith",
    "MovingCompany",
    "Plumber",
    "RoofingContractor",
    "LegalService",
    "Attorney",
    "Notary",
    "Library",
    "LodgingBusiness",
    "Hotel",
    "MedicalBusiness",
    "MedicalClinic",
    "Physician",
    "Optician",
    "Pharmacy",
    "ProfessionalService",
    "RealEstateAgent",
    "RecyclingCenter",
    "SelfStorage",
    "ShoppingCenter",
    "SportsActivityLocation",
    "Store",
    "TravelAgency",
    "VeterinaryCare"
  ];
  LOCAL_BUSINESS_TYPES.forEach((t) => {
    if (t !== "LocalBusiness" && !SCHEMA_TYPE_ALIASES[t]) SCHEMA_TYPE_ALIASES[t] = "LocalBusiness";
  });

  // ../ext/utils/fetchHelpers.js
  function parseRobotsTxt(content) {
    if (!content) return { groups: [], sitemaps: [], raw: "" };
    const lines = content.split("\n");
    const groups = [];
    const sitemaps = [];
    let currentGroup = null;
    lines.forEach((line, lineNum) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("#") || trimmed === "") {
        return;
      }
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx === -1) return;
      const directive = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const value = trimmed.slice(colonIdx + 1).trim();
      if (directive === "user-agent") {
        if (!currentGroup || currentGroup.rules.length > 0) {
          currentGroup = { agents: [], rules: [], startLine: lineNum + 1 };
          groups.push(currentGroup);
        }
        currentGroup.agents.push(value);
      } else if (directive === "disallow") {
        if (currentGroup) {
          currentGroup.rules.push({ type: "disallow", path: value, line: lineNum + 1 });
        }
      } else if (directive === "allow") {
        if (currentGroup) {
          currentGroup.rules.push({ type: "allow", path: value, line: lineNum + 1 });
        }
      } else if (directive === "sitemap") {
        sitemaps.push({ url: value, line: lineNum + 1 });
      }
    });
    return { groups, sitemaps, raw: content };
  }
  function checkCrawlerInRobots(botName, parsedRobots, pageUrl) {
    if (!parsedRobots || !parsedRobots.groups) {
      return { status: "unknown", source: null, details: null, line: null };
    }
    const { groups } = parsedRobots;
    let exactMatch = null;
    let wildcardMatch = null;
    for (const group of groups) {
      const agents = group.agents.map((a) => a.toLowerCase());
      if (agents.includes(botName.toLowerCase())) {
        exactMatch = group;
      }
      if (agents.includes("*")) {
        wildcardMatch = group;
      }
    }
    const targetGroup = exactMatch || wildcardMatch;
    const matchType = exactMatch ? "exact" : wildcardMatch ? "wildcard" : null;
    if (!targetGroup) {
      return {
        status: "no_rule",
        source: "robots.txt",
        details: `No User-agent rule found for ${botName} or wildcard (*)`,
        line: null,
        recommendation: `No explicit rule found. Add "User-agent: ${botName}\\nAllow: /" to explicitly allow this crawler.`
      };
    }
    const urlPath = pageUrl ? new URL(pageUrl).pathname : "/";
    for (const rule of targetGroup.rules) {
      if (pathMatches(rule.path, urlPath)) {
        if (rule.type === "disallow" && rule.path !== "") {
          return {
            status: "blocked",
            source: "robots.txt",
            details: `User-agent: ${targetGroup.agents.join(", ")}
Disallow: ${rule.path}`,
            line: rule.line,
            matchType,
            recommendation: `Remove or modify the "Disallow: ${rule.path}" rule for ${botName} to allow access to this content.`
          };
        } else if (rule.type === "allow") {
          return {
            status: "allowed",
            source: "robots.txt",
            details: `User-agent: ${targetGroup.agents.join(", ")}
Allow: ${rule.path}`,
            line: rule.line,
            matchType,
            recommendation: null
          };
        } else if (rule.type === "disallow" && rule.path === "") {
          return {
            status: "allowed",
            source: "robots.txt",
            details: `User-agent: ${targetGroup.agents.join(", ")}
Disallow: (empty \u2014 means allow all)`,
            line: rule.line,
            matchType,
            recommendation: null
          };
        }
      }
    }
    return {
      status: "allowed",
      source: "robots.txt",
      details: `User-agent: ${targetGroup.agents.join(", ")} \u2014 no matching disallow rule for this path`,
      line: targetGroup.startLine,
      matchType,
      recommendation: null
    };
  }
  function pathMatches(pattern, path) {
    if (!pattern) return true;
    const regexStr = pattern.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$$/, "$");
    try {
      return new RegExp("^" + regexStr).test(path);
    } catch (e) {
      return false;
    }
  }

  // ../ext/modules/crawlerChecker.js
  function checkCrawlers(pageData, fetchResults) {
    const { url, crawlerMeta } = pageData;
    const { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap } = fetchResults || {};
    let parsedRobots = null;
    let robotsTxtFound = false;
    if (robots && robots.ok && robots.text) {
      parsedRobots = parseRobotsTxt(robots.text);
      robotsTxtFound = true;
    }
    const crawlerResults = AI_CRAWLERS.map((crawler) => {
      const result = {
        crawler: crawler.name,
        org: crawler.org,
        purpose: crawler.purpose,
        status: "unknown",
        source: null,
        details: null,
        line: null,
        recommendation: null
      };
      if (parsedRobots) {
        const robotsCheck = checkCrawlerInRobots(crawler.name, parsedRobots, url);
        result.status = robotsCheck.status;
        result.source = robotsCheck.source;
        result.details = robotsCheck.details;
        result.line = robotsCheck.line;
        result.recommendation = robotsCheck.recommendation;
      }
      if (crawlerMeta) {
        const metaKey = Object.keys(crawlerMeta).find(
          (k) => k.toLowerCase() === crawler.name.toLowerCase() || k.toLowerCase() === "robots"
        );
        if (metaKey) {
          const content = (crawlerMeta[metaKey] || "").toLowerCase();
          if (content.includes("noindex") || content.includes("none")) {
            result.status = "blocked";
            result.source = result.source ? "multiple" : "meta_tag";
            result.details = `<meta name="${metaKey}" content="${crawlerMeta[metaKey]}">`;
            result.recommendation = `Remove the meta tag blocking ${crawler.name} to allow AI crawler access.`;
          } else if (content.includes("noai") && metaKey.toLowerCase() === "robots") {
            result.status = "blocked";
            result.source = result.source ? "multiple" : "meta_tag";
            result.details = `<meta name="robots" content="${crawlerMeta[metaKey]}"> (noai directive)`;
            result.recommendation = `Remove 'noai' from the robots meta tag to allow AI crawlers.`;
          }
        }
      }
      if (!robotsTxtFound && result.status === "unknown") {
        result.status = "no_rule";
        result.details = "No robots.txt found. Defaults to allowing all crawlers.";
        result.recommendation = `Create a robots.txt file and explicitly allow ${crawler.name}.`;
      }
      return result;
    });
    const llmsResult = analyzeLlmsTxt(llmsTxt, llmsWellKnown, llmsFullTxt, pageData.origin);
    const sitemapResult = analyzeSitemap(sitemap, pageData.origin, url);
    if (parsedRobots && parsedRobots.sitemaps && parsedRobots.sitemaps.length > 0) {
      sitemapResult.robotsTxtSitemapUrls = parsedRobots.sitemaps.map((s) => s.url);
    }
    const blockedCount = crawlerResults.filter((c) => c.status === "blocked").length;
    const allowedCount = crawlerResults.filter((c) => c.status === "allowed").length;
    const noRuleCount = crawlerResults.filter((c) => c.status === "no_rule").length;
    const total = crawlerResults.length;
    let overallAccess;
    if (blockedCount === 0 && (allowedCount > 0 || noRuleCount === total)) {
      overallAccess = "full";
    } else if (blockedCount === total) {
      overallAccess = "blocked";
    } else if (blockedCount > 0) {
      overallAccess = "partial";
    } else {
      overallAccess = "unknown";
    }
    let score = 100;
    const blockPenalty = blockedCount / total * 60;
    score -= blockPenalty;
    if (!robotsTxtFound) score -= 5;
    if (!llmsResult.found) score -= 10;
    if (!sitemapResult.found) score -= 5;
    if (sitemapResult.found && sitemapResult.currentPageIncluded === false) score -= 5;
    score = Math.max(0, Math.min(100, Math.round(score)));
    return {
      crawlers: crawlerResults,
      robotsTxt: {
        found: robotsTxtFound,
        url: robots?.url || null,
        error: robots?.error || null
      },
      llmsTxt: llmsResult,
      sitemap: sitemapResult,
      overallAccess,
      score
    };
  }
  function analyzeLlmsTxt(llmsTxt, llmsWellKnown, llmsFullTxt, origin) {
    let found = false;
    let url = null;
    let text = null;
    if (llmsTxt && llmsTxt.ok && llmsTxt.text && llmsTxt.text.trim().startsWith("#")) {
      found = true;
      url = llmsTxt.url || `${origin}/llms.txt`;
      text = llmsTxt.text;
    } else if (llmsWellKnown && llmsWellKnown.ok && llmsWellKnown.text && llmsWellKnown.text.trim().startsWith("#")) {
      found = true;
      url = llmsWellKnown.url || `${origin}/.well-known/llms.txt`;
      text = llmsWellKnown.text;
    }
    const fullTxtFound = llmsFullTxt && llmsFullTxt.ok && llmsFullTxt.text && llmsFullTxt.text.trim().startsWith("#");
    if (!found) {
      return {
        found: false,
        url: null,
        valid: false,
        parsed: null,
        fullTxtFound,
        issues: ["llms.txt not found at /llms.txt or /.well-known/llms.txt"],
        score: 0
      };
    }
    const parsed = parseLlmsTxtContent(text);
    const issues = validateLlmsTxt(parsed);
    return {
      found: true,
      url,
      valid: issues.length === 0,
      parsed,
      fullTxtFound,
      issues,
      score: Math.max(0, 100 - issues.length * 20)
    };
  }
  function parseLlmsTxtContent(text) {
    const lines = text.split("\n");
    const result = {
      title: null,
      description: null,
      sections: []
    };
    let currentSection = null;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("# ") && !result.title) {
        result.title = trimmed.slice(2).trim();
      } else if (trimmed.startsWith("> ") && !result.description) {
        result.description = trimmed.slice(2).trim();
      } else if (trimmed.startsWith("## ")) {
        currentSection = { name: trimmed.slice(3).trim(), links: [] };
        result.sections.push(currentSection);
      } else if (trimmed.startsWith("- ") && currentSection) {
        const link = parseLink(trimmed.slice(2));
        if (link) currentSection.links.push(link);
      }
    }
    return result;
  }
  function parseLink(text) {
    const match = text.match(/^\[([^\]]+)\]\(([^)]+)\)(?::\s*(.*))?/);
    if (!match) return null;
    return {
      title: match[1],
      url: match[2],
      description: match[3] ? match[3].trim() : ""
    };
  }
  function validateLlmsTxt(parsed) {
    const issues = [];
    if (!parsed.title) issues.push("Missing title line (should start with # )");
    if (!parsed.description) issues.push("Missing description line (should start with > )");
    if (parsed.sections.length === 0) issues.push("No sections found (should have ## Section headers with links)");
    if (parsed.sections.every((s) => s.links.length === 0)) issues.push("No links found in any section");
    const invalidUrls = [];
    parsed.sections.forEach((section) => {
      section.links.forEach((link) => {
        try {
          new URL(link.url);
        } catch (e) {
          invalidUrls.push(link.url);
        }
      });
    });
    if (invalidUrls.length > 0) issues.push(`Invalid URL(s): ${invalidUrls.slice(0, 3).join(", ")}`);
    return issues;
  }
  function analyzeSitemap(sitemap, origin, pageUrl) {
    if (sitemap && typeof sitemap.found === "boolean") {
      return { ...sitemap };
    }
    return {
      found: false,
      url: null,
      readable: false,
      isSitemapIndex: false,
      urlCount: 0,
      currentPageIncluded: null,
      error: sitemap?.error || null
    };
  }

  // ../ext/modules/schemaAnalyzer.js
  function isTypeOrSubtype(actualType, expectedType) {
    if (actualType === expectedType) return true;
    const subtypes = SCHEMA_SUBTYPES[expectedType] || [];
    return subtypes.includes(actualType);
  }
  function hasSchemaOfType(blocks, expectedType) {
    return (blocks || []).some((b) => isTypeOrSubtype(b.type, expectedType));
  }
  function analyzeSchema(pageData, pageType) {
    const { jsonLdBlocks, microdataItems } = pageData;
    const blocks = [];
    if (jsonLdBlocks && jsonLdBlocks.length > 0) {
      jsonLdBlocks.forEach((block) => {
        if (block.__parseError) {
          const errMsg = `JSON-LD parse error: ${block.__parseError}`;
          blocks.push(makeErrorBlock("json-ld", block, errMsg));
          return;
        }
        const items = block["@graph"] ? block["@graph"] : [block];
        items.forEach((item) => {
          if (!item || typeof item !== "object") return;
          const byCanonical = /* @__PURE__ */ new Map();
          normalizeTypes(item["@type"]).forEach((t) => {
            const c = canonicalType(t);
            if (!byCanonical.has(c) || byCanonical.get(c) === c) byCanonical.set(c, t);
          });
          [...byCanonical.values()].forEach((originalType) => {
            const type = canonicalType(originalType);
            const severity = determineSeverity(type, item, pageType);
            const placement = checkPlacement(type, pageType, blocks);
            const built = makeBlock(type, "json-ld", item, severity, placement);
            if (originalType !== type) built.originalType = originalType;
            blocks.push(built);
            if (type === "ProductGroup" && Array.isArray(item.hasVariant)) {
              const REF_KEYS = /* @__PURE__ */ new Set(["@type", "@id", "url", "sameAs", "name"]);
              const fullVariants = item.hasVariant.filter((v) => v && typeof v === "object" && Object.keys(v).some((k) => !REF_KEYS.has(k)));
              const INHERITED = ["description", "brand", "image", "aggregateRating", "review", "url", "manufacturer"];
              const inherited = {};
              INHERITED.forEach((k) => {
                if (item[k] !== void 0) inherited[k] = item[k];
              });
              fullVariants.slice(0, 10).forEach((rawVariant) => {
                if (!rawVariant || typeof rawVariant !== "object") return;
                const variant = { ...inherited, ...rawVariant };
                const variantTypes = normalizeTypes(variant["@type"]);
                const resolvedTypes = variantTypes.length > 0 ? variantTypes : ["Product"];
                resolvedTypes.forEach((vType) => {
                  const vSeverity = determineSeverity(vType, variant, pageType);
                  const vPlacement = checkPlacement(vType, pageType, blocks);
                  const vBlock = makeBlock(vType, "json-ld", variant, vSeverity, vPlacement);
                  vBlock.parentType = "ProductGroup";
                  blocks.push(vBlock);
                });
              });
            }
          });
        });
      });
    }
    if (microdataItems && microdataItems.length > 0) {
      microdataItems.forEach((item) => {
        const type = extractSchemaTypeFromUrl(item.type);
        if (!type) return;
        const flat = flattenMicrodataProps(item.properties);
        const severity = determineSeverity(type, flat, pageType);
        const placement = checkPlacement(type, pageType, blocks);
        blocks.push(makeBlock(type, "microdata", flat, severity, placement));
      });
    }
    const graphIssues = checkGraphIntegrity(jsonLdBlocks || []);
    const consistencyIssues = checkConsistency(blocks, pageData);
    const plausibilityIssues = checkPlausibility(blocks);
    consistencyIssues.forEach((issue) => {
      if (issue.type === "url_domain_mismatch" && issue.affectedSources) {
        blocks.forEach((block) => {
          if (block.type.startsWith("__")) return;
          if (issue.affectedSources.includes(block.type) || issue.affectedSources.includes(`${block.type}.mainEntityOfPage`)) {
            block.consistencyIssues.push(issue);
          }
        });
      }
      if (issue.type === "phone_country_mismatch" && issue.values) {
        blocks.forEach((block) => {
          if (block.type.startsWith("__")) return;
          if (issue.values.some((v) => v.startsWith(block.type + ":"))) {
            block.consistencyIssues.push(issue);
          }
        });
      }
    });
    if (pageType === "homepage") {
      const svcCount = blocks.filter((b) => b.type === "Service").length;
      if (svcCount >= 3) {
        consistencyIssues.push({
          type: "multiple_service_entities",
          count: svcCount,
          detail: `${svcCount} Service schemas on the homepage \u2014 AI indexers may misclassify this page. Use Organization.hasOfferCatalog or link to dedicated service pages instead`
        });
      }
    }
    const foundTypes = new Set(blocks.filter((b) => !b.type.startsWith("__")).map((b) => b.type));
    const presentTypes = /* @__PURE__ */ new Set([...foundTypes, ...collectNestedJsonLdTypes(pageData.jsonLdBlocks)]);
    const missing = detectMissingSchemas(presentTypes, blocks, pageType, pageData);
    const speakable = checkSpeakable(foundTypes, pageType, pageData);
    const duplicates = findDuplicates(blocks);
    const score = calculateSchemaScore(
      blocks,
      missing,
      pageType,
      foundTypes,
      graphIssues,
      consistencyIssues,
      plausibilityIssues
    );
    const nonInt = blocks.filter((b) => !b.type.startsWith("__"));
    const summary = {
      totalBlocks: nonInt.length,
      validRich: nonInt.filter((b) => b.status === "valid_rich").length,
      validIncomplete: nonInt.filter((b) => b.status === "valid_incomplete").length,
      invalid: nonInt.filter((b) => b.status === "invalid").length,
      appropriate: nonInt.filter((b) => b.placement === "appropriate").length,
      suboptimal: nonInt.filter((b) => b.placement === "suboptimal").length,
      inappropriate: nonInt.filter((b) => b.placement === "inappropriate").length
    };
    return {
      blocks,
      graphIssues,
      consistencyIssues,
      plausibilityIssues,
      summary,
      // Backward-compatible aliases so popup.js / actionPlan.js still compile
      found: blocks,
      missing,
      duplicates,
      speakable,
      score,
      pageType
    };
  }
  function determineSeverity(type, data, pageType) {
    const errors = [];
    const warnings = [];
    const missingRequired = [];
    if (!VALID_SCHEMA_TYPES.has(type) && !type.startsWith("__")) {
      warnings.push(`"${type}" is not a commonly recognized schema.org type`);
    }
    if (["Article", "BlogPosting", "NewsArticle", "TechArticle"].includes(type)) {
      if (data.datePublished && !isValidDate(data.datePublished)) {
        errors.push(`"datePublished" is not a valid ISO 8601 date`);
      }
      if (data.dateModified && !isValidDate(data.dateModified)) {
        warnings.push(`"dateModified" is not a valid ISO 8601 date`);
      }
    }
    if (type === "Product" && data.offers) {
      const offers = Array.isArray(data.offers) ? data.offers : [data.offers];
      offers.forEach((offer) => {
        if (typeof offer === "object" && offer !== null) {
          if (!offer.price && !offer.priceRange)
            errors.push('Product Offer is missing "price"');
          if (!offer.priceCurrency)
            errors.push('Product Offer is missing "priceCurrency"');
        }
      });
    }
    if (type === "FAQPage" && data.mainEntity) {
      const qas = Array.isArray(data.mainEntity) ? data.mainEntity : [data.mainEntity];
      const bad = qas.filter((qa) => !qa.name || !qa.acceptedAnswer);
      if (bad.length > 0)
        errors.push(`${bad.length} FAQ question(s) missing "name" or "acceptedAnswer"`);
    }
    const richReqs = RICH_RESULT_PROPERTIES[type];
    let missingRichProperties = [];
    if (richReqs) {
      richReqs.required.forEach((prop) => {
        if (type === "LocalBusiness" && prop === "address" && hasProperty(data, "areaServed")) return;
        if (!hasProperty(data, prop) && !errors.some((e) => e.includes(`"${prop}"`))) {
          missingRequired.push(prop);
          errors.push(`Missing required property: "${prop}"`);
        }
      });
      missingRichProperties = richReqs.richReady.filter((p) => !hasProperty(data, p));
    }
    const status = errors.length > 0 ? "invalid" : missingRichProperties.length > 0 ? "valid_incomplete" : "valid_rich";
    return { status, missingRichProperties, errors, warnings, missingRequired, missingRecommended: [] };
  }
  function checkPlacement(type, pageType, existingBlocks) {
    if (type === "Service" && pageType === "homepage") {
      const serviceCount = existingBlocks.filter((b) => b.type === "Service").length;
      if (serviceCount >= 2) return "inappropriate";
    }
    const tier = SCHEMA_APPROPRIATENESS[pageType] || SCHEMA_APPROPRIATENESS.generic;
    if (tier.rich_result_host.includes(type)) return "appropriate";
    if (tier.suboptimal.includes(type)) return "suboptimal";
    if (tier.inappropriate.includes(type)) return "inappropriate";
    return "appropriate";
  }
  function checkGraphIntegrity(jsonLdBlocks) {
    const definedIds = /* @__PURE__ */ new Map();
    const seenIds = /* @__PURE__ */ new Set();
    const dupIds = /* @__PURE__ */ new Set();
    const referencedIds = /* @__PURE__ */ new Set();
    const issues = [];
    function walk(obj) {
      if (!obj || typeof obj !== "object") return;
      if (Array.isArray(obj)) {
        obj.forEach(walk);
        return;
      }
      const id = obj["@id"];
      const isReferenceOnly = !obj["@type"] || Object.keys(obj).every((k) => k === "@id");
      const STUB_KEYS = /* @__PURE__ */ new Set(["@id", "@type", "name", "url", "sameAs", "@context"]);
      const isSubstantive = Object.keys(obj).some((k) => !STUB_KEYS.has(k));
      if (typeof id === "string" && id && !isReferenceOnly) {
        if (isSubstantive) {
          if (seenIds.has(id) && !dupIds.has(id)) {
            dupIds.add(id);
            issues.push({
              type: "duplicate_id",
              id,
              detail: `@id "${id}" is declared in more than one schema block`
            });
          }
          seenIds.add(id);
        }
        if (!definedIds.has(id)) {
          const types = normalizeTypes(obj["@type"]);
          definedIds.set(id, types[0] || "unknown");
        }
      }
      ID_REFERENCE_PROPERTIES.forEach((prop) => {
        const val = obj[prop];
        if (!val) return;
        const refs = Array.isArray(val) ? val : [val];
        refs.forEach((ref) => {
          if (ref && typeof ref === "object" && typeof ref["@id"] === "string" && ref["@id"]) {
            referencedIds.add(ref["@id"]);
          }
        });
      });
      Object.values(obj).forEach((v) => {
        if (v && typeof v === "object") walk(v);
      });
    }
    jsonLdBlocks.forEach((block) => {
      if (!block.__parseError) walk(block);
    });
    referencedIds.forEach((id) => {
      if (!definedIds.has(id)) {
        issues.push({
          type: "broken_reference",
          id,
          detail: `Referenced @id "${id}" is not defined in any schema block on this page`
        });
      }
    });
    const linkingTypes = /* @__PURE__ */ new Set(["Person", "Organization", "LocalBusiness"]);
    definedIds.forEach((type, id) => {
      if (linkingTypes.has(type) && !referencedIds.has(id) && id.startsWith("#")) {
        issues.push({
          type: "isolated_entity",
          id,
          schemaType: type,
          detail: `${type} entity "${id}" has an @id but is never referenced by other schema blocks \u2014 link it via author, publisher, or provider to activate it in the schema graph`
        });
      }
    });
    return issues;
  }
  function checkConsistency(blocks, pageData) {
    const URL_ON_DOMAIN_TYPES = /* @__PURE__ */ new Set([
      "WebPage",
      "Article",
      "BlogPosting",
      "NewsArticle",
      "Product",
      "ContactPage",
      "AboutPage",
      "FAQPage",
      "CollectionPage",
      "Recipe",
      "Event",
      "HowTo",
      "JobPosting",
      "Course"
    ]);
    const URL_SENSITIVE_TYPES = /* @__PURE__ */ new Set([
      "ContactPage",
      "AboutPage",
      "FAQPage",
      "CollectionPage"
    ]);
    const issues = [];
    const phones = [];
    const urls = [];
    blocks.forEach((block) => {
      if (block.type.startsWith("__")) return;
      const d = block.raw || {};
      if (d.telephone) phones.push({ value: String(d.telephone), source: block.type });
      if (d.phone) phones.push({ value: String(d.phone), source: block.type });
      if (d.url && typeof d.url === "string" && URL_ON_DOMAIN_TYPES.has(block.type))
        urls.push({ value: d.url, source: block.type });
      if (d.mainEntityOfPage && typeof d.mainEntityOfPage === "string")
        urls.push({ value: d.mainEntityOfPage, source: `${block.type}.mainEntityOfPage` });
      const cps = d.contactPoint ? Array.isArray(d.contactPoint) ? d.contactPoint : [d.contactPoint] : [];
      cps.forEach((cp) => {
        if (cp && cp.telephone)
          phones.push({ value: String(cp.telephone), source: `${block.type}.contactPoint` });
      });
    });
    const countries = /* @__PURE__ */ new Set();
    const collectCountries = (o) => {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) {
        o.forEach(collectCountries);
        return;
      }
      const c = o.addressCountry;
      if (typeof c === "string") countries.add(c.trim().toUpperCase());
      else if (c && typeof c.name === "string") countries.add(c.name.trim().toUpperCase());
      Object.values(o).forEach((v) => {
        if (v && typeof v === "object") collectCountries(v);
      });
    };
    blocks.forEach((b) => collectCountries(b.raw));
    if (phones.length >= 2 && countries.size <= 1) {
      const withCodes = phones.map((p) => ({ ...p, code: extractCountryCode(p.value) })).filter((p) => p.code !== null);
      if (withCodes.length >= 2) {
        const codes = new Set(withCodes.map((p) => p.code));
        if (codes.size > 1) {
          issues.push({
            type: "phone_country_mismatch",
            detail: `Phone numbers use different country codes: +${[...codes].join(" vs +")}`,
            values: phones.map((p) => `${p.source}: ${p.value}`)
          });
        }
      }
    }
    if (urls.length >= 2) {
      const withDomains = urls.map((u) => {
        try {
          return { ...u, domain: new URL(u.value).hostname.replace(/^www\./, "") };
        } catch {
          return null;
        }
      }).filter(Boolean);
      const isCdnDomain = (hostname) => CDN_DOMAIN_ALLOWLIST.some((cdn) => hostname === cdn || hostname.endsWith("." + cdn));
      const nonCdnDomains = withDomains.filter((d) => d.domain && !isCdnDomain(d.domain));
      const domains = new Set(nonCdnDomains.map((d) => d.domain).filter((d) => d.includes(".")));
      if (domains.size > 1) {
        issues.push({
          type: "url_domain_mismatch",
          detail: `Schema blocks reference different domains: ${[...domains].join(", ")}`,
          values: urls.map((u) => `${u.source}: ${u.value}`),
          // affectedSources: the schema block types involved, used by popup.js to
          // attach an inline chip to the specific block row in the Schema tab.
          affectedSources: nonCdnDomains.map((d) => d.source)
        });
      }
    }
    const visible = `${pageData?.mainText || ""} ${pageData?.napText || ""}`.replace(/\s+/g, " ");
    const visibleDigits = visible.replace(/\D/g, "");
    const telDigits = (pageData?.telLinks || []).map((t) => t.replace(/\D/g, ""));
    const lastDigits = (v) => String(v).replace(/\D/g, "").slice(-9);
    blocks.forEach((block) => {
      if (block.type !== "LocalBusiness") return;
      const d = block.raw || {};
      const label = block.originalType || block.type;
      if (!d.telephone) {
        if (telDigits.length) issues.push({
          type: "nap_missing_phone",
          schemaType: label,
          detail: `${label} schema has no telephone, but the page shows a phone number \u2014 add it so the NAP in markup matches the page`
        });
      } else {
        const want = lastDigits(d.telephone);
        if (want.length >= 7 && !telDigits.some((t) => t.endsWith(want)) && !visibleDigits.includes(want)) {
          issues.push({
            type: "nap_phone_not_visible",
            schemaType: label,
            values: [String(d.telephone)],
            detail: `${label} telephone ${d.telephone} does not appear on the page \u2014 show the same number in the page text or a tel: link`
          });
        }
      }
      const addr = Array.isArray(d.address) ? d.address[0] : d.address;
      if (addr && typeof addr === "object") {
        const pc = String(addr.postalCode || "").trim();
        const street = String(addr.streetAddress || "").trim();
        const streetNum = (street.match(/\d+/) || [])[0];
        const pcSeen = pc && visible.toLowerCase().includes(pc.toLowerCase());
        const streetSeen = streetNum && street && visible.toLowerCase().includes(street.toLowerCase().slice(0, 12));
        if ((pc || street) && !pcSeen && !streetSeen) {
          issues.push({
            type: "nap_address_not_visible",
            schemaType: label,
            detail: `${label} address${street ? " (" + street + (pc ? ", " + pc : "") + ")" : ""} is not shown on the page \u2014 show the same address in visible text`
          });
        }
      } else if (!addr && !d.areaServed) {
        issues.push({
          type: "nap_missing_address",
          schemaType: label,
          detail: `${label} schema has neither address nor areaServed \u2014 add the street address, or areaServed for a service-area business`
        });
      }
    });
    const pageUrl = pageData?.url;
    if (pageUrl) {
      const normalize = (u) => {
        try {
          const p = new URL(u, pageUrl);
          const host = p.hostname.replace(/^www\./, "");
          const path = p.pathname.replace(/\/$/, "") || "/";
          return host + path;
        } catch {
          return u;
        }
      };
      const normPage = normalize(pageUrl);
      blocks.forEach((block) => {
        if (block.type.startsWith("__")) return;
        if (!URL_SENSITIVE_TYPES.has(block.type)) return;
        const schemaUrl = block.raw?.url;
        if (!schemaUrl || typeof schemaUrl !== "string") return;
        const normSchema = normalize(schemaUrl);
        const normCanonical = pageData.canonicalUrl ? normalize(pageData.canonicalUrl) : null;
        if (normSchema !== normPage && normSchema !== normCanonical) {
          const issue = {
            type: "schema_url_mismatch",
            schemaType: block.type,
            schemaUrl,
            pageUrl,
            detail: `${block.type} schema describes ${schemaUrl} but is embedded on ${pageUrl} \u2014 move the schema to the page it describes, or change @type to WebPage`
          };
          issues.push(issue);
          block.consistencyIssues = block.consistencyIssues || [];
          block.consistencyIssues.push(issue);
        }
      });
    }
    return issues;
  }
  var TWO_DIGIT_CODES = /* @__PURE__ */ new Set([
    "20",
    "27",
    "30",
    "31",
    "32",
    "33",
    "34",
    "36",
    "39",
    "40",
    "41",
    "43",
    "44",
    "45",
    "46",
    "47",
    "48",
    "49",
    "51",
    "52",
    "53",
    "54",
    "55",
    "56",
    "57",
    "58",
    "60",
    "61",
    "62",
    "63",
    "64",
    "65",
    "66",
    "81",
    "82",
    "84",
    "86",
    "90",
    "91",
    "92",
    "93",
    "94",
    "95",
    "98"
  ]);
  function extractCountryCode(phone) {
    const cleaned = phone.replace(/[\s\-().\/]/g, "").replace(/^00/, "+");
    if (!cleaned.startsWith("+")) return null;
    const digits = cleaned.slice(1);
    if (!/^\d{4,}/.test(digits)) return null;
    if (digits[0] === "1" || digits[0] === "7") return digits[0];
    if (TWO_DIGIT_CODES.has(digits.slice(0, 2))) return digits.slice(0, 2);
    return digits.slice(0, 3);
  }
  function checkPlausibility(blocks) {
    const issues = [];
    const now = /* @__PURE__ */ new Date();
    blocks.forEach((block) => {
      if (block.type.startsWith("__")) return;
      const d = block.raw || {};
      if (d.openingHours) {
        const hrs = Array.isArray(d.openingHours) ? d.openingHours : [d.openingHours];
        const timed = hrs.filter((h) => typeof h === "string" && /\d{2}:\d{2}-\d{2}:\d{2}/.test(h));
        if (timed.length >= 7) {
          const times = timed.map((h) => h.replace(/^[A-Za-z,\s]+\s+/, ""));
          const unique = new Set(times);
          if (unique.size === 1 && [...unique][0] === "00:00-12:00") {
            issues.push({
              type: "template_default_hours",
              schemaType: block.type,
              value: "00:00-12:00 (all days)",
              detail: 'openingHours looks like a template placeholder \u2014 "00:00-12:00" every day is almost certainly wrong'
            });
          }
        }
      }
      if (d.foundingDate) {
        const fd = new Date(d.foundingDate);
        if (!isNaN(fd) && fd > now) {
          issues.push({
            type: "future_founding_date",
            schemaType: block.type,
            value: d.foundingDate,
            detail: `foundingDate "${d.foundingDate}" is in the future`
          });
        }
      }
      if (d.datePublished) {
        const pub = new Date(d.datePublished);
        if (!isNaN(pub) && pub > now) {
          issues.push({
            type: "future_published",
            schemaType: block.type,
            value: d.datePublished,
            detail: `datePublished "${d.datePublished}" is in the future (scheduled content or copy-paste error?)`
          });
        }
      }
      const ar = d.aggregateRating;
      if (ar && typeof ar === "object") {
        const rv = parseFloat(ar.ratingValue);
        const best = parseFloat(ar.bestRating ?? 5);
        const worst = parseFloat(ar.worstRating ?? 1);
        const cnt = parseInt(ar.reviewCount ?? ar.ratingCount ?? 0, 10);
        if (!isNaN(rv)) {
          if (rv > best || rv < worst) {
            issues.push({
              type: "rating_out_of_bounds",
              schemaType: block.type,
              value: String(rv),
              detail: `ratingValue ${rv} is outside the declared bounds [${worst}\u2013${best}]`
            });
          } else if (rv === best && cnt <= 1) {
            issues.push({
              type: "suspicious_rating",
              schemaType: block.type,
              value: `${rv}/${best} (${cnt} review${cnt !== 1 ? "s" : ""})`,
              detail: `Perfect rating with only ${cnt} review${cnt !== 1 ? "s" : ""} may be treated as suspicious by Google`
            });
          }
        }
      }
      if (block.type === "Event" && d.startDate) {
        const start = new Date(d.startDate);
        if (!isNaN(start) && start < now && !d.endDate) {
          issues.push({
            type: "past_event_no_end",
            schemaType: "Event",
            value: d.startDate,
            detail: `Event startDate "${d.startDate}" is in the past with no endDate \u2014 update or remove this schema`
          });
        }
      }
    });
    return issues;
  }
  function collectNestedJsonLdTypes(jsonLdBlocks) {
    const types = /* @__PURE__ */ new Set();
    const seen = /* @__PURE__ */ new WeakSet();
    let budget = 2e4;
    const walk = (node) => {
      if (!node || typeof node !== "object" || budget-- <= 0 || seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const t = node["@type"];
      normalizeTypes(t).forEach((x) => {
        types.add(x);
        types.add(canonicalType(x));
      });
      for (const [k, v] of Object.entries(node)) {
        if (k !== "@context" && v && typeof v === "object") walk(v);
      }
    };
    (jsonLdBlocks || []).forEach(walk);
    return types;
  }
  function detectMissingSchemas(foundTypes, blocks, pageType, pageData) {
    const reqs = SCHEMA_REQUIREMENTS[pageType] || SCHEMA_REQUIREMENTS.generic;
    const missing = [];
    const hasLocalBusiness = LOCAL_BUSINESS_TYPES.some((t) => foundTypes.has(t));
    reqs.required.forEach((type) => {
      const satisfied = foundTypes.has(type) || (SCHEMA_SUBTYPES[type] || []).some((sub) => foundTypes.has(sub)) || type === "Service" && pageType === "service_page" && hasLocalBusiness || type === "Organization" && hasLocalBusiness;
      if (!satisfied) {
        missing.push({
          type,
          reason: getRequiredSchemaReason(type, pageType, pageData),
          impact: "high",
          priority: 1
        });
      }
    });
    reqs.recommended.forEach((type, idx) => {
      const present = foundTypes.has(type) || (SCHEMA_SUBTYPES[type] || []).some((sub) => foundTypes.has(sub)) || type === "Organization" && hasLocalBusiness || type === "LocalBusiness" && hasLocalBusiness;
      if (!present) {
        const reason = getRecommendedSchemaReason(type, pageType, pageData);
        if (reason) {
          missing.push({ type, reason, impact: "medium", priority: 2 + idx });
        }
      }
    });
    const FAQ_CONTENT_ELIGIBLE = /* @__PURE__ */ new Set(["about_page", "generic"]);
    if (!foundTypes.has("FAQPage") && pageData.answerFormat && FAQ_CONTENT_ELIGIBLE.has(pageType)) {
      const faqCount = pageData.answerFormat.faqHeadingsCount || 0;
      const detailsCount = pageData.semanticElements?.details || 0;
      if ((faqCount >= 2 || detailsCount >= 2) && !reqs.required.includes("FAQPage") && !reqs.recommended.includes("FAQPage")) {
        missing.push({
          type: "FAQPage",
          reason: `${faqCount + detailsCount} Q&A sections detected in content but no FAQPage schema found`,
          impact: "high",
          priority: 2
        });
      }
    }
    return missing.sort((a, b) => a.priority - b.priority);
  }
  function getRequiredSchemaReason(type, pageType, pageData) {
    const reasons = {
      Article: "Article schema is required for blog posts to appear in AI-generated answers with proper attribution",
      Product: "Product schema is required for e-commerce pages to be eligible for AI shopping results",
      FAQPage: "FAQPage schema is required for Q&A content to appear in AI Overviews and voice search results",
      Service: "Service schema is required for service pages to be properly understood by AI search engines",
      Organization: "Organization schema helps AI systems understand your brand and attribute content correctly",
      CollectionPage: "CollectionPage schema helps AI understand this is a category/listing page"
    };
    return reasons[type] || `${type} schema is required for ${pageType.replace(/_/g, " ")} pages`;
  }
  function getRecommendedSchemaReason(type, pageType, pageData) {
    const reasons = {
      BreadcrumbList: "BreadcrumbList schema helps AI understand your site hierarchy and page context",
      FAQPage: pageData.answerFormat?.faqHeadingsCount >= 2 ? `${pageData.answerFormat.faqHeadingsCount} Q&A headings detected \u2014 add FAQPage schema to enable AI Overview inclusion` : "FAQPage schema can capture additional AI search traffic if you have Q&A content",
      Organization: "Organization schema establishes your brand identity for AI citation decisions",
      Person: "Person schema for the author improves E-E-A-T signals and trust for AI ranking",
      WebSite: "WebSite schema with SearchAction enables sitelinks search box in Google results",
      AggregateRating: "AggregateRating schema displays star ratings in AI-enhanced search results",
      HowTo: pageData.answerFormat?.orderedListCount >= 1 ? 'Ordered list detected \u2014 HowTo schema could capture "how to" AI search queries' : null
    };
    return reasons[type] || null;
  }
  function checkSpeakable(foundTypes, pageType, pageData) {
    const hasSpeakable = foundTypes.has("Speakable") || foundTypes.has("SpeakableSpecification");
    const applicable = ["blog_article", "faq_page", "homepage", "service_page"].includes(pageType);
    return {
      present: hasSpeakable,
      applicable,
      recommendation: !hasSpeakable && applicable ? "Add Speakable schema markup to key content sections to improve visibility in voice AI assistants (Google Assistant, Siri)" : null
    };
  }
  function findDuplicates(blocks) {
    const counts = {};
    blocks.forEach((b) => {
      if (!b.type.startsWith("__")) counts[b.type] = (counts[b.type] || 0) + 1;
    });
    return Object.entries(counts).filter(([, n]) => n > 1).map(([type, count]) => ({ type, count }));
  }
  function calculateSchemaScore(blocks, missing, pageType, foundTypes, graphIssues, consistencyIssues, plausibilityIssues) {
    let score = 50;
    const reqs = SCHEMA_REQUIREMENTS[pageType] || SCHEMA_REQUIREMENTS.generic;
    const nonInt = blocks.filter((b) => !b.type.startsWith("__"));
    const reqCount = reqs.required.length;
    if (reqCount > 0) {
      const satReq = reqs.required.filter(
        (t) => foundTypes.has(t) || t === "Article" && (foundTypes.has("BlogPosting") || foundTypes.has("NewsArticle"))
      ).length;
      score += satReq / reqCount * 25;
    } else {
      score += 15;
    }
    const recCount = reqs.recommended.length;
    if (recCount > 0) {
      score += reqs.recommended.filter((t) => foundTypes.has(t)).length / recCount * 15;
    }
    if (nonInt.length > 0) {
      const QUALITY_WEIGHT = { valid_rich: 1, valid_incomplete: 0.6, invalid: 0.1 };
      const qualitySum = nonInt.reduce((sum, b) => sum + (QUALITY_WEIGHT[b.status] ?? 0.1), 0);
      const qualityAvg = qualitySum / nonInt.length;
      score += qualityAvg * 20;
    } else {
      score -= 10;
    }
    const inappropriateCount = nonInt.filter((b) => b.placement === "inappropriate").length;
    score -= Math.min(inappropriateCount, 5) * 4;
    score -= missing.filter((m) => m.impact === "high").length * 15;
    score -= (graphIssues || []).filter((i) => i.type === "broken_reference").length * 3;
    score -= (graphIssues || []).filter((i) => i.type === "duplicate_id").length * 2;
    score -= (consistencyIssues || []).filter((i) => i.type === "phone_country_mismatch").length * 5;
    score -= (consistencyIssues || []).filter((i) => i.type === "url_domain_mismatch").length * 5;
    score -= (plausibilityIssues || []).filter((i) => i.type === "template_default_hours").length * 8;
    score -= (plausibilityIssues || []).filter(
      (i) => ["future_founding_date", "rating_out_of_bounds", "future_published"].includes(i.type)
    ).length * 4;
    return Math.max(0, Math.min(100, Math.round(score)));
  }
  function makeBlock(type, format, raw, severity, placement) {
    const block = {
      type,
      format,
      raw,
      status: severity.status,
      placement,
      missingRichProperties: severity.missingRichProperties,
      errors: severity.errors,
      warnings: severity.warnings,
      missingRequired: severity.missingRequired,
      missingRecommended: severity.missingRecommended,
      // Per-block issue arrays — always present as empty arrays.
      // analyzeSchema back-propagates top-level issues here after all layers run.
      graphIssues: [],
      consistencyIssues: [],
      plausibilityIssues: [],
      // Backward-compatible alias consumed by existing popup / actionPlan code
      validation: {
        valid: severity.status !== "invalid",
        errors: severity.errors,
        warnings: severity.warnings,
        missingRequired: severity.missingRequired,
        missingRecommended: severity.missingRecommended
      }
    };
    Object.defineProperty(block, "valid", {
      get() {
        return this.status !== "invalid";
      },
      enumerable: false,
      configurable: true
    });
    return block;
  }
  function makeErrorBlock(format, raw, errMsg) {
    return {
      type: "__invalid",
      format,
      raw,
      status: "invalid",
      placement: "appropriate",
      missingRichProperties: [],
      errors: [errMsg],
      warnings: [],
      missingRequired: [],
      missingRecommended: [],
      graphIssues: [],
      consistencyIssues: [],
      plausibilityIssues: [],
      validation: { valid: false, errors: [errMsg], warnings: [], missingRequired: [], missingRecommended: [] }
    };
  }
  function normalizeTypes(type) {
    if (!type) return [];
    return (Array.isArray(type) ? type : [type]).filter((t) => typeof t === "string").map((t) => t.replace(/^(https?:\/\/)?schema\.org\//i, ""));
  }
  function canonicalType(type) {
    return SCHEMA_TYPE_ALIASES[type] || type;
  }
  function extractSchemaTypeFromUrl(typeUrl) {
    if (!typeUrl) return null;
    const m = typeUrl.match(/schema\.org\/([^/]+)$/i);
    return m ? m[1] : typeUrl;
  }
  function flattenMicrodataProps(props) {
    const flat = {};
    Object.entries(props || {}).forEach(([key, values]) => {
      flat[key] = values.length === 1 ? values[0] : values;
    });
    return flat;
  }
  function directHasProperty(data, prop) {
    if (!data || typeof data !== "object") return false;
    if (data[prop] !== void 0 && data[prop] !== null && data[prop] !== "") return true;
    for (const val of Object.values(data)) {
      if (val && typeof val === "object" && !Array.isArray(val)) {
        if (val[prop] !== void 0 && val[prop] !== null && val[prop] !== "") return true;
      }
    }
    return false;
  }
  function hasProperty(data, prop) {
    if (directHasProperty(data, prop)) return true;
    const aliases = PROPERTY_ALIASES[prop];
    if (aliases) return aliases.some((alias) => directHasProperty(data, alias));
    return false;
  }
  function isValidDate(dateStr) {
    if (!dateStr) return false;
    return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)?)?$/.test(dateStr);
  }

  // ../ext/modules/contentScorer.js
  function scoreContent(pageData, pageType, schemaResults) {
    const isNews = (schemaResults?.found || []).some(
      (b) => b.type === "NewsArticle" || b.type === "NewsMediaOrganization"
    );
    const headingResult = analyzeHeadings(pageData.headings || [], pageType, pageData.title || "");
    const directAnswerResult = analyzeDirectAnswer(pageData.firstParagraph || "", pageData.title || "");
    const wordCountResult = analyzeWordCount(pageData.wordCount || 0, pageType);
    const semanticResult = analyzeSemanticHTML(pageData.semanticElements || {}, pageData.images || [], pageType, isNews);
    const entityResult = analyzeEntityDensity(pageData.mainText || "", pageData.wordCount || 0);
    const linksResult = analyzeInternalLinks(pageData.internalLinks || []);
    const imagesResult = analyzeImages(pageData.images || []);
    const weights = {
      headingHierarchy: 0.15,
      directAnswer: 0.15,
      wordCount: 0.2,
      semanticHTML: 0.15,
      entityDensity: 0.1,
      internalLinks: 0.1,
      images: 0.15
    };
    const overallScore = Math.round(
      headingResult.score * weights.headingHierarchy + directAnswerResult.score * weights.directAnswer + wordCountResult.score * weights.wordCount + semanticResult.score * weights.semanticHTML + entityResult.score * weights.entityDensity + linksResult.score * weights.internalLinks + imagesResult.score * weights.images
    );
    return {
      headingHierarchy: headingResult,
      directAnswer: directAnswerResult,
      wordCount: wordCountResult,
      semanticHTML: semanticResult,
      entityDensity: entityResult,
      internalLinks: linksResult,
      images: imagesResult,
      overallScore: Math.max(0, Math.min(100, overallScore))
    };
  }
  function analyzeHeadings(headings, pageType, title) {
    const issues = [];
    const structure = headings.map((h) => `H${h.level}`);
    const h1Count = headings.filter((h) => h.level === 1).length;
    const h2Count = headings.filter((h) => h.level === 2).length;
    let score = 100;
    if (h1Count === 0) {
      const hasStrongAlternate = pageType === "homepage" && title && title.trim().length > 0;
      if (hasStrongAlternate) {
        score -= 15;
        issues.push("No H1 tag \u2014 topic signal comes from <title> and og:title. Consider adding an <h1> for stronger AI topic extraction");
      } else {
        score -= 35;
        issues.push("No H1 found \u2014 add a single, descriptive H1 as the main topic signal");
      }
    } else if (h1Count > 1) {
      issues.push(`Multiple H1 tags found (${h1Count}) \u2014 use only one H1 per page`);
      score -= 20;
    }
    if (headings.length > 0 && h2Count === 0 && headings.length > 2) {
      issues.push("No H2 headings found \u2014 use H2 to define main content sections");
      score -= 15;
    }
    for (let i = 1; i < headings.length; i++) {
      const prev = headings[i - 1].level;
      const curr = headings[i].level;
      if (curr > prev + 1) {
        issues.push(`Heading level jump: H${prev} \u2192 H${curr} (skipped H${prev + 1})`);
        score -= 10;
        break;
      }
    }
    if (headings.length === 0) {
      issues.push("No headings found \u2014 add H1, H2, H3 structure to organize content for AI extraction");
      score = 20;
    }
    return {
      score: Math.max(0, score),
      h1Count,
      h2Count,
      totalHeadings: headings.length,
      structure: structure.slice(0, 20),
      headings: headings.slice(0, 20),
      issues
    };
  }
  function analyzeDirectAnswer(firstParagraph, title) {
    const text = firstParagraph || "";
    const words = text.trim().split(/\s+/).filter((w) => w.length > 0);
    const first60Words = words.slice(0, 60).join(" ");
    const hasDefinition = hasDefinitionPattern(first60Words) || hasDefinitionPattern(text.slice(0, 300));
    const titleWords = (title || "").split(/\s+/).filter((w) => w.length > 1).slice(0, 3).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const hasTopic = titleWords.length ? new RegExp(titleWords.join("|"), "i").test(text.slice(0, 200)) : false;
    let score = 50;
    if (hasDefinition) score += 35;
    if (hasTopic) score += 15;
    if (words.length < 20) score -= 20;
    return {
      score: Math.max(0, Math.min(100, score)),
      firstParagraph: text.slice(0, 200),
      hasDefinition,
      wordCount: words.length
    };
  }
  function hasDefinitionPattern(text) {
    if (!text) return false;
    return /[\w)\]"'’]\s+(is|are)\s+(a|an|the|one of)\s+\w+/i.test(text) || /\brefers to\b/i.test(text) || /\bis defined as\b/i.test(text) || /\bmeans\b/i.test(text) || /\bdescribes\b/i.test(text);
  }
  function analyzeWordCount(wordCount, pageType) {
    const benchmark = WORD_COUNT_BENCHMARKS[pageType] || WORD_COUNT_BENCHMARKS.generic;
    const { min, ideal_max, label } = benchmark;
    let score = 100;
    let status = "ideal";
    if (wordCount < min * 0.5) {
      status = "too_thin";
      score = 30;
    } else if (wordCount < min) {
      status = "thin";
      score = 60;
    } else if (wordCount <= ideal_max) {
      status = "ideal";
      score = 100;
    } else if (wordCount <= ideal_max * 1.5) {
      status = "long";
      score = 85;
    } else {
      status = "very_long";
      score = 70;
    }
    return {
      score,
      count: wordCount,
      benchmark: label,
      min,
      idealMax: ideal_max,
      status
    };
  }
  var ARTICLE_SEMANTIC_TYPES = /* @__PURE__ */ new Set(["blog_article"]);
  function analyzeSemanticHTML(elements, images, pageType, isNews = false) {
    const issues = [];
    let score = 0;
    const isArticlePage = ARTICLE_SEMANTIC_TYPES.has(pageType);
    if (isArticlePage) {
      if (elements.article >= 1) {
        score += 15;
      } else if (isNews) {
        score += 8;
      } else {
        issues.push("No <article> element \u2014 wrap main content in <article> for AI extraction");
      }
    } else {
      if (elements.article >= 1) score += 8;
      score += 7;
    }
    if (elements.main >= 1) score += 15;
    else issues.push("No <main> element \u2014 use <main> to identify primary content");
    if (elements.section >= 1) score += 10;
    if (isArticlePage) {
      if (elements.time >= 1) score += 15;
      else issues.push('No <time datetime=""> tag \u2014 add it to publication dates for AI date extraction');
    } else {
      if (elements.time >= 1) score += 15;
      else score += 8;
    }
    const imagesWithFigure = images.filter((img) => img.inFigure).length;
    if (isArticlePage) {
      if (images.length > 0 && imagesWithFigure > 0) {
        score += 15;
      } else if (images.length > 0) {
        issues.push("Images not wrapped in <figure> \u2014 use <figure> and <figcaption> for better AI image understanding");
      } else {
        score += 5;
      }
    } else {
      if (images.length > 0 && imagesWithFigure > 0) score += 15;
      else score += 8;
    }
    if (elements.details >= 1) score += 10;
    if (elements.nav >= 1 && elements.header >= 1) score += 10;
    if (elements.dfn >= 1) score += 5;
    score = Math.min(100, score);
    return {
      score,
      elements,
      issues
    };
  }
  function analyzeEntityDensity(text, wordCount) {
    if (!text || wordCount < 50) {
      return { score: 50, count: 0, density: 0, note: "Insufficient content for entity analysis" };
    }
    const properNounPattern = /(?<![.!?]\s)(?<!\n)\b[A-Z][a-zA-Z]{2,}\b/g;
    const quotedTerms = (text.match(/[""][^""]{2,30}[""]/g) || []).length;
    const linkedTerms = (text.match(/\[([^\]]+)\]\(/g) || []).length;
    const properNouns = (text.match(properNounPattern) || []).filter((w) => {
      const common = ["The", "This", "That", "These", "Those", "In", "On", "At", "For", "With", "By", "To", "A", "An"];
      return !common.includes(w);
    });
    const entityCount = properNouns.length + quotedTerms + linkedTerms;
    const density = wordCount > 0 ? entityCount / wordCount : 0;
    let score = 50;
    if (density >= 0.01 && density <= 0.05) score = 90;
    else if (density >= 5e-3) score = 70;
    else if (density > 0.05) score = 75;
    return {
      score,
      count: entityCount,
      density: Math.round(density * 1e3) / 1e3
    };
  }
  function analyzeInternalLinks(links) {
    const total = links.length;
    const descriptive = links.filter((l) => l.isDescriptive).length;
    const generic = total - descriptive;
    let score = 50;
    if (total === 0) {
      score = 20;
    } else if (total >= 3) {
      score = 70;
      if (descriptive >= total * 0.7) score = 90;
      else if (descriptive < total * 0.3) score -= 15;
    } else {
      score = 50;
      if (descriptive === total) score = 65;
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      count: total,
      descriptiveAnchors: descriptive,
      genericAnchors: generic
    };
  }
  function analyzeImages(images) {
    const total = images.length;
    if (total === 0) {
      return {
        score: 60,
        // neutral — no images isn't necessarily bad
        total: 0,
        withAlt: 0,
        qualityAlt: 0,
        lazyLoaded: 0,
        modernFormat: 0,
        inFigure: 0,
        issues: []
      };
    }
    const withAlt = images.filter((img) => img.hasAlt).length;
    const qualityAlt = images.filter((img) => img.altText && img.altText.length > 10 && !["image", "photo", "picture", "img"].includes(img.altText.toLowerCase())).length;
    const lazyLoaded = images.filter((img) => img.isLazy).length;
    const modernFormat = images.filter((img) => img.isModernFormat).length;
    const inFigure = images.filter((img) => img.inFigure).length;
    const issues = [];
    const missingAlt = total - withAlt;
    if (missingAlt > 0) issues.push(`${missingAlt} image(s) missing alt text \u2014 add descriptive alt text for AI image understanding`);
    const poorAlt = withAlt - qualityAlt;
    if (poorAlt > 0) issues.push(`${poorAlt} image(s) have generic/poor alt text \u2014 use descriptive, keyword-relevant alt text`);
    if (modernFormat === 0 && total > 0) issues.push("No WebP/AVIF images detected \u2014 convert to modern formats for faster load times");
    let score = 50;
    score += withAlt / total * 25;
    score += qualityAlt / total * 15;
    if (lazyLoaded > 0) score += 5;
    if (modernFormat > 0) score += 5;
    return {
      score: Math.max(0, Math.min(100, Math.round(score))),
      total,
      withAlt,
      qualityAlt,
      lazyLoaded,
      modernFormat,
      inFigure,
      images: images.slice(0, 20).map((img) => ({
        src: img.src ? img.src.split("/").pop().slice(0, 60) : "",
        alt: img.altText || "",
        hasAlt: img.hasAlt,
        isLazy: img.isLazy,
        isModernFormat: img.isModernFormat
      })),
      issues
    };
  }

  // ../ext/modules/eeatAnalyzer.js
  var EEAT_WEIGHTS = {
    // Default: general informational pages
    default: { author: 0.25, dates: 0.2, organization: 0.2, trust: 0.2, experience: 0.15 },
    blog_article: { author: 0.28, dates: 0.22, organization: 0.18, trust: 0.18, experience: 0.14 },
    // Product pages: commerce trust signals dominate; byline/dates irrelevant
    product_page: { author: 0, dates: 0, organization: 0.3, trust: 0.4, experience: 0.3 },
    // Category/listing pages: org identity and trust; no author/dates
    category_listing: { author: 0, dates: 0, organization: 0.4, trust: 0.35, experience: 0.25 },
    // Homepage: org and trust; no author/dates; experience signals for brand credibility
    homepage: { author: 0, dates: 0, organization: 0.4, trust: 0.35, experience: 0.25 },
    // Service page: some experience context useful; no byline/dates
    service_page: { author: 0, dates: 0, organization: 0.35, trust: 0.4, experience: 0.25 },
    // About page: author/org are very relevant; dates less so
    about_page: { author: 0.2, dates: 0.1, organization: 0.35, trust: 0.25, experience: 0.1 },
    // Contact page: org and trust are what matters
    contact_page: { author: 0, dates: 0, organization: 0.5, trust: 0.5, experience: 0 },
    // FAQ page: trust and org most relevant; some author/experience context helps
    faq_page: { author: 0.1, dates: 0.1, organization: 0.35, trust: 0.3, experience: 0.15 }
  };
  var AUTHOR_APPLICABLE = /* @__PURE__ */ new Set(["blog_article", "about_page", "faq_page"]);
  var DATES_APPLICABLE = /* @__PURE__ */ new Set(["blog_article", "faq_page", "about_page"]);
  function hasCommerceContext(pageType) {
    return pageType === "product_page" || pageType === "category_listing";
  }
  function isNewsPage(schemaBlocks) {
    return (schemaBlocks || []).some(
      (b) => b.type === "NewsArticle" || b.type === "NewsMediaOrganization"
    );
  }
  function analyzeEEAT(pageData, schemaResults, pageType) {
    const eeat = pageData.eeat || {};
    const pt = pageType || "generic";
    const authorResult = AUTHOR_APPLICABLE.has(pt) ? analyzeAuthor(eeat.author || {}, schemaResults) : { score: 50, notApplicable: true, issues: [] };
    const datesResult = DATES_APPLICABLE.has(pt) ? analyzeDates(eeat.dates || {}) : { score: 50, notApplicable: true, issues: [] };
    const newsPage = isNewsPage(schemaResults?.found || []);
    const organizationResult = analyzeOrganization(eeat.siteLinks || {}, schemaResults, pageData);
    const trustResult = analyzeTrust(pageData, pt, schemaResults);
    const experienceResult = hasCommerceContext(pt) ? analyzeCommerceExperience(pageData, schemaResults, pt) : analyzeExperience(pageData, newsPage, pt);
    const weights = EEAT_WEIGHTS[pt] || EEAT_WEIGHTS.default;
    const overallScore = Math.round(
      authorResult.score * weights.author + datesResult.score * weights.dates + organizationResult.score * weights.organization + trustResult.score * weights.trust + experienceResult.score * weights.experience
    );
    return {
      author: authorResult,
      dates: datesResult,
      organization: organizationResult,
      trust: trustResult,
      experience: experienceResult,
      overallScore: Math.max(0, Math.min(100, overallScore))
    };
  }
  function analyzeAuthor(authorData, schemaResults) {
    const { found, name, hasLink, hasBio } = authorData;
    const hasAuthorSchema = schemaResults?.found?.some(
      (s) => s.type === "Person" || s.raw && s.raw.author && typeof s.raw.author === "object" || s.raw && s.raw["@type"] === "Person"
    ) || false;
    let score = 20;
    const issues = [];
    if (found) {
      score += 25;
    } else {
      issues.push("No author byline detected \u2014 add a visible author name to establish expertise");
    }
    if (name && found) {
      score += 10;
    }
    if (hasLink) {
      score += 15;
    } else if (found) {
      issues.push("Author name found but not linked \u2014 add a link to the author bio page");
    }
    if (hasBio) {
      score += 20;
    } else if (found) {
      issues.push("No author bio detected \u2014 add credentials and expertise description");
    }
    if (hasAuthorSchema) {
      score += 10;
    } else if (found) {
      issues.push("No Person/Author schema found \u2014 add JSON-LD schema for the author");
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      found,
      name: name || null,
      hasLink,
      hasBio,
      hasSchema: hasAuthorSchema,
      issues
    };
  }
  function analyzeDates(dateData) {
    const { published, modified, hasTimeTag, visibleDate } = dateData;
    let score = 20;
    const issues = [];
    if (published) {
      score += 30;
      const publishDate = new Date(published);
      const now = /* @__PURE__ */ new Date();
      const ageMonths = (now - publishDate) / (1e3 * 60 * 60 * 24 * 30);
      if (ageMonths > 24) {
        issues.push(`Content published ${Math.floor(ageMonths / 12)} year(s) ago \u2014 consider updating for freshness signals`);
      }
    } else {
      issues.push("No datePublished found in schema \u2014 add publication date for AI freshness ranking");
    }
    if (modified) {
      score += 25;
    } else {
      issues.push("No dateModified found \u2014 add it to signal content freshness to AI systems");
    }
    if (hasTimeTag) {
      score += 15;
    } else {
      issues.push('No <time datetime=""> tag \u2014 wrap dates in <time> elements for machine-readable dates');
    }
    if (visibleDate) {
      score += 10;
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      published: published || null,
      modified: modified || null,
      hasTimeTag: !!hasTimeTag,
      visibleDate: visibleDate || null,
      issues
    };
  }
  function analyzeOrganization(siteLinks, schemaResults, pageData) {
    const { hasAboutLink, hasContactLink, hasPrivacyLink } = siteLinks;
    const hasOrgSchema = hasSchemaOfType(schemaResults?.found, "Organization") || false;
    let score = 20;
    const issues = [];
    if (hasOrgSchema) {
      score += 30;
    } else {
      issues.push("No Organization schema found \u2014 add it to establish brand identity for AI attribution");
    }
    if (hasAboutLink) {
      score += 20;
    } else {
      issues.push('No "About" page link detected in navigation \u2014 About pages increase E-E-A-T trust signals');
    }
    if (hasContactLink) {
      score += 15;
    } else {
      issues.push('No "Contact" page link detected \u2014 contact information is a trust signal for AI systems');
    }
    if (hasPrivacyLink) {
      score += 15;
    } else {
      issues.push("No Privacy Policy link detected \u2014 required for trust and often checked by AI crawlers");
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      schemaPresent: hasOrgSchema,
      aboutPageLinked: hasAboutLink,
      contactAccessible: hasContactLink,
      privacyPolicyLinked: hasPrivacyLink,
      issues
    };
  }
  function analyzeTrust(pageData, pageType, schemaResults) {
    const { isHttps, eeat } = pageData;
    let score = 30;
    const issues = [];
    if (isHttps) {
      score += 25;
    } else {
      issues.push("Page not served over HTTPS \u2014 switch to HTTPS immediately (critical trust signal)");
      score -= 20;
    }
    if (hasCommerceContext(pageType)) {
      const mainText = pageData.mainText || "";
      const hasReturnPolicy = /\b(return policy|returns|refund|money.back|easy returns|free returns)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
      if (hasReturnPolicy) {
        score += 20;
      } else {
        issues.push("No return policy signals detected \u2014 visible return/refund information is a key commerce trust signal");
      }
      const hasTrustBadge = /\b(secure checkout|ssl|money.back guarantee|verified|trusted|mcafee|norton|trustpilot|bbb accredited|safe checkout)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
      if (hasTrustBadge) {
        score += 20;
      } else {
        issues.push('No trust badge or security seal language detected \u2014 add "secure checkout" or payment trust indicators');
      }
      const hasSupportContact = eeat?.siteLinks?.hasContactLink || /\b(customer service|support|help|contact us|live chat|1-?800|toll.?free)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
      if (hasSupportContact) {
        score += 5;
      } else {
        issues.push("No customer support contact visible \u2014 add a support link or contact method near purchase actions");
      }
    } else {
      const externalCitationCount = eeat?.externalCitationCount || 0;
      const citationsPresent = eeat?.citationsPresent || false;
      if (externalCitationCount >= 5) {
        score += 25;
      } else if (externalCitationCount >= 2) {
        score += 15;
      } else if (externalCitationCount === 0) {
        issues.push("No external outbound links detected \u2014 cite authoritative sources to build E-E-A-T");
      } else {
        score += 5;
      }
      if (citationsPresent) {
        score += 20;
      } else {
        issues.push('No citation patterns detected ("according to", "study by") \u2014 reference sources explicitly');
      }
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      https: !!isHttps,
      issues
    };
  }
  function analyzeExperience(pageData, newsPage = false, pageType = "generic") {
    const firstPerson = pageData.eeat?.firstPerson || false;
    const images = pageData.images || [];
    const origin = pageData.origin || "";
    const originalImages = images.filter((img) => {
      if (!img.src) return false;
      try {
        const imgUrl = new URL(img.src, origin);
        return imgUrl.origin === origin;
      } catch (e) {
        return !img.src.startsWith("http");
      }
    }).length;
    const mainText = pageData.mainText || "";
    const caseStudyPattern = /\b(case study|our results|we achieved|data shows|we measured|A\/B test|experiment|we found that)\b/i;
    const hasCaseStudy = caseStudyPattern.test(mainText.slice(0, MAX_TEXT_SAMPLE));
    let score = 30;
    const issues = [];
    if (newsPage) {
      score += 17;
    } else if (pageType === "blog_article") {
      if (firstPerson) {
        score += 35;
      } else {
        issues.push('No first-person experience language detected ("I tested", "we found") \u2014 personal experience signals improve E-E-A-T');
      }
    } else {
      score += 17;
    }
    if (originalImages >= 3) {
      score += 20;
    } else if (originalImages >= 1) {
      score += 10;
    }
    if (hasCaseStudy) {
      score += 15;
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      firstPerson,
      originalImages,
      caseStudy: hasCaseStudy,
      issues
    };
  }
  function analyzeCommerceExperience(pageData, schemaResults, pageType) {
    const issues = [];
    let score = 30;
    const hasBrandSchema = schemaResults?.found?.some((s) => {
      if (hasSchemaOfType([s], "Organization")) return true;
      if (s.type === "Product" && s.raw?.brand) return true;
      return false;
    }) || false;
    if (hasBrandSchema) {
      score += 25;
    } else if (pageType === "product_page" || pageType === "category_listing") {
      issues.push("No Brand or Organization schema found \u2014 add brand schema to establish product identity for AI shopping panels");
    }
    const hasAggregateRating = schemaResults?.found?.some(
      (s) => s.type === "AggregateRating" || s.raw?.aggregateRating && typeof s.raw.aggregateRating === "object"
    ) || false;
    if (hasAggregateRating) {
      score += 30;
    } else if (pageType === "product_page") {
      issues.push("No AggregateRating schema found \u2014 customer ratings are a key trust signal for AI shopping features");
    }
    const images = pageData.images || [];
    const origin = pageData.origin || "";
    const originalImages = images.filter((img) => {
      if (!img.src) return false;
      try {
        const imgUrl = new URL(img.src, origin);
        return imgUrl.origin === origin;
      } catch (e) {
        return !img.src.startsWith("http");
      }
    }).length;
    if (originalImages >= 2) {
      score += 15;
    } else if (originalImages === 1) {
      score += 8;
    } else if (pageType === "product_page") {
      issues.push("No original product images detected \u2014 add self-hosted product images for better AI image recognition");
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      hasBrandSchema,
      hasAggregateRating,
      originalImages,
      issues
    };
  }
  var MAX_TEXT_SAMPLE = 1e4;

  // ../ext/modules/answerFormatChecker.js
  var SUMMARY_APPLICABLE_TYPES = /* @__PURE__ */ new Set(["blog_article"]);
  var DEFINITION_APPLICABLE_TYPES = /* @__PURE__ */ new Set([
    "blog_article",
    "faq_page",
    "about_page"
  ]);
  function checkAnswerFormat(pageData, schemaResults, pageType) {
    const { answerFormat, semanticElements } = pageData;
    const faqResult = analyzeFAQ(answerFormat, semanticElements, schemaResults);
    const howToResult = analyzeHowTo(answerFormat, semanticElements, schemaResults);
    const tableResult = analyzeTables(semanticElements, pageData.mainText || "");
    const summaryResult = analyzeSummary(answerFormat, pageType);
    const definitionResult = analyzeDefinitions(answerFormat, pageData.firstParagraph || "", pageType);
    const weights = { faq: 0.25, howTo: 0.2, tables: 0.15, summary: 0.2, definitions: 0.2 };
    const overallScore = Math.round(
      faqResult.score * weights.faq + howToResult.score * weights.howTo + tableResult.score * weights.tables + summaryResult.score * weights.summary + definitionResult.score * weights.definitions
    );
    return {
      faq: faqResult,
      howTo: howToResult,
      tables: tableResult,
      summary: summaryResult,
      definitions: definitionResult,
      overallScore: Math.max(0, Math.min(100, overallScore))
    };
  }
  function analyzeFAQ(answerFormat, semanticElements, schemaResults) {
    const faqHeadings = answerFormat?.faqHeadingsCount || 0;
    const detailsElements = semanticElements?.details || 0;
    const authoritativeFAQ = faqHeadings;
    const hasSchema = schemaResults?.found?.some((s) => s.type === "FAQPage") || false;
    let score = 0;
    const issues = [];
    if (authoritativeFAQ >= 2) {
      score += 40;
      if (authoritativeFAQ >= 3) score += 20;
      if (authoritativeFAQ >= 5) score += 10;
      if (!hasSchema) {
        issues.push(`${authoritativeFAQ} Q&A heading(s) detected but no FAQPage schema \u2014 add FAQPage JSON-LD to capture AI Overview traffic`);
        score = Math.max(0, score - 20);
      } else {
        score += 30;
      }
    } else if (authoritativeFAQ === 1) {
      score = hasSchema ? 60 : 40;
    } else {
      score = 40;
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      found: authoritativeFAQ,
      // headings only — no longer inflated by details
      headingBased: faqHeadings,
      detailsBased: detailsElements,
      // kept for display/diagnostic
      hasSchema,
      questions: answerFormat?.faqHeadings || [],
      issues
    };
  }
  function analyzeHowTo(answerFormat, semanticElements, schemaResults) {
    const orderedLists = semanticElements?.ol || 0;
    const hasSchema = schemaResults?.found?.some((s) => s.type === "HowTo") || false;
    let score = 40;
    const issues = [];
    if (orderedLists > 0) {
      score += 30;
      if (!hasSchema && orderedLists >= 2) {
        issues.push(`${orderedLists} ordered list(s) detected \u2014 consider adding HowTo schema for step-by-step content`);
      } else if (hasSchema) {
        score += 30;
      }
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      found: orderedLists > 0,
      steps: orderedLists,
      hasSchema,
      issues
    };
  }
  function analyzeTables(semanticElements, mainText) {
    const tableCount = semanticElements?.table || 0;
    const hasComparison = /\bvs\.?\b|\bversus\b|\bcompared to\b|\bdifferences? between\b/i.test(mainText.slice(0, 5e3));
    let score = 40;
    if (tableCount > 0) {
      score = 70;
    }
    if (hasComparison && tableCount > 0) {
      score = 90;
    } else if (hasComparison && tableCount === 0) {
      score = 55;
    }
    return {
      score: Math.max(0, Math.min(100, score)),
      found: tableCount,
      hasComparison: !!hasComparison
    };
  }
  function analyzeSummary(answerFormat, pageType) {
    if (!SUMMARY_APPLICABLE_TYPES.has(pageType)) {
      return { score: 50, found: false, recommendation: null, notApplicable: true };
    }
    const hasSummary = answerFormat?.hasSummarySection || false;
    return {
      score: hasSummary ? 80 : 20,
      found: hasSummary,
      recommendation: !hasSummary ? 'Add a "Key Takeaways", "Summary", or "TL;DR" section \u2014 AI systems frequently extract these for quick answers' : null
    };
  }
  function analyzeDefinitions(answerFormat, firstParagraph, pageType) {
    if (!DEFINITION_APPLICABLE_TYPES.has(pageType)) {
      return { score: 50, found: false, inFirstParagraph: false, recommendation: null, notApplicable: true };
    }
    const inFirstParagraph = answerFormat?.hasFirstParagraphDefinition || hasDefinitionPattern2(firstParagraph);
    let score = 30;
    if (inFirstParagraph) score = 80;
    return {
      score,
      found: inFirstParagraph,
      inFirstParagraph,
      recommendation: !inFirstParagraph ? 'Start with a clear definition: "[Topic] is a..." \u2014 AI systems extract this for featured snippets and AI Overviews' : null
    };
  }
  function hasDefinitionPattern2(text) {
    if (!text) return false;
    return /\b\w[\w\s]*?\s+is\s+(a|an|the)\s+\w+/i.test(text) || /\brefers to\b/i.test(text) || /\bis defined as\b/i.test(text) || /\bmeans\b/i.test(text);
  }

  // ../ext/modules/scoreEngine.js
  function calculateScore(results, pageType, url) {
    const weights = SCORING_WEIGHTS[pageType] || SCORING_WEIGHTS.default;
    const dimensions = {
      crawlerAccess: {
        score: results.crawler?.score ?? 50,
        weight: weights.crawlerAccess
      },
      schemaReadiness: {
        score: results.schema?.score ?? 50,
        weight: weights.schemaReadiness
      },
      contentExtractability: {
        score: results.content?.overallScore ?? 50,
        weight: weights.contentExtractability
      },
      eeatSignals: {
        score: results.eeat?.overallScore ?? 50,
        weight: weights.eeatSignals
      },
      answerFormat: {
        score: results.answerFormat?.overallScore ?? 50,
        weight: weights.answerFormat
      }
    };
    let overall = 0;
    for (const dim of Object.values(dimensions)) {
      dim.weighted = Math.round(dim.score * dim.weight * 10) / 10;
      overall += dim.weighted;
    }
    overall = Math.round(overall);
    overall = Math.max(0, Math.min(100, overall));
    const grade = getGrade(overall);
    return {
      overall,
      grade,
      dimensions,
      pageType,
      url,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  function getGrade(score) {
    if (score >= 90) return { grade: "A+", label: "Excellent", color: "#10b981" };
    if (score >= 80) return { grade: "A", label: "Very Good", color: "#22c55e" };
    if (score >= 70) return { grade: "B", label: "Good", color: "#84cc16" };
    if (score >= 60) return { grade: "C", label: "Needs Work", color: "#eab308" };
    if (score >= 50) return { grade: "D", label: "Poor", color: "#f97316" };
    return { grade: "F", label: "Critical", color: "#ef4444" };
  }

  // ../ext/utils/schemaTemplates.js
  function generateSchemaTemplate(type, pageData) {
    const generators = {
      Article: generateArticleSchema,
      BlogPosting: generateArticleSchema,
      NewsArticle: (d) => generateArticleSchema(d, "NewsArticle"),
      Organization: generateOrganizationSchema,
      Product: generateProductSchema,
      FAQPage: generateFAQPageSchema,
      HowTo: generateHowToSchema,
      Service: generateServiceSchema,
      BreadcrumbList: generateBreadcrumbSchema,
      WebSite: generateWebSiteSchema,
      Person: generatePersonSchema,
      LocalBusiness: generateLocalBusinessSchema
    };
    const generator = generators[type];
    if (!generator) return null;
    try {
      return generator(pageData);
    } catch (e) {
      return null;
    }
  }
  function generateArticleSchema(pageData, type = "Article") {
    const eeat = pageData.eeat || {};
    const author = eeat.author || {};
    const dates = eeat.dates || {};
    return {
      "@context": "https://schema.org",
      "@type": type,
      "headline": pageData.title || "",
      "description": pageData.metaDescription || "",
      "image": pageData.ogImage || "",
      "datePublished": dates.published || formatDate(/* @__PURE__ */ new Date()),
      "dateModified": dates.modified || dates.published || formatDate(/* @__PURE__ */ new Date()),
      "author": {
        "@type": "Person",
        "name": author.name || "",
        "url": ""
      },
      "publisher": {
        "@type": "Organization",
        "name": pageData.ogSiteName || "",
        "logo": {
          "@type": "ImageObject",
          "url": ""
        }
      },
      "mainEntityOfPage": {
        "@type": "WebPage",
        "@id": pageData.url || ""
      },
      "wordCount": pageData.wordCount || 0,
      "url": pageData.canonicalUrl || pageData.url || ""
    };
  }
  function generateOrganizationSchema(pageData) {
    const siteName = pageData.ogSiteName || extractSiteName(pageData.url || "");
    return {
      "@context": "https://schema.org",
      "@type": "Organization",
      "name": siteName,
      "url": pageData.origin || "",
      "logo": {
        "@type": "ImageObject",
        "url": `${pageData.origin || ""}/logo.png`
      },
      "description": pageData.metaDescription || "",
      "sameAs": []
    };
  }
  function generateProductSchema(pageData) {
    return {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": pageData.title || "",
      "description": pageData.metaDescription || "",
      "image": pageData.ogImage || "",
      "url": pageData.canonicalUrl || pageData.url || "",
      "brand": {
        "@type": "Brand",
        "name": pageData.ogSiteName || ""
      },
      "offers": {
        "@type": "Offer",
        "priceCurrency": "USD",
        "price": "",
        "availability": "https://schema.org/InStock",
        "url": pageData.canonicalUrl || pageData.url || ""
      }
    };
  }
  function generateFAQPageSchema(pageData) {
    const questions = pageData.answerFormat?.faqHeadings || [];
    const mainEntity = questions.length > 0 ? questions.slice(0, 5).map((q) => ({
      "@type": "Question",
      "name": q,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Answer goes here..."
      }
    })) : [
      {
        "@type": "Question",
        "name": "What is [Your Topic]?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Answer goes here..."
        }
      }
    ];
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": mainEntity
    };
  }
  function generateHowToSchema(pageData) {
    return {
      "@context": "https://schema.org",
      "@type": "HowTo",
      "name": pageData.title || "",
      "description": pageData.metaDescription || "",
      "image": pageData.ogImage || "",
      "step": [
        {
          "@type": "HowToStep",
          "name": "Step 1",
          "text": "Description of first step...",
          "position": 1
        },
        {
          "@type": "HowToStep",
          "name": "Step 2",
          "text": "Description of second step...",
          "position": 2
        }
      ]
    };
  }
  function generateServiceSchema(pageData) {
    const siteName = pageData.ogSiteName || extractSiteName(pageData.url || "");
    return {
      "@context": "https://schema.org",
      "@type": "Service",
      "name": pageData.title || "",
      "description": pageData.metaDescription || "",
      "provider": {
        "@type": "Organization",
        "name": siteName,
        "url": pageData.origin || ""
      },
      "url": pageData.canonicalUrl || pageData.url || "",
      "serviceType": "",
      "areaServed": "Worldwide"
    };
  }
  function generateBreadcrumbSchema(pageData) {
    const url = pageData.url || "";
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const items = [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": pageData.origin || ""
      }
    ];
    let cumPath = pageData.origin || "";
    parts.forEach((part, idx) => {
      cumPath += "/" + part;
      items.push({
        "@type": "ListItem",
        "position": idx + 2,
        "name": toTitleCase(part.replace(/-/g, " ")),
        "item": cumPath
      });
    });
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": items
    };
  }
  function generateWebSiteSchema(pageData) {
    const siteName = pageData.ogSiteName || extractSiteName(pageData.url || "");
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": siteName,
      "url": pageData.origin || "",
      "potentialAction": {
        "@type": "SearchAction",
        "target": {
          "@type": "EntryPoint",
          "urlTemplate": `${pageData.origin || ""}/?s={search_term_string}`
        },
        "query-input": "required name=search_term_string"
      }
    };
  }
  function generatePersonSchema(pageData) {
    const author = pageData.eeat?.author || {};
    return {
      "@context": "https://schema.org",
      "@type": "Person",
      "name": author.name || "",
      "url": "",
      "description": author.bioText || "",
      "jobTitle": "",
      "sameAs": []
    };
  }
  function generateLocalBusinessSchema(pageData) {
    const siteName = pageData.ogSiteName || extractSiteName(pageData.url || "");
    return {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      "name": siteName,
      "url": pageData.origin || "",
      "description": pageData.metaDescription || "",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "",
        "addressLocality": "",
        "addressRegion": "",
        "postalCode": "",
        "addressCountry": "US"
      },
      "telephone": "",
      "email": ""
    };
  }
  function formatDate(date) {
    return date.toISOString().split("T")[0];
  }
  function extractSiteName(url) {
    try {
      const hostname = new URL(url).hostname;
      return hostname.replace(/^www\./, "").split(".")[0];
    } catch (e) {
      return "";
    }
  }
  function toTitleCase(str) {
    return str.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // ../ext/modules/actionPlan.js
  var CHECK_APPLICABILITY = {
    // Content checks
    content_definition_first_para: ["blog_article", "about_page"],
    content_article_element: ["blog_article"],
    content_figure_wrapping: ["blog_article"],
    content_time_tag: ["blog_article"],
    // Answer-format checks
    answerformat_summary_section: ["blog_article"],
    answerformat_how_to_steps: ["blog_article"],
    answerformat_direct_definition: ["blog_article", "faq_page", "about_page"],
    // E-E-A-T checks — editorial
    eeat_author_byline: ["blog_article", "about_page"],
    eeat_dates_published: ["blog_article"],
    eeat_first_person_experience: ["blog_article"],
    eeat_citations: ["blog_article", "about_page"],
    // E-E-A-T checks — commerce only (never fire on SaaS homepages/service pages)
    eeat_return_policy_signals: ["product_page", "category_listing"],
    eeat_trust_badges: ["product_page", "category_listing"],
    eeat_support_contact: ["product_page", "category_listing"]
  };
  function isCheckApplicable(checkId, pageType) {
    const types = CHECK_APPLICABILITY[checkId] || ["all"];
    return types.includes("all") || types.includes(pageType);
  }
  function generateActionPlan(results, pageType, pageData) {
    const recommendations = [];
    collectCrawlerRecs(results.crawler, recommendations);
    collectSchemaRecs(results.schema, recommendations, pageData, pageType);
    collectContentRecs(results.content, recommendations, pageType, results.schema);
    collectEEATRecs(results.eeat, recommendations);
    collectAnswerFormatRecs(results.answerFormat, recommendations, results.schema, pageType);
    const seen = /* @__PURE__ */ new Set();
    const deduped = recommendations.filter((r) => {
      if (seen.has(r.title)) return false;
      seen.add(r.title);
      return true;
    });
    const filtered = deduped.filter(
      (r) => !r.pageTypes || r.pageTypes.includes("all") || r.pageTypes.includes(pageType)
    );
    const priorityOrder = { critical: 0, high: 1, quick_win: 2, nice_to_have: 3 };
    const effortOrder = { low: 0, medium: 1, high: 2 };
    filtered.sort((a, b) => {
      const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      const iDiff = b.estimatedImpact - a.estimatedImpact;
      if (iDiff !== 0) return iDiff;
      return effortOrder[a.effort] - effortOrder[b.effort];
    });
    return filtered.slice(0, 12);
  }
  function collectCrawlerRecs(crawlerResults, recs) {
    if (!crawlerResults) return;
    const blockedCrawlers = (crawlerResults.crawlers || []).filter((c) => c.status === "blocked");
    if (blockedCrawlers.length > 0) {
      const criticalBots = blockedCrawlers.filter(
        (c) => ["OpenAI", "Anthropic", "Google", "Perplexity"].includes(c.org)
      );
      if (criticalBots.length > 0) {
        recs.push({
          priority: "critical",
          category: "crawler",
          title: `Unblock ${criticalBots.length} critical AI crawler(s): ${criticalBots.map((c) => c.crawler).join(", ")}`,
          description: `${criticalBots.length} major AI crawler(s) are blocked by your robots.txt. This prevents ChatGPT, Claude, Perplexity, and/or Gemini from indexing your content for AI search results.`,
          fix: `In your robots.txt, find and remove or modify the Disallow rules for these crawlers:
${criticalBots.map((c) => `  - ${c.crawler} (${c.org}): ${c.details || "see robots.txt"}`).join("\n")}

Or add explicit Allow rules:
${criticalBots.map((c) => `User-agent: ${c.crawler}
Allow: /`).join("\n\n")}`,
          estimatedImpact: 20,
          effort: "low",
          pageTypes: ["all"],
          scope: "site",
          siteResource: "/robots.txt"
        });
      }
      const otherBlocked = blockedCrawlers.filter(
        (c) => !["OpenAI", "Anthropic", "Google", "Perplexity"].includes(c.org)
      );
      if (otherBlocked.length > 0) {
        recs.push({
          priority: "high",
          category: "crawler",
          title: `Unblock ${otherBlocked.length} additional AI crawler(s)`,
          description: `${otherBlocked.length} AI crawler(s) from Apple, Meta, ByteDance, and others are blocked. These affect Apple Intelligence, Meta AI, and TikTok AI visibility.`,
          fix: `Review your robots.txt for these crawlers:
${otherBlocked.map((c) => `- ${c.crawler} (${c.org})`).join("\n")}`,
          estimatedImpact: 8,
          effort: "low",
          pageTypes: ["all"],
          scope: "site",
          siteResource: "/robots.txt"
        });
      }
    }
    if (crawlerResults.llmsTxt && !crawlerResults.llmsTxt.found) {
      recs.push({
        priority: "high",
        category: "crawler",
        title: "Create an llms.txt file to guide AI crawlers",
        description: `The llms.txt standard allows you to tell AI systems exactly what content to use and how to represent your site. It's emerging as the "robots.txt for AI" and early adoption is a competitive advantage.`,
        fix: `Create /llms.txt at your domain root with this structure:

# Your Site Name

> Brief description of your site and what it does.

## Key Pages
- [Homepage](https://yoursite.com/): Main site description
- [About](https://yoursite.com/about): Company information

## Documentation
- [Docs](https://yoursite.com/docs): Technical documentation`,
        estimatedImpact: 12,
        effort: "medium",
        pageTypes: ["all"],
        scope: "site",
        siteResource: "/llms.txt"
      });
    } else if (crawlerResults.llmsTxt && crawlerResults.llmsTxt.found && crawlerResults.llmsTxt.issues?.length > 0) {
      recs.push({
        priority: "quick_win",
        category: "crawler",
        title: `Fix ${crawlerResults.llmsTxt.issues.length} issue(s) in your llms.txt file`,
        description: `Your llms.txt file exists but has validation issues: ${crawlerResults.llmsTxt.issues.join("; ")}`,
        fix: `Fix these issues in your llms.txt:
${crawlerResults.llmsTxt.issues.map((i) => `- ${i}`).join("\n")}`,
        estimatedImpact: 5,
        effort: "low",
        pageTypes: ["all"],
        scope: "site",
        siteResource: "/llms.txt"
      });
    }
    if (crawlerResults.sitemap) {
      if (!crawlerResults.sitemap.found) {
        recs.push({
          priority: "high",
          category: "crawler",
          title: "Create an XML sitemap",
          description: "No XML sitemap was found (checked robots.txt, /sitemap.xml and /sitemap_index.xml). A sitemap helps AI crawlers and search engines discover all your pages efficiently.",
          fix: "Generate an XML sitemap and submit it at /sitemap.xml. Add a reference in robots.txt:\n\nSitemap: https://yoursite.com/sitemap.xml",
          estimatedImpact: 8,
          effort: "medium",
          pageTypes: ["all"],
          scope: "site",
          siteResource: "/sitemap.xml"
        });
      } else if (crawlerResults.sitemap.currentPageIncluded === false) {
        recs.push({
          priority: "quick_win",
          category: "crawler",
          title: "Add current page URL to your XML sitemap",
          description: "Your sitemap was found and fully checked, but neither this URL nor its canonical URL is listed in it. This page may not be crawled efficiently by AI search engines.",
          fix: "Add this page's canonical URL to your XML sitemap.",
          estimatedImpact: 4,
          effort: "low",
          pageTypes: ["all"],
          scope: "site",
          siteResource: "/sitemap.xml"
        });
      }
    }
  }
  function collectSchemaRecs(schemaResults, recs, pageData, pageType) {
    if (!schemaResults) return;
    const blocks = schemaResults.blocks || schemaResults.found || [];
    const criticalMissing = (schemaResults.missing || []).filter((m) => m.impact === "high");
    criticalMissing.forEach((missing) => {
      if (missing.type === "FAQPage" && pageType !== "faq_page") return;
      const template = generateSchemaTemplate(missing.type, pageData);
      recs.push({
        id: `schema_missing_required_${missing.type}`,
        priority: "critical",
        category: "schema",
        title: `Add missing ${missing.type} schema`,
        description: missing.reason,
        fix: template ? `Add the following JSON-LD to your page's <head>:

\`\`\`json
${JSON.stringify(template, null, 2)}
\`\`\`` : `Add ${missing.type} JSON-LD schema to your page's <head> section.`,
        estimatedImpact: 15,
        effort: "medium",
        pageTypes: ["all"],
        schemaType: missing.type,
        schemaTemplate: template
      });
    });
    const recommendedMissing = (schemaResults.missing || []).filter((m) => m.impact === "medium");
    recommendedMissing.slice(0, 3).forEach((missing) => {
      if (missing.type === "BreadcrumbList" && pageType === "homepage") return;
      if (missing.type === "FAQPage" && pageType !== "faq_page") return;
      const template = generateSchemaTemplate(missing.type, pageData);
      recs.push({
        id: `schema_missing_recommended_${missing.type}`,
        priority: "high",
        category: "schema",
        title: `Add recommended ${missing.type} schema`,
        description: missing.reason,
        fix: template ? `Add to your page's <head>:

\`\`\`json
${JSON.stringify(template, null, 2)}
\`\`\`` : `Add ${missing.type} JSON-LD schema to improve AI understanding.`,
        estimatedImpact: 8,
        effort: "medium",
        pageTypes: ["all"],
        schemaType: missing.type,
        schemaTemplate: template
      });
    });
    const invalidBlocks = blocks.filter(
      (s) => s.status === "invalid" && !s.type.startsWith("__") && s.errors?.length > 0 && s.placement !== "inappropriate"
    );
    invalidBlocks.forEach((schema) => {
      recs.push({
        id: `schema_invalid_${schema.type}`,
        priority: "high",
        category: "schema",
        title: `Fix ${schema.errors.length} error(s) in your ${schema.type} schema`,
        description: `Your ${schema.type} schema has validation errors that may prevent AI systems from using it:
${schema.errors.join("\n")}`,
        fix: `Fix these issues in your ${schema.type} JSON-LD:
${schema.errors.map((e) => `- ${e}`).join("\n")}`,
        estimatedImpact: 10,
        effort: "low",
        pageTypes: ["all"]
      });
    });
    const incompleteBlocks = blocks.filter(
      (s) => s.status === "valid_incomplete" && !s.type.startsWith("__") && s.missingRichProperties?.length > 0
    );
    if (incompleteBlocks.length > 0) {
      const top = incompleteBlocks[0];
      const props = top.missingRichProperties.slice(0, 5);
      const isOrgSchema = ["Organization", "LocalBusiness", "Corporation", "NGO"].includes(top.type);
      recs.push({
        id: `schema_valid_incomplete_${top.type}`,
        priority: "quick_win",
        category: "schema",
        title: `Enrich ${top.type} schema for rich result eligibility`,
        description: `Your ${top.type} schema is structurally valid but missing ${props.length} propert${props.length === 1 ? "y" : "ies"} needed for Google rich results and AI citations: ${props.join(", ")}.`,
        fix: `Add these properties to your ${top.type} schema:
${props.map((p) => `  "${p}": "..."`).join("\n")}`,
        estimatedImpact: 7,
        effort: "low",
        pageTypes: ["all"],
        ...isOrgSchema ? { scope: "site", siteResource: "Organization schema" } : {}
      });
    }
    const inappropriateBlocks = blocks.filter(
      (s) => s.placement === "inappropriate" && !s.type.startsWith("__")
    );
    if (inappropriateBlocks.length > 0) {
      const types = [...new Set(inappropriateBlocks.map((s) => s.type))].join(", ");
      recs.push({
        id: "schema_inappropriate_placement",
        priority: "high",
        category: "schema",
        title: `Remove misplaced schema type${inappropriateBlocks.length > 1 ? "s" : ""}: ${types}`,
        description: `${types} schema ${inappropriateBlocks.length > 1 ? "types are" : "is"} not appropriate for this page type. Mismatched schema confuses AI indexers about what the page is about and can suppress rich results.`,
        fix: `Remove the ${types} JSON-LD block${inappropriateBlocks.length > 1 ? "s" : ""} from this page. Replace with the schema type recommended for this page type (see Schema tab for suggestions).`,
        estimatedImpact: 8,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const brokenRefs = (schemaResults.graphIssues || []).filter((i) => i.type === "broken_reference");
    if (brokenRefs.length > 0) {
      recs.push({
        id: "schema_broken_reference",
        priority: "high",
        category: "schema",
        title: `Fix ${brokenRefs.length} broken @id reference${brokenRefs.length > 1 ? "s" : ""} in JSON-LD`,
        description: `Your schema graph references ${brokenRefs.length} @id value${brokenRefs.length > 1 ? "s" : ""} that are never defined on this page. AI indexers that walk your schema graph will silently fail on these references.`,
        fix: `Check these @id references and either define the referenced entity on the page or remove the reference:
${brokenRefs.map((i) => `- ${i.id}`).join("\n")}`,
        estimatedImpact: 6,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const dupIds = (schemaResults.graphIssues || []).filter((i) => i.type === "duplicate_id");
    if (dupIds.length > 0) {
      recs.push({
        id: "schema_duplicate_id",
        priority: "quick_win",
        category: "schema",
        title: `Fix ${dupIds.length} duplicate @id declaration${dupIds.length > 1 ? "s" : ""}`,
        description: `The same @id string is declared in multiple schema blocks: ${dupIds.map((i) => i.id).join(", ")}. Duplicate @ids create ambiguity in your schema graph.`,
        fix: `Give each entity a unique @id, or merge the duplicate blocks into one:
${dupIds.map((i) => `- "${i.id}" appears more than once`).join("\n")}`,
        estimatedImpact: 4,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const isolatedEntities = (schemaResults.graphIssues || []).filter((i) => i.type === "isolated_entity");
    if (isolatedEntities.length > 0) {
      const first = isolatedEntities[0];
      recs.push({
        id: "schema_isolated_entity",
        priority: "quick_win",
        category: "schema",
        title: `Link isolated ${first.schemaType} entity "${first.id}" into the schema graph`,
        description: `Your ${first.schemaType} entity defines @id "${first.id}" but no other schema block references it. Isolated entities don't contribute to your schema graph \u2014 AI indexers ignore unreachable nodes.`,
        fix: `Reference this entity from the appropriate property on your main schema block.
For example, if this is an author: add "author": { "@id": "${first.id}" } to your Article/BlogPosting schema.
If it's your publisher/brand Organization, add "publisher": { "@id": "${first.id}" }.`,
        estimatedImpact: 5,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const multipleServices = (schemaResults.consistencyIssues || []).filter((i) => i.type === "multiple_service_entities");
    if (multipleServices.length > 0) {
      const { count } = multipleServices[0];
      recs.push({
        id: "schema_multiple_service_entities",
        priority: "high",
        category: "schema",
        title: `Consolidate ${count} Service schemas \u2014 homepage should use Organization instead`,
        description: `${count} separate Service schema blocks on the homepage dilute the Organization/WebSite signal that AI indexers expect on a homepage. This pattern (one Service block per service card) typically originates from a page-builder template and confuses crawlers about what type of page this is.`,
        fix: `Remove the individual Service JSON-LD blocks from the homepage. Instead:
1. Add your services as a hasOfferCatalog on your Organization schema:
   "hasOfferCatalog": { "@type": "OfferCatalog", "name": "Our Services" }
2. Or create dedicated service sub-pages and let each carry its own Service schema.`,
        estimatedImpact: 9,
        effort: "medium",
        pageTypes: ["homepage"]
      });
    }
    const phoneMismatch = (schemaResults.consistencyIssues || []).filter((i) => i.type === "phone_country_mismatch");
    if (phoneMismatch.length > 0) {
      recs.push({
        id: "schema_phone_country_mismatch",
        priority: "high",
        category: "schema",
        title: "Fix phone country code mismatch across schema blocks",
        description: phoneMismatch[0].detail + ". Mixed country codes in your schema tell AI systems your contact data is inconsistent, reducing trust score.",
        fix: `Ensure all telephone properties use the same country code format. Found:
${(phoneMismatch[0].values || []).map((v) => `- ${v}`).join("\n")}`,
        estimatedImpact: 6,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const napIssues = (schemaResults.consistencyIssues || []).filter((i) => i.type.startsWith("nap_"));
    if (napIssues.length > 0) {
      recs.push({
        id: "schema_nap_consistency",
        priority: "high",
        category: "schema",
        title: `Make your LocalBusiness NAP match the page (${napIssues.length} issue${napIssues.length > 1 ? "s" : ""})`,
        description: "Local AI answers and map results rely on consistent Name, Address and Phone. Structured data that does not match visible page content can be ignored.",
        fix: napIssues.map((i) => `- ${i.detail}`).join("\n"),
        estimatedImpact: 7,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const urlMismatch = (schemaResults.consistencyIssues || []).filter((i) => i.type === "url_domain_mismatch");
    if (urlMismatch.length > 0) {
      recs.push({
        id: "schema_url_domain_mismatch",
        priority: "high",
        category: "schema",
        title: "Fix URL domain mismatch across schema blocks",
        description: urlMismatch[0].detail + ". Schema blocks pointing to different domains suggest copy-paste errors that confuse AI crawlers.",
        fix: `Update all schema url properties to use your canonical domain. Found:
${(urlMismatch[0].values || []).map((v) => `- ${v}`).join("\n")}`,
        estimatedImpact: 6,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const schemaPageMismatches = (schemaResults.consistencyIssues || []).filter((i) => i.type === "schema_url_mismatch");
    schemaPageMismatches.forEach((issue) => {
      recs.push({
        id: `schema_url_mismatch_${issue.schemaType}`,
        priority: "high",
        category: "schema",
        title: `${issue.schemaType} schema is on the wrong page`,
        description: issue.detail,
        fix: `Either move this ${issue.schemaType} JSON-LD block to ${issue.schemaUrl}, or change @type to WebPage if it is meant to describe the current page.`,
        estimatedImpact: 10,
        effort: "low",
        pageTypes: ["all"]
      });
    });
    const defaultHours = (schemaResults.plausibilityIssues || []).filter((i) => i.type === "template_default_hours");
    if (defaultHours.length > 0) {
      recs.push({
        id: "schema_template_default_hours",
        priority: "high",
        category: "schema",
        title: "Update placeholder opening hours in schema",
        description: defaultHours[0].detail + ". Placeholder values in production schema are a common trust signal failure that AI systems and Google may penalize.",
        fix: 'Replace the 00:00-12:00 placeholder with your actual business hours.\nExample format: "Mo-Fr 09:00-17:00", "Sa 10:00-15:00", "Su Closed"',
        estimatedImpact: 9,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const futureDates = (schemaResults.plausibilityIssues || []).filter(
      (i) => ["future_founding_date", "future_published"].includes(i.type)
    );
    if (futureDates.length > 0) {
      const d = futureDates[0];
      recs.push({
        id: `schema_${d.type}`,
        priority: "quick_win",
        category: "schema",
        title: `Fix future date in ${d.schemaType} schema`,
        description: d.detail,
        fix: `Update the ${d.type === "future_founding_date" ? "foundingDate" : "datePublished"} property in your ${d.schemaType} schema to the correct past or current date.`,
        estimatedImpact: 4,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const badRatings = (schemaResults.plausibilityIssues || []).filter(
      (i) => ["rating_out_of_bounds", "suspicious_rating"].includes(i.type)
    );
    if (badRatings.length > 0) {
      const r = badRatings[0];
      recs.push({
        id: `schema_${r.type}`,
        priority: r.type === "rating_out_of_bounds" ? "high" : "quick_win",
        category: "schema",
        title: `Fix ${r.type === "rating_out_of_bounds" ? "invalid" : "suspicious"} rating value in ${r.schemaType} schema`,
        description: r.detail,
        fix: r.type === "rating_out_of_bounds" ? `Ensure ratingValue is between worstRating and bestRating in your ${r.schemaType} schema. Current value: ${r.value}` : `Accumulate more genuine reviews before publishing a perfect rating schema. Google may suppress rich results for schemas with a perfect score and < 2 reviews.`,
        estimatedImpact: r.type === "rating_out_of_bounds" ? 8 : 3,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const pastEvents = (schemaResults.plausibilityIssues || []).filter((i) => i.type === "past_event_no_end");
    if (pastEvents.length > 0) {
      const e = pastEvents[0];
      recs.push({
        id: "schema_past_event_no_end",
        priority: "quick_win",
        category: "schema",
        title: `Update stale Event schema (startDate "${e.value}" is in the past)`,
        description: e.detail,
        fix: `Either update the Event schema to a future date, or add an endDate and set "eventStatus": "EventCancelled" / "EventPostponed" if the event has concluded. Stale past-event schemas with no endDate may be ignored by Google's event rich results.`,
        estimatedImpact: 4,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    if (schemaResults.speakable?.recommendation) {
      recs.push({
        id: "schema_speakable",
        priority: "nice_to_have",
        category: "schema",
        title: "Add Speakable schema markup",
        description: schemaResults.speakable.recommendation,
        fix: `Add Speakable schema to key content sections:
\`\`\`json
{
  "@context": "https://schema.org",
  "@type": "WebPage",
  "speakable": {
    "@type": "SpeakableSpecification",
    "cssSelector": ["h1", ".article-intro", "h2"]
  }
}
\`\`\``,
        estimatedImpact: 3,
        effort: "low",
        pageTypes: ["blog_article", "faq_page", "homepage"]
      });
    }
    const generatedIds = new Set(recs.map((r) => r.id).filter(Boolean));
    const allIssueTypes = [
      ...(schemaResults.graphIssues || []).map((i) => i.type),
      ...(schemaResults.consistencyIssues || []).map((i) => i.type),
      ...(schemaResults.plausibilityIssues || []).map((i) => i.type),
      ...(schemaResults.blocks || []).flatMap((b) => [
        ...(b.graphIssues || []).map((i) => i.type),
        ...(b.consistencyIssues || []).map((i) => i.type),
        ...(b.plausibilityIssues || []).map((i) => i.type)
      ])
    ];
    const unmapped = [...new Set(allIssueTypes)].filter(
      (t) => !Array.from(generatedIds).some((id) => id.includes(t))
    );
    if (unmapped.length > 0) {
      console.warn("[GEO Lens] Issue types detected but not surfaced in Action Plan:", unmapped);
    }
  }
  function collectContentRecs(contentResults, recs, pageType, schemaResults) {
    if (!contentResults) return;
    if (contentResults.headingHierarchy?.issues?.length > 0) {
      const hScore = contentResults.headingHierarchy.score;
      let headingPriority, headingImpact;
      if (hScore >= 80) {
        headingPriority = "nice_to_have";
        headingImpact = 2;
      } else if (hScore >= 60) {
        headingPriority = "quick_win";
        headingImpact = 5;
      } else {
        headingPriority = contentResults.headingHierarchy.h1Count === 0 ? "critical" : "high";
        headingImpact = 15;
      }
      recs.push({
        priority: headingPriority,
        category: "content",
        title: `Fix heading structure: ${contentResults.headingHierarchy.issues[0]}`,
        description: `Proper heading hierarchy is critical for AI content extraction. AI systems use headings to understand your content structure and generate summaries.`,
        fix: contentResults.headingHierarchy.issues.map((i) => `- ${i}`).join("\n"),
        estimatedImpact: headingImpact,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    const wc = contentResults.wordCount;
    if (wc && (wc.status === "too_thin" || wc.status === "thin")) {
      recs.push({
        priority: wc.status === "too_thin" ? "high" : "quick_win",
        category: "content",
        title: `Increase content depth (currently ${wc.count} words, ideal: ${wc.benchmark})`,
        description: `Thin content is less likely to be cited by AI systems. Pages with comprehensive coverage are significantly more likely to appear in AI-generated answers.`,
        fix: `Expand your content to at least ${wc.min} words. Add:
- Detailed explanations of key concepts
- FAQ section addressing common questions
- Examples and case studies
- Step-by-step instructions where applicable`,
        estimatedImpact: wc.status === "too_thin" ? 12 : 6,
        effort: "high",
        pageTypes: ["all"]
      });
    }
    const isNewsForContent = (schemaResults?.found || []).some(
      (b) => b.type === "NewsArticle" || b.type === "NewsMediaOrganization"
    );
    if (contentResults.directAnswer?.score < 50 && isCheckApplicable("content_definition_first_para", pageType) && !isNewsForContent) {
      recs.push({
        priority: "quick_win",
        category: "content",
        title: "Open with a direct definition in the first paragraph",
        description: 'AI systems extract definitions from the first paragraph for featured snippets and AI Overviews. Starting with "[Topic] is\u2026" dramatically increases the chance of being cited.',
        fix: 'Rewrite your opening paragraph to start with a clear definition:\n"[Your Topic] is a [definition]. It helps [audience] to [benefit]."\n\nExample: "Schema markup is a form of structured data that helps search engines and AI systems understand your page content more accurately."',
        estimatedImpact: 8,
        effort: "low",
        pageTypes: ["blog_article", "about_page"]
      });
    }
    if (contentResults.semanticHTML?.issues?.length > 0) {
      const topIssues = contentResults.semanticHTML.issues.slice(0, 3);
      recs.push({
        priority: "quick_win",
        category: "content",
        title: `Improve semantic HTML structure (${topIssues.length} issue${topIssues.length > 1 ? "s" : ""})`,
        description: "Semantic HTML elements help AI systems identify and extract content accurately.",
        fix: topIssues.map((i) => `- ${i}`).join("\n"),
        estimatedImpact: 6,
        effort: "medium",
        pageTypes: ["all"]
      });
    }
    if (contentResults.images?.issues?.length > 0) {
      recs.push({
        priority: "quick_win",
        category: "content",
        title: `Fix image optimization (${contentResults.images.issues[0]})`,
        description: "Image alt text helps AI systems understand visual content and improves accessibility and indexing.",
        fix: contentResults.images.issues.map((i) => `- ${i}`).join("\n"),
        estimatedImpact: 5,
        effort: "low",
        pageTypes: ["all"]
      });
    }
    if (contentResults.internalLinks?.count === 0) {
      recs.push({
        priority: "quick_win",
        category: "content",
        title: "Add internal links with descriptive anchor text",
        description: "Internal links with descriptive anchor text help AI systems understand your site structure and content relationships.",
        fix: 'Add 3-5 internal links in your main content using descriptive anchor text that describes the destination page (not "click here" or "read more").',
        estimatedImpact: 5,
        effort: "low",
        pageTypes: ["all"]
      });
    }
  }
  function collectEEATRecs(eeatResults, recs) {
    if (!eeatResults) return;
    const allIssues = [
      ...(eeatResults.author?.issues || []).map((i) => ({ issue: i, score: eeatResults.author?.score || 0, weight: 0.25 })),
      ...(eeatResults.dates?.issues || []).map((i) => ({ issue: i, score: eeatResults.dates?.score || 0, weight: 0.2 })),
      ...(eeatResults.organization?.issues || []).map((i) => ({ issue: i, score: eeatResults.organization?.score || 0, weight: 0.2 })),
      ...(eeatResults.trust?.issues || []).map((i) => ({ issue: i, score: eeatResults.trust?.score || 0, weight: 0.2 })),
      ...(eeatResults.experience?.issues || []).map((i) => ({ issue: i, score: eeatResults.experience?.score || 0, weight: 0.15 }))
    ];
    if (eeatResults.overallScore < 50) {
      const topIssues = allIssues.sort((a, b) => a.score - b.score).slice(0, 5);
      recs.push({
        priority: "high",
        category: "eeat",
        title: `Improve E-E-A-T signals (${5 - topIssues.length + topIssues.length} issues found)`,
        description: "E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness) signals are critical factors AI systems use when deciding whether to cite your content.",
        fix: topIssues.map((i) => `- ${i.issue}`).join("\n"),
        estimatedImpact: 10,
        effort: "medium",
        pageTypes: ["all"]
      });
    } else {
      const highValueIssues = allIssues.filter((i) => i.score < 60).slice(0, 3);
      highValueIssues.forEach(({ issue }) => {
        recs.push({
          priority: "quick_win",
          category: "eeat",
          title: issue.slice(0, 80),
          description: issue,
          fix: "See E-E-A-T details tab for specifics.",
          estimatedImpact: 4,
          effort: "medium",
          pageTypes: ["all"]
        });
      });
    }
    if (eeatResults.trust && !eeatResults.trust.https) {
      recs.push({
        priority: "critical",
        category: "eeat",
        title: "Switch to HTTPS immediately",
        description: "Your page is served over HTTP (not HTTPS). This is a critical trust failure that will cause AI systems and search engines to de-prioritize your content.",
        fix: "1. Obtain an SSL certificate (free via Let's Encrypt)\n2. Configure your server to serve HTTPS\n3. Set up 301 redirects from HTTP to HTTPS\n4. Update your canonical URL and sitemap",
        estimatedImpact: 25,
        effort: "high",
        pageTypes: ["all"]
      });
    }
  }
  function collectAnswerFormatRecs(answerFormatResults, recs, schemaResults, pageType) {
    if (!answerFormatResults) return;
    if (answerFormatResults.summary?.recommendation && isCheckApplicable("answerformat_summary_section", pageType)) {
      recs.push({
        priority: "high",
        category: "answer_format",
        title: 'Add a "Key Takeaways" or "Summary" section',
        description: 'AI systems frequently extract summary sections when generating answers. A concise "Key Takeaways" block at the top or end of your content dramatically increases the chance of being cited.',
        fix: 'Add a section with a heading like "Key Takeaways", "Summary", "TL;DR", or "In Brief" containing 3-5 bullet points summarizing the main insights. Place it at the top or bottom of your content.',
        estimatedImpact: 10,
        effort: "low",
        pageTypes: ["blog_article"]
      });
    }
    const isNewsForAnswerFormat = (schemaResults?.found || []).some(
      (b) => b.type === "NewsArticle" || b.type === "NewsMediaOrganization"
    );
    if (answerFormatResults.definitions?.recommendation && isCheckApplicable("answerformat_direct_definition", pageType) && !isNewsForAnswerFormat) {
      recs.push({
        priority: "quick_win",
        category: "answer_format",
        title: "Open with a direct definition in the first paragraph",
        description: 'AI systems extract opening definitions for featured snippets and AI Overviews. Starting with "[Topic] is\u2026" within the first 60 words significantly increases the chance of being cited.',
        fix: 'Rewrite your opening paragraph to lead with a clear, concise definition:\n"[Your Topic] is [definition]. It helps [audience] to [benefit]."\n\nExample: "Schema markup is a form of structured data that helps search engines and AI systems understand your page content accurately."',
        estimatedImpact: 7,
        effort: "low",
        pageTypes: ["blog_article", "faq_page", "about_page"]
      });
    }
    if (answerFormatResults.faq?.found >= 2 && !answerFormatResults.faq?.hasSchema) {
      const hasFAQRec = recs.some((r) => r.title?.includes("FAQPage"));
      if (!hasFAQRec) {
        recs.push({
          priority: "high",
          category: "answer_format",
          title: `Add FAQPage schema for ${answerFormatResults.faq.found} detected Q&A section(s)`,
          description: "Your page has FAQ-style content but no FAQPage schema. Adding this schema enables your Q&A content to appear directly in AI-generated answers and voice search results.",
          fix: "Add FAQPage JSON-LD to your page (use the Schema tab to generate it).",
          estimatedImpact: 12,
          effort: "medium",
          pageTypes: ["faq_page"]
        });
      }
    }
  }

  // bgmod.js
  var FETCH_TIMEOUT_MS2 = 5e3;
  var CAP_TEXT = 512 * 1024;
  var CAP_LLMS_FULL = 64 * 1024;
  var CAP_SITEMAP = 10 * 1024 * 1024;
  var MAX_SITEMAP_CANDIDATES = 8;
  var MAX_CHILD_SITEMAPS = 15;
  async function safeFetch(url, maxBytes = CAP_TEXT) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS2);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { "Accept": "text/plain,text/html,application/xml,*/*" }
      });
      const contentType = response.headers.get("content-type") || "";
      const { bytes, truncated } = await readCapped(response, maxBytes, controller);
      clearTimeout(timer);
      let data = bytes;
      if (data.length > 2 && data[0] === 31 && data[1] === 139) {
        data = await gunzip(data, maxBytes);
      }
      const text = new TextDecoder("utf-8").decode(data);
      return { ok: response.ok, status: response.status, text, url: response.url, contentType, truncated, error: null };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        status: 0,
        text: "",
        url,
        contentType: "",
        truncated: false,
        error: err.name === "AbortError" ? "timeout" : err.message
      };
    }
  }
  async function readCapped(response, maxBytes, controller) {
    if (!response.body) return { bytes: new Uint8Array(0), truncated: false };
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    let truncated = false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
      if (total >= maxBytes) {
        truncated = true;
        try {
          await reader.cancel();
        } catch (e) {
        }
        break;
      }
    }
    const bytes = new Uint8Array(Math.min(total, maxBytes));
    let offset = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, bytes.length - offset);
      bytes.set(c.subarray(0, take), offset);
      offset += take;
      if (offset >= bytes.length) break;
    }
    return { bytes, truncated };
  }
  async function gunzip(bytes, maxBytes) {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const { bytes: out } = await readCapped(new Response(stream), maxBytes);
      return out;
    } catch (e) {
      return bytes;
    }
  }
  function looksLikeHtml(res) {
    const head = (res.text || "").trimStart().slice(0, 200).toLowerCase();
    return /text\/html/i.test(res.contentType || "") || head.startsWith("<!doctype html") || head.startsWith("<html");
  }
  function validRobots(res) {
    return res.ok && !!res.text && !looksLikeHtml(res);
  }
  function sitemapKind(text) {
    if (!text) return null;
    const head = text.slice(0, 5e3);
    if (/<sitemapindex[\s>]/i.test(head)) return "index";
    if (/<urlset[\s>]/i.test(head)) return "urlset";
    return null;
  }
  function extractLocs(text) {
    const out = [];
    for (const m of text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*(.*?)\s*(?:\]\]>)?\s*<\/loc>/gi)) {
      out.push(m[1].trim().replace(/&amp;/g, "&"));
    }
    return out;
  }
  function normalizeUrl2(url) {
    try {
      const u = new URL(url);
      const path = u.pathname.replace(/\/$/, "") || "/";
      return `${u.host.replace(/^www\./, "")}${path}${u.search}`.toLowerCase();
    } catch (e) {
      return String(url).toLowerCase();
    }
  }
  function robotsSitemapUrls(robotsText) {
    const urls = [];
    for (const line of robotsText.split(/\r?\n/)) {
      const m = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
      if (m) urls.push(m[1]);
    }
    return urls;
  }
  function rankChildren(children, pageUrl) {
    let segs = [];
    try {
      segs = new URL(pageUrl).pathname.split("/").filter(Boolean).map((s) => s.toLowerCase());
    } catch (e) {
    }
    const score = (loc) => {
      const l = loc.toLowerCase();
      let s = 0;
      for (const seg of segs.slice(0, 2)) if (seg.length > 1 && l.includes(seg)) s += 3;
      if (/page|post|product|article|blog|news|categor|service/.test(l)) s += 1;
      if (/image|video|author|tag/.test(l)) s -= 1;
      return s;
    };
    return children.map((loc, i) => ({ loc, i, s: score(loc) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.loc);
  }
  async function discoverSitemaps(origin, robotsText, pageUrls) {
    const declared = robotsText ? robotsSitemapUrls(robotsText) : [];
    let subdir = [];
    try {
      const seg = new URL(pageUrls[0]).pathname.split("/").filter(Boolean)[0];
      if (seg && !seg.includes(".")) subdir = [`${origin}/${seg}/sitemap_index.xml`, `${origin}/${seg}/sitemap.xml`];
    } catch (e) {
    }
    const candidates = [.../* @__PURE__ */ new Set([...declared.slice(0, 4), `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, ...subdir])].slice(0, MAX_SITEMAP_CANDIDATES);
    const fetched = await Promise.all(candidates.map((u) => safeFetch(u, CAP_SITEMAP)));
    const valid = [];
    const unreadableDeclared = [];
    fetched.forEach((res, i) => {
      const kind = res.ok ? sitemapKind(res.text) : null;
      if (kind) valid.push({ url: res.url || candidates[i], kind, res });
      else if (declared.includes(candidates[i])) unreadableDeclared.push(candidates[i]);
    });
    const targets = new Set(pageUrls.filter(Boolean).map(normalizeUrl2));
    const seenUrlsets = /* @__PURE__ */ new Set();
    let urlCount = 0;
    let included = false;
    let incomplete = false;
    let isIndex = false;
    let childTotal = 0;
    let childChecked = 0;
    const scanUrlset = (url, text, truncated) => {
      if (seenUrlsets.has(url)) return;
      seenUrlsets.add(url);
      const locs = extractLocs(text);
      urlCount += locs.length;
      if (truncated) incomplete = true;
      if (!included && locs.some((l) => targets.has(normalizeUrl2(l)))) included = true;
    };
    const children = [];
    for (const v of valid) {
      if (v.kind === "urlset") scanUrlset(v.url, v.res.text, v.res.truncated);
      else {
        isIndex = true;
        children.push(...extractLocs(v.res.text));
        if (v.res.truncated) incomplete = true;
      }
    }
    const uniqueChildren = [...new Set(children)].filter((c) => !seenUrlsets.has(c));
    childTotal = uniqueChildren.length;
    if (!included && uniqueChildren.length) {
      const toCheck = rankChildren(uniqueChildren, pageUrls[0]).slice(0, MAX_CHILD_SITEMAPS);
      const childRes = await Promise.all(toCheck.map((u) => safeFetch(u, CAP_SITEMAP)));
      childRes.forEach((res, i) => {
        if (res.ok && sitemapKind(res.text) === "urlset") {
          childChecked++;
          scanUrlset(toCheck[i], res.text, res.truncated);
        } else {
          incomplete = true;
        }
      });
      if (toCheck.length < uniqueChildren.length) incomplete = true;
    }
    const found = valid.length > 0 || unreadableDeclared.length > 0;
    let currentPageIncluded;
    if (included) currentPageIncluded = true;
    else if (valid.length === 0 || incomplete) currentPageIncluded = null;
    else currentPageIncluded = false;
    return {
      found,
      url: valid[0]?.url || unreadableDeclared[0] || null,
      declaredInRobots: declared,
      readable: valid.length > 0,
      isSitemapIndex: isIndex,
      childSitemaps: childTotal,
      childSitemapsChecked: childChecked,
      urlCount,
      currentPageIncluded,
      error: found ? null : "not_found"
    };
  }

  // entry.js
  globalThis.__geoLensRun = async function(override) {
    const t0 = performance.now();
    const pageData = (
      // GEO Lens — Content Script
      // Injected into the active tab to extract DOM data for analysis.
      // IMPORTANT: Use __geoLens_ prefix for all globals to avoid conflicts.
      (function() {
        "use strict";
        const MAX_CHARS = 5e4;
        function extractPageData() {
          const url = window.location.href;
          const origin2 = window.location.origin;
          const pathname = window.location.pathname;
          return {
            url,
            origin: origin2,
            pathname,
            title: document.title || "",
            metaDescription: getMeta("description"),
            metaRobots: getMeta("robots"),
            metaKeywords: getMeta("keywords"),
            ogType: getOgMeta("og:type"),
            ogTitle: getOgMeta("og:title"),
            ogImage: getOgMeta("og:image"),
            ogSiteName: getOgMeta("og:site_name"),
            canonicalUrl: getCanonical(),
            lang: document.documentElement.lang || "",
            // Schema data
            jsonLdBlocks: extractJsonLd(),
            microdataItems: extractMicrodata(),
            // Heading structure
            headings: extractHeadings(),
            // Content
            mainText: extractMainText(),
            wordCount: 0,
            // computed below
            firstParagraph: extractFirstParagraph(),
            // Semantic HTML
            semanticElements: checkSemanticElements(),
            // Images (first 50 analysed; total counted separately)
            images: extractImages(),
            imageTotal: getMainContentEl().querySelectorAll("img").length,
            // Links
            internalLinks: extractInternalLinks(origin2),
            externalLinks: extractExternalLinks(origin2),
            // E-E-A-T signals
            eeat: extractEEATSignals(),
            // Answer format signals
            answerFormat: extractAnswerFormatSignals(),
            // Meta crawler directives
            crawlerMeta: extractCrawlerMeta(),
            // NAP evidence: phone numbers in tel: links, and text from address/footer/contact areas
            telLinks: Array.from(document.querySelectorAll('a[href^="tel:"]')).slice(0, 20).map((a) => (a.getAttribute("href") || "").slice(4, 40)),
            napText: Array.from(document.querySelectorAll('address, footer, [itemtype*="PostalAddress"], [class*="address"], [class*="contact"], [class*="location"]')).slice(0, 15).map((el) => el.innerText || el.textContent || "").join(" ").replace(/\s+/g, " ").slice(0, 4e3),
            // Document type (text/html for real pages; text/plain, application/json etc. otherwise)
            contentType: document.contentType || "",
            // Timestamps
            extractedAt: (/* @__PURE__ */ new Date()).toISOString(),
            // Protocol
            isHttps: window.location.protocol === "https:"
          };
        }
        function getMeta(name) {
          const el = document.querySelector(`meta[name="${name}"]`);
          return el ? el.getAttribute("content") || "" : "";
        }
        function getOgMeta(property) {
          const el = document.querySelector(`meta[property="${property}"]`);
          return el ? el.getAttribute("content") || "" : "";
        }
        function getCanonical() {
          const el = document.querySelector('link[rel="canonical"]');
          return el ? el.getAttribute("href") || "" : "";
        }
        function extractJsonLd() {
          const results = [];
          document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
            try {
              const text = script.textContent.trim();
              if (!text) return;
              const parsed = JSON.parse(text);
              if (Array.isArray(parsed)) {
                parsed.forEach((item) => {
                  if (item && typeof item === "object") results.push(item);
                });
              } else {
                results.push(parsed);
              }
            } catch (e) {
              results.push({ __parseError: e.message, __raw: script.textContent.slice(0, 500) });
            }
          });
          return results;
        }
        function extractMicrodata() {
          const items = [];
          document.querySelectorAll("[itemscope]").forEach((el) => {
            if (!el.parentElement || !el.parentElement.closest("[itemscope]")) {
              const type = el.getAttribute("itemtype") || "";
              const props = {};
              el.querySelectorAll("[itemprop]").forEach((propEl) => {
                const name = propEl.getAttribute("itemprop");
                if (!name) return;
                let value;
                const tag = propEl.tagName.toUpperCase();
                if (tag === "META") value = propEl.getAttribute("content");
                else if (tag === "LINK") value = propEl.getAttribute("href");
                else if (tag === "IMG") value = propEl.getAttribute("src");
                else if (tag === "TIME") value = propEl.getAttribute("datetime") || propEl.textContent.trim();
                else value = propEl.textContent.trim().slice(0, 500);
                if (!props[name]) props[name] = [];
                props[name].push(value);
              });
              items.push({ type, properties: props });
            }
          });
          return items;
        }
        function getMainContentEl() {
          return document.querySelector("main") || document.querySelector('[role="main"]') || document.querySelector("article") || document.querySelector(".post-content") || document.querySelector(".entry-content") || document.querySelector(".article-content") || document.querySelector(".article-body") || document.querySelector("#content") || document.querySelector("#main-content") || document.body || document.documentElement;
        }
        function extractMainText() {
          const main = getMainContentEl();
          const clone = main.cloneNode(true);
          [
            "nav",
            "header",
            "footer",
            "aside",
            "script",
            "style",
            "noscript",
            ".sidebar",
            ".widget",
            ".advertisement",
            ".ad",
            ".ads",
            ".banner",
            '[role="navigation"]',
            '[role="banner"]',
            '[role="complementary"]',
            ".cookie-notice",
            ".popup",
            ".modal",
            '[role="dialog"]',
            '[aria-modal="true"]',
            "#onetrust-consent-sdk",
            "#CybotCookiebotDialog",
            '[id*="cookie-banner"]',
            '[class*="cookie-banner"]',
            '[id*="consent-banner"]',
            '[class*="consent-banner"]'
          ].forEach((sel) => {
            try {
              clone.querySelectorAll(sel).forEach((el) => el.remove());
            } catch (e) {
            }
          });
          const text = clone.textContent.replace(/\s+/g, " ").trim();
          return text.slice(0, MAX_CHARS);
        }
        function extractHeadings() {
          const main = getMainContentEl();
          const headings = main.querySelectorAll("h1, h2, h3, h4, h5, h6");
          return Array.from(headings).map((h) => ({
            level: parseInt(h.tagName[1]),
            text: h.textContent.trim().slice(0, 200),
            tag: h.tagName.toLowerCase(),
            linked: !!(h.querySelector("a[href]") || h.closest("a[href]"))
          }));
        }
        function isBylineLike(el, text) {
          if (text.length > 250) return false;
          const cls = ((el.className && el.className.baseVal !== void 0 ? el.className.baseVal : el.className) || "") + " " + (el.id || "");
          if (/byline|author|post-meta|entry-meta|article-meta|dateline|\bmeta\b/i.test(cls)) return true;
          if (/^(by|written by|posted|published|updated|last updated)\b/i.test(text)) return true;
          if (el.querySelector && el.querySelector('time, [rel="author"]') && text.length < 200) return true;
          return false;
        }
        function extractFirstParagraph() {
          const main = getMainContentEl();
          const h1 = main.querySelector("h1") || document.querySelector("h1");
          const SKIP = 'nav, header, footer, aside, form, figure, figcaption, button, label, [role="navigation"], [role="banner"], [role="note"], [role="alert"], [aria-hidden="true"], [class*="notecard"], [class*="baseline"], [class*="banner"], [class*="notice"], [class*="cookie"], [class*="newsletter"], [class*="subscribe"], [role="dialog"], [aria-modal="true"], [id*="cookie"], [id*="consent"], [class*="consent"], [id*="onetrust"]';
          const paras = [...main.querySelectorAll("p"), ...main !== document.body ? document.querySelectorAll("body p") : []];
          for (const p of paras) {
            if (h1 && !(h1.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (p.closest(SKIP)) continue;
            const text = p.textContent.replace(/\s+/g, " ").trim();
            if (text.length < 60 || isBylineLike(p, text)) continue;
            return text.slice(0, 500);
          }
          let el = h1 ? h1.nextElementSibling : main.firstElementChild;
          while (el) {
            const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
            const tag = el.tagName.toUpperCase();
            const linkText = [...el.querySelectorAll("a")].reduce((n, a) => n + a.textContent.trim().length, 0);
            const prose = text.length >= 60 && text.split(" ").length >= 8 && linkText < text.length * 0.5;
            if (prose && !["H1", "H2", "H3", "H4", "H5", "H6", "NAV", "HEADER", "FOOTER", "SCRIPT", "STYLE", "ASIDE", "FIGURE"].includes(tag) && !el.matches(SKIP) && !el.closest(SKIP) && !isBylineLike(el, text)) {
              return text.slice(0, 500);
            }
            el = el.nextElementSibling;
          }
          return "";
        }
        function checkSemanticElements() {
          return {
            article: document.querySelectorAll("article").length,
            section: document.querySelectorAll("section").length,
            main: document.querySelectorAll("main").length,
            aside: document.querySelectorAll("aside").length,
            nav: document.querySelectorAll("nav").length,
            header: document.querySelectorAll("header").length,
            footer: document.querySelectorAll("footer").length,
            time: document.querySelectorAll("time[datetime]").length,
            figure: document.querySelectorAll("figure").length,
            figcaption: document.querySelectorAll("figcaption").length,
            dfn: document.querySelectorAll("dfn").length,
            details: document.querySelectorAll("details").length,
            summary: document.querySelectorAll("summary").length,
            ol: document.querySelectorAll("ol").length,
            ul: document.querySelectorAll("ul").length,
            table: document.querySelectorAll("table").length
          };
        }
        function extractImages() {
          const main = getMainContentEl();
          return Array.from(main.querySelectorAll("img")).slice(0, 50).map((img) => {
            const alt = img.getAttribute("alt");
            return {
              src: (img.getAttribute("src") || img.getAttribute("data-src") || "").slice(0, 300),
              alt: alt !== null ? alt.slice(0, 200) : null,
              hasAlt: img.hasAttribute("alt"),
              altText: alt || "",
              isLazy: img.getAttribute("loading") === "lazy" || !!img.getAttribute("data-src"),
              isModernFormat: isModernFormat(img),
              inFigure: !!img.closest("figure"),
              width: img.getAttribute("width") || "",
              height: img.getAttribute("height") || ""
            };
          });
        }
        function isModernFormat(img) {
          const src = img.getAttribute("src") || "";
          const parent = img.closest("picture");
          if (parent) {
            const sources = parent.querySelectorAll("source[type]");
            for (const s of sources) {
              const type = s.getAttribute("type") || "";
              if (type.includes("webp") || type.includes("avif")) return true;
            }
          }
          return /\.(webp|avif)/i.test(src);
        }
        function extractInternalLinks(origin2) {
          const main = getMainContentEl();
          const links = [];
          const genericAnchorTexts = /* @__PURE__ */ new Set(["click here", "read more", "learn more", "here", "this", "link", "more", "see more", "find out", "visit"]);
          main.querySelectorAll("a[href]").forEach((a) => {
            const href = a.getAttribute("href");
            if (!href) return;
            try {
              const url = new URL(href, origin2);
              if (url.origin === origin2) {
                const text = a.textContent.trim().slice(0, 200);
                links.push({
                  href: url.href.slice(0, 300),
                  text,
                  isDescriptive: text.length >= 3 && !genericAnchorTexts.has(text.toLowerCase())
                });
              }
            } catch (e) {
            }
          });
          window.__geoLens_internalLinkTotal = links.length;
          return links.slice(0, 100);
        }
        function extractExternalLinks(origin2) {
          const main = getMainContentEl();
          const links = [];
          main.querySelectorAll("a[href]").forEach((a) => {
            const href = a.getAttribute("href");
            if (!href) return;
            try {
              const url = new URL(href, origin2);
              if (url.origin !== origin2 && url.protocol.startsWith("http")) {
                links.push({ href: url.href.slice(0, 300), text: a.textContent.trim().slice(0, 100) });
              }
            } catch (e) {
            }
          });
          return links.slice(0, 50);
        }
        function extractEEATSignals() {
          const authorSelectors = [
            'a[rel="author"]',
            ".author",
            ".byline",
            '[itemprop="author"]',
            ".post-author",
            ".article-author",
            "[data-author]",
            ".author-name",
            ".entry-author"
          ];
          let authorEl = null;
          for (const sel of authorSelectors) {
            authorEl = document.querySelector(sel);
            if (authorEl) break;
          }
          const dateSelectors = [
            "time[datetime]",
            '[itemprop="datePublished"]',
            '[itemprop="dateModified"]',
            ".post-date",
            ".entry-date",
            ".published",
            ".date",
            '[class*="date"]'
          ];
          let dateEl = null;
          for (const sel of dateSelectors) {
            dateEl = document.querySelector(sel);
            if (dateEl) break;
          }
          const mainText = extractMainText();
          const firstPersonPatterns = /\b(I tested|I found|I tried|In my experience|We found|We tested|my review|my analysis|I recommend)\b/i;
          const citationPatterns = /\b(according to|study by|research by|per |cited by|as reported by|data from|source:)\b/i;
          const aboutLinks = document.querySelectorAll('a[href*="/about"]');
          const contactLinks = document.querySelectorAll('a[href*="/contact"]');
          const privacyLinks = document.querySelectorAll('a[href*="privacy"]');
          const authorBioSelectors = [".author-bio", ".author-description", ".contributor-bio", '[class*="author-meta"]'];
          let authorBio = null;
          for (const sel of authorBioSelectors) {
            authorBio = document.querySelector(sel);
            if (authorBio) break;
          }
          return {
            author: {
              found: !!authorEl,
              name: authorEl ? authorEl.textContent.trim().slice(0, 100) : null,
              hasLink: authorEl ? authorEl.tagName === "A" || !!authorEl.querySelector("a") : false,
              hasBio: !!authorBio,
              bioText: authorBio ? authorBio.textContent.trim().slice(0, 200) : null
            },
            dates: {
              published: getDateMeta("datePublished") || getDateFromTimeTag(),
              modified: getDateMeta("dateModified"),
              hasTimeTag: !!document.querySelector("time[datetime]"),
              visibleDate: dateEl ? dateEl.textContent.trim().slice(0, 50) : null
            },
            siteLinks: {
              hasAboutLink: aboutLinks.length > 0,
              hasContactLink: contactLinks.length > 0,
              hasPrivacyLink: privacyLinks.length > 0
            },
            firstPerson: firstPersonPatterns.test(mainText),
            citationsPresent: citationPatterns.test(mainText),
            externalCitationCount: extractExternalLinks(window.location.origin).length
          };
        }
        function getDateMeta(name) {
          const jsonLd = extractJsonLd();
          for (const schema2 of jsonLd) {
            const schemas = Array.isArray(schema2["@graph"]) ? schema2["@graph"] : [schema2];
            for (const s of schemas) {
              if (s[name]) return s[name];
            }
          }
          const metaEl = document.querySelector(`meta[property*="${name}"], meta[name*="${name}"], [itemprop="${name}"]`);
          if (metaEl) return metaEl.getAttribute("content") || metaEl.getAttribute("datetime") || metaEl.textContent.trim();
          return null;
        }
        function getDateFromTimeTag() {
          const timeEl = document.querySelector("time[datetime]");
          return timeEl ? timeEl.getAttribute("datetime") : null;
        }
        function extractAnswerFormatSignals() {
          const questionPatterns = /^(what|how|why|when|who|can|does|is|are|should|which|where)\b/i;
          const headings = extractHeadings();
          const faqHeadings = headings.filter((h) => questionPatterns.test(h.text));
          const details = document.querySelectorAll("details");
          const orderedLists = document.querySelectorAll("ol");
          const tables = document.querySelectorAll("table");
          const summaryPattern = /\b(summary|tl;?dr|key takeaways?|in brief|conclusion)\b/i;
          const hasSummary = headings.some((h) => summaryPattern.test(h.text));
          const tablesWithHeaders = Array.from(tables).filter((t) => t.querySelector("th"));
          const mainText = extractMainText();
          const hasComparison = /\bvs\.?\b|\bversus\b|\bcompared to\b|\bdifferences? between\b/i.test(mainText);
          return {
            faqHeadingsCount: faqHeadings.length,
            faqHeadings: faqHeadings.slice(0, 10).map((h) => h.text),
            detailsCount: details.length,
            orderedListCount: orderedLists.length,
            tableCount: tables.length,
            tablesWithHeadersCount: tablesWithHeaders.length,
            hasSummarySection: hasSummary,
            hasComparisonContent: hasComparison,
            hasFirstParagraphDefinition: hasDefinitionPattern3(extractFirstParagraph())
          };
        }
        function hasDefinitionPattern3(text) {
          if (!text) return false;
          return /\b\w[\w\s]*\s+is\s+(a|an|the)\s+\w+|\brefers to\b|\bmeans\b|\bis defined as\b/i.test(text);
        }
        function extractCrawlerMeta() {
          const directives = {};
          document.querySelectorAll("meta[name]").forEach((meta) => {
            const name = meta.getAttribute("name").toLowerCase();
            const content2 = meta.getAttribute("content") || "";
            if (name === "robots" || name.includes("bot") || name.includes("crawler")) {
              directives[meta.getAttribute("name")] = content2;
            }
          });
          return directives;
        }
        const data = extractPageData();
        data.wordCount = data.mainText ? data.mainText.trim().split(/\s+/).filter((w) => w.length > 0).length : 0;
        data.internalLinkTotal = window.__geoLens_internalLinkTotal || data.internalLinks.length;
        return data;
      })()
    );
    const t1 = performance.now();
    const origin = pageData.origin;
    const [robots, llmsTxt, llmsWellKnown, llmsFullTxt] = await Promise.all([
      safeFetch(origin + "/robots.txt", CAP_TEXT),
      safeFetch(origin + "/llms.txt", CAP_TEXT),
      safeFetch(origin + "/.well-known/llms.txt", CAP_TEXT),
      safeFetch(origin + "/llms-full.txt", CAP_LLMS_FULL)
    ]);
    if (!validRobots(robots)) robots.ok = false;
    const sitemap = await discoverSitemaps(origin, robots.ok ? robots.text : "", [pageData.url.split("#")[0], pageData.canonicalUrl || pageData.url.split(/[?#]/)[0]]);
    const fetchResults = { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap };
    const t2 = performance.now();
    const detection = detectPageType(pageData);
    const pageType = override || detection.detectedType;
    const crawler = checkCrawlers(pageData, fetchResults);
    const schema = analyzeSchema(pageData, pageType);
    const content = scoreContent(pageData, pageType, schema);
    const eeat = analyzeEEAT(pageData, schema, pageType);
    const answerFormat = checkAnswerFormat(pageData, schema, pageType);
    const score = calculateScore({ crawler, schema, content, eeat, answerFormat }, pageType, pageData.url);
    const plan = generateActionPlan({ crawler, schema, content, eeat, answerFormat, score }, pageType, pageData);
    const recs = Array.isArray(plan) ? plan : plan.recommendations || plan.items || [];
    const t3 = performance.now();
    return {
      type: detection.detectedType + " " + detection.confidence,
      runnerUp: detection.runnerUp,
      signals: detection.signals,
      score: score.overall + " " + (score.grade && score.grade.grade),
      dims: score.dimensions ? Object.fromEntries(Object.entries(score.dimensions).map(([k, v]) => [k, v && v.score !== void 0 ? v.score : v])) : null,
      words: pageData.wordCount,
      imgs: pageData.imageTotal,
      links: pageData.internalLinkTotal,
      ct: pageData.contentType,
      schema: (schema.blocks || []).filter((b) => !b.type.startsWith("__")).map((b) => b.type + ":" + b.status + (b.placement && b.placement !== "appropriate" ? ":" + b.placement : "")),
      parseErrors: (schema.blocks || []).filter((b) => b.type.startsWith("__")).length,
      missing: (schema.missing || []).map((m) => m.type),
      graph: [...schema.graphIssues || [], ...schema.consistencyIssues || [], ...schema.plausibilityIssues || []].map((i) => i.type + ":" + String(i.detail || "").slice(0, 70)),
      robots: robots.ok,
      blocked: (crawler.crawlers || []).filter((c) => c.status === "blocked").map((c) => c.crawler),
      llms: crawler.llmsTxt && crawler.llmsTxt.found,
      sitemap: { found: sitemap.found, url: sitemap.url, idx: sitemap.isSitemapIndex, kids: sitemap.childSitemapsChecked + "/" + sitemap.childSitemaps, inc: sitemap.currentPageIncluded, n: sitemap.urlCount },
      local: (schema.blocks || []).filter((b) => b.type === "LocalBusiness").map((b) => (b.originalType || b.type) + ":" + b.status + ":" + (b.errors || []).concat(b.missingRichProperties || []).join("/").slice(0, 80)),
      nap: (schema.consistencyIssues || []).filter((i) => i.type.startsWith("nap_")).map((i) => i.type),
      tel: (pageData.telLinks || []).length,
      firstPara: (pageData.firstParagraph || "").slice(0, 100),
      recs: recs.slice(0, 8).map((r) => r.title),
      ms: { extract: Math.round(t1 - t0), fetch: Math.round(t2 - t1), analyze: Math.round(t3 - t2) }
    };
  };
})();
