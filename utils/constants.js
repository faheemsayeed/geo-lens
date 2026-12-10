// GEO Lens — Constants
// AI crawlers, schema requirements, scoring weights

export const AI_CRAWLERS = [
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

export const SCHEMA_REQUIREMENTS = {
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

export const SCORING_WEIGHTS = {
  default: {
    crawlerAccess: 0.15,
    schemaReadiness: 0.25,
    contentExtractability: 0.25,
    eeatSignals: 0.20,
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
    contentExtractability: 0.20,
    eeatSignals: 0.18,
    answerFormat: 0.15
  },
  faq_page: {
    crawlerAccess: 0.10,
    schemaReadiness: 0.30,
    contentExtractability: 0.15,
    eeatSignals: 0.10,
    answerFormat: 0.35
  },
  homepage: {
    crawlerAccess: 0.20,
    schemaReadiness: 0.30,
    contentExtractability: 0.20,
    eeatSignals: 0.20,
    answerFormat: 0.10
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
    crawlerAccess: 0.10,
    schemaReadiness: 0.30,
    contentExtractability: 0.15,
    eeatSignals: 0.40,
    answerFormat: 0.05
  },
  // Category / listing pages: schema (ItemList, CollectionPage) and crawler
  // access dominate; answer format is not a meaningful signal.
  category_listing: {
    crawlerAccess: 0.15,
    schemaReadiness: 0.35,
    contentExtractability: 0.20,
    eeatSignals: 0.15,
    answerFormat: 0.15
  },
  // Contact pages: schema (LocalBusiness, PostalAddress) and E-E-A-T trust
  // signals are most important; content depth and answer format barely apply.
  contact_page: {
    crawlerAccess: 0.10,
    schemaReadiness: 0.40,
    contentExtractability: 0.15,
    eeatSignals: 0.25,
    answerFormat: 0.10
  }
};

export const VALID_SCHEMA_TYPES = new Set([
  "Article", "BlogPosting", "NewsArticle", "TechArticle", "ScholarlyArticle",
  "Product", "ProductGroup", "Offer", "AggregateOffer", "AggregateRating", "Review",
  "Organization", "LocalBusiness", "Corporation", "NGO",
  "Person", "Author",
  "WebSite", "WebPage", "AboutPage", "ContactPage", "FAQPage", "CollectionPage",
  "BreadcrumbList", "ListItem", "ItemList",
  "Service", "ProfessionalService",
  "HowTo", "HowToStep", "HowToSection",
  "Question", "Answer", "AcceptedAnswer",
  "Recipe", "Event", "Place", "PostalAddress",
  "ImageObject", "VideoObject", "AudioObject",
  "SearchAction", "EntryPoint",
  "Speakable", "SpeakableSpecification",
  "SiteLinksSearchBox"
]);

export const PAGE_TYPE_LABELS = {
  homepage: "Homepage",
  blog_article: "Blog Article",
  product_page: "Product Page",
  service_page: "Service Page",
  faq_page: "FAQ Page",
  about_page: "About Page",
  category_listing: "Category / Listing",
  contact_page: "Contact Page",
  generic: "Generic Page"
};

export const WORD_COUNT_BENCHMARKS = {
  blog_article: { min: 800, ideal_max: 3000, label: "800–3,000 words" },
  product_page: { min: 200, ideal_max: 800, label: "200–800 words" },
  faq_page: { min: 300, ideal_max: 2000, label: "300–2,000 words" },
  homepage: { min: 300, ideal_max: 1000, label: "300–1,000 words" },
  service_page: { min: 400, ideal_max: 2000, label: "400–2,000 words" },
  about_page: { min: 300, ideal_max: 1500, label: "300–1,500 words" },
  category_listing: { min: 100, ideal_max: 600, label: "100–600 words" },
  contact_page: { min: 50, ideal_max: 400, label: "50–400 words" },
  generic: { min: 200, ideal_max: 2000, label: "200–2,000 words" }
};

export const FETCH_TIMEOUT_MS = 5000;
export const MAX_DOM_CHARS = 50000;

// ─── Schema Analysis v2 ───────────────────────────────────────────────────────

/**
 * RICH_RESULT_PROPERTIES — minimum property sets for Google rich result eligibility.
 *
 * `required`  — Google treats these as mandatory; absence keeps the schema at
 *               "valid_incomplete" even if schema.org validation passes.
 * `richReady` — additional properties that lift the schema to "valid_rich" tier
 *               (visible in AI Overviews, voice, shopping panels, etc.).
 */
export const RICH_RESULT_PROPERTIES = {
  Article:        { required: ['headline', 'image', 'datePublished', 'author'],    richReady: ['dateModified', 'publisher', 'description', 'wordCount'] },
  BlogPosting:    { required: ['headline', 'image', 'datePublished', 'author'],    richReady: ['dateModified', 'publisher', 'description', 'wordCount'] },
  NewsArticle:    { required: ['headline', 'image', 'datePublished', 'author'],    richReady: ['dateModified', 'publisher', 'description'] },
  TechArticle:    { required: ['headline', 'image', 'datePublished', 'author'],    richReady: ['dateModified', 'publisher', 'description'] },
  Product:        { required: ['name', 'image', 'description'],                   richReady: ['offers', 'aggregateRating', 'brand', 'sku', 'gtin'] },
  ProductGroup:   { required: ['name', 'hasVariant'],                             richReady: ['name', 'description', 'brand', 'image', 'hasVariant', 'variesBy', 'productGroupID', 'aggregateRating', 'review', 'url'] },
  FAQPage:        { required: ['mainEntity'],                                      richReady: [] },
  Organization:   { required: ['name', 'url'],                                    richReady: ['logo', 'sameAs', 'contactPoint', 'description'] },
  LocalBusiness:  { required: ['name', 'address'],                                richReady: ['telephone', 'openingHours', 'geo', 'priceRange'] },
  Service:        { required: ['serviceType'],                                    richReady: ['name', 'description', 'provider', 'areaServed', 'offers'] },
  Event:          { required: ['name', 'startDate', 'location'],                  richReady: ['endDate', 'image', 'offers', 'organizer', 'eventStatus'] },
  Recipe:         { required: ['name', 'image', 'recipeIngredient', 'recipeInstructions'], richReady: ['author', 'cookTime', 'nutrition', 'aggregateRating', 'recipeYield'] },
  HowTo:          { required: ['name', 'step'],                                   richReady: ['image', 'totalTime', 'estimatedCost', 'supply'] },
  BreadcrumbList: { required: ['itemListElement'],                                richReady: [] },
  WebSite:        { required: ['name', 'url'],                                    richReady: ['potentialAction'] },
  Person:         { required: ['name'],                                           richReady: ['url', 'description', 'sameAs', 'jobTitle', 'image'] },
  Review:         { required: ['itemReviewed', 'reviewRating', 'author'],         richReady: ['reviewBody', 'datePublished', 'publisher'] }
};

/**
 * SCHEMA_APPROPRIATENESS — page-type-aware schema placement audit.
 *
 * `rich_result_host` — schemas expected and encouraged on this page type.
 * `suboptimal`       — technically fine but not the ideal fit; generates a warning.
 * `inappropriate`    — signals a metadata mismatch that confuses AI indexers.
 */
export const SCHEMA_APPROPRIATENESS = {
  homepage: {
    rich_result_host: ['Organization', 'WebSite', 'LocalBusiness', 'BreadcrumbList', 'SiteLinksSearchBox'],
    suboptimal:       ['Service', 'Person', 'SearchAction'],
    inappropriate:    ['Article', 'BlogPosting', 'NewsArticle', 'Product', 'FAQPage', 'Recipe', 'Event', 'HowTo']
  },
  blog_article: {
    rich_result_host: ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'BreadcrumbList', 'FAQPage', 'HowTo', 'Person'],
    suboptimal:       ['Organization', 'WebSite', 'Review'],
    inappropriate:    ['Product', 'LocalBusiness', 'Recipe', 'Event', 'Service']
  },
  product_page: {
    rich_result_host: ['Product', 'ProductGroup', 'BreadcrumbList', 'Organization', 'AggregateRating', 'Review', 'FAQPage'],
    suboptimal:       ['Service', 'LocalBusiness'],
    inappropriate:    ['Article', 'BlogPosting', 'NewsArticle', 'Event', 'Recipe', 'HowTo']
  },
  faq_page: {
    rich_result_host: ['FAQPage', 'BreadcrumbList', 'Organization'],
    suboptimal:       ['Article', 'HowTo', 'WebPage'],
    inappropriate:    ['Product', 'Recipe', 'Event', 'LocalBusiness']
  },
  service_page: {
    rich_result_host: ['Service', 'LocalBusiness', 'Organization', 'BreadcrumbList', 'FAQPage', 'AggregateRating'],
    suboptimal:       ['Person', 'HowTo'],
    inappropriate:    ['Product', 'Recipe', 'NewsArticle', 'BlogPosting']
  },
  about_page: {
    rich_result_host: ['Organization', 'Person', 'BreadcrumbList'],
    suboptimal:       ['WebSite', 'LocalBusiness', 'WebPage'],
    inappropriate:    ['Product', 'Article', 'BlogPosting', 'NewsArticle', 'Recipe', 'Event']
  },
  category_listing: {
    rich_result_host: ['CollectionPage', 'BreadcrumbList', 'ItemList'],
    suboptimal:       ['Organization', 'WebPage'],
    inappropriate:    ['Article', 'BlogPosting', 'Product', 'Recipe', 'FAQPage']
  },
  contact_page: {
    rich_result_host: ['LocalBusiness', 'Organization', 'BreadcrumbList'],
    suboptimal:       ['Person', 'WebPage'],
    inappropriate:    ['Article', 'BlogPosting', 'Product', 'FAQPage', 'Recipe', 'Event']
  },
  generic: {
    rich_result_host: ['Organization', 'WebPage', 'BreadcrumbList'],
    suboptimal:       ['WebSite'],
    inappropriate:    []
  }
};

/**
 * ID_REFERENCE_PROPERTIES — JSON-LD property names that may hold @id references.
 * Used by the graph integrity checker to walk and verify cross-entity refs.
 */
export const ID_REFERENCE_PROPERTIES = [
  'author', 'publisher', 'provider', 'brand', 'organization',
  'isPartOf', 'hasPart', 'mainEntityOfPage', 'subjectOf', 'about',
  'memberOf', 'worksFor', 'itemReviewed', 'parentOrganization'
];

/**
 * CANONICAL_ROOT_TYPES — schema types expected as top-level graph entities.
 * Used by the graph integrity checker to detect isolated entity issues.
 */
export const CANONICAL_ROOT_TYPES = new Set([
  'Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'ScholarlyArticle',
  'Product', 'Organization', 'LocalBusiness', 'Corporation',
  'Person',
  'WebSite', 'WebPage', 'AboutPage', 'ContactPage', 'FAQPage', 'CollectionPage',
  'Service', 'ProfessionalService',
  'Event', 'Recipe', 'HowTo',
  'ItemList'
]);

/**
 * CDN_DOMAIN_ALLOWLIST — hostnames (or hostname suffixes) that are legitimate
 * cross-domain destinations for asset properties (logo, image, contentUrl, etc.)
 * and therefore must NOT trigger a url_domain_mismatch consistency issue.
 *
 * Matching rule: an extracted hostname is allowed when it equals one of these
 * entries OR its TLD+domain suffix matches (e.g. "assets.cloudfront.net" ✓).
 */
/**
 * PROPERTY_ALIASES — property names that satisfy a canonical property requirement.
 * Used by hasProperty() to accept any alias as equivalent to the canonical name.
 * Example: gtin8/12/13/14 all satisfy the `gtin` requirement on Product schema.
 */
export const PROPERTY_ALIASES = {
  gtin: ['gtin', 'gtin8', 'gtin12', 'gtin13', 'gtin14']
};

export const CDN_DOMAIN_ALLOWLIST = [
  // Amazon / AWS
  'cloudfront.net', 'amazonaws.com', 's3.amazonaws.com',
  // Fastly / Akamai
  'fastly.net', 'akamaihd.net', 'akamai.net', 'akamaized.net',
  // Cloudflare
  'cloudflare.com', 'cfimages.com',
  // Azure
  'azureedge.net', 'blob.core.windows.net',
  // Google
  'googleusercontent.com', 'gstatic.com', 'googleapis.com',
  // WordPress / Automattic
  'wp.com', 'wordpress.com', 'gravatar.com',
  // Shopify
  'shopifycdn.com', 'cdn.shopify.com',
  // Social / media CDNs
  'cdninstagram.com', 'fbcdn.net', 'twimg.com',
  // Generic
  'imgix.net', 'cloudinary.com', 'imagekit.io'
];

/**
 * SCHEMA_SUBTYPES — schema.org type hierarchy used for subtype-aware presence checks.
 * Maps each canonical parent type to its recognised subtypes so that, e.g.,
 * a page carrying `NewsMediaOrganization` satisfies the "has Organization" check.
 *
 * Only one level deep — deeply-nested hierarchies (e.g. Store → LocalBusiness →
 * Organization) are handled by the recursive isTypeOrSubtype helper in schemaAnalyzer.
 */
export const SCHEMA_SUBTYPES = {
  Organization: [
    'NewsMediaOrganization', 'EducationalOrganization', 'GovernmentOrganization',
    'NGO', 'SportsOrganization', 'PerformingGroup', 'Corporation',
    'LocalBusiness', 'OnlineBusiness', 'MedicalOrganization',
    'FundingAgency', 'Project', 'ResearchOrganization', 'WorkersUnion',
    'Airline', 'Consortium', 'LibrarySystem'
  ],
  Article: [
    'NewsArticle', 'BlogPosting', 'ScholarlyArticle', 'TechArticle',
    'Report', 'SatiricalArticle', 'AdvertiserContentArticle',
    'SocialMediaPosting', 'LiveBlogPosting', 'DiscussionForumPosting',
    'AnalysisNewsArticle', 'AskPublicNewsArticle', 'BackgroundNewsArticle',
    'OpinionNewsArticle', 'ReportageNewsArticle', 'ReviewNewsArticle', 'APIReference'
  ],
  Product: [
    'IndividualProduct', 'ProductModel', 'ProductCollection', 'ProductGroup',
    'SomeProducts', 'Vehicle', 'Car', 'Motorcycle', 'Drug'
  ],
  WebPage: [
    'AboutPage', 'ContactPage', 'FAQPage', 'CollectionPage',
    'ItemPage', 'MedicalWebPage', 'ProfilePage', 'QAPage',
    'RealEstateListing', 'SearchResultsPage', 'CheckoutPage'
  ],
  LocalBusiness: [
    'AnimalShelter', 'AutomotiveBusiness', 'ChildCare',
    'Dentist', 'DryCleaningOrLaundry', 'EmergencyService',
    'EmploymentAgency', 'EntertainmentBusiness', 'FinancialService',
    'FoodEstablishment', 'GovernmentOffice', 'HealthAndBeautyBusiness',
    'HomeAndConstructionBusiness', 'InternetCafe', 'LegalService',
    'Library', 'LodgingBusiness', 'MedicalBusiness', 'ProfessionalService',
    'RadioStation', 'RealEstateAgent', 'RecyclingCenter', 'SelfStorage',
    'ShoppingCenter', 'SportsActivityLocation', 'Store',
    'TelevisionStation', 'TouristInformationCenter', 'TravelAgency'
  ]
};

/**
 * Specific schema.org subtypes validated as their common parent. The original
 * type is kept for display (block.originalType).
 */
export const SCHEMA_TYPE_ALIASES = {
  AnalysisNewsArticle: 'NewsArticle', AskPublicNewsArticle: 'NewsArticle',
  BackgroundNewsArticle: 'NewsArticle', OpinionNewsArticle: 'NewsArticle',
  ReportageNewsArticle: 'NewsArticle', ReviewNewsArticle: 'NewsArticle',
  LiveBlogPosting: 'BlogPosting', APIReference: 'TechArticle',
  SatiricalArticle: 'Article', AdvertiserContentArticle: 'Article', Report: 'Article'
};

/** LocalBusiness and its common subtypes, all validated as LocalBusiness (NAP rules). */
export const LOCAL_BUSINESS_TYPES = [
  'LocalBusiness', 'AnimalShelter', 'AutomotiveBusiness', 'AutoRepair', 'AutoDealer', 'ChildCare',
  'Dentist', 'DryCleaningOrLaundry', 'EmergencyService', 'EmploymentAgency', 'EntertainmentBusiness',
  'FinancialService', 'AccountingService', 'InsuranceAgency', 'FoodEstablishment', 'Restaurant', 'CafeOrCoffeeShop', 'Bakery',
  'GovernmentOffice', 'HealthAndBeautyBusiness', 'BeautySalon', 'HairSalon', 'DaySpa', 'HealthClub',
  'HomeAndConstructionBusiness', 'Electrician', 'GeneralContractor', 'HVACBusiness', 'HousePainter',
  'Locksmith', 'MovingCompany', 'Plumber', 'RoofingContractor', 'LegalService', 'Attorney', 'Notary',
  'Library', 'LodgingBusiness', 'Hotel', 'MedicalBusiness', 'MedicalClinic', 'Physician', 'Optician', 'Pharmacy',
  'ProfessionalService', 'RealEstateAgent', 'RecyclingCenter', 'SelfStorage', 'ShoppingCenter',
  'SportsActivityLocation', 'Store', 'TravelAgency', 'VeterinaryCare'
];
LOCAL_BUSINESS_TYPES.forEach(t => { if (t !== 'LocalBusiness' && !SCHEMA_TYPE_ALIASES[t]) SCHEMA_TYPE_ALIASES[t] = 'LocalBusiness'; });
