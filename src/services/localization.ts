import i18next, { type TOptions } from 'i18next';
import localizationManifestSource from '../config/localization.json';
import localizedAssetsSource from '../config/localizedAssets.json';

export type TextDirection = 'ltr' | 'rtl';

export type LocaleDescriptor = {
  locale: string;
  nativeName: string;
  direction: TextDirection;
};

export type LocaleChangeResult = {
  locale: string;
  changed: boolean;
};

export type LocalizedAssetKind = 'image' | 'video' | 'music' | 'voice' | 'sfx';

export type LocalizedAssetDescriptor = {
  assetId: string;
  kind: LocalizedAssetKind;
  locale: string;
  url: string;
};

export type LocalizedMeta = {
  locale: string;
  title: string;
  brief: string;
  description: string;
  coverUrl: string;
  displayUrl: string;
};

type GeminantsLocalizationManifest = {
  schemaVersion: 3;
  defaultLocale: string;
  fallbackLocale: string;
  namespaces: string[];
  databaseUrl: string;
  metadataUrl: string;
  locales: LocaleDescriptor[];
};

type GeminantsLocalizationValue = {
  value: string;
  translated: boolean;
};

type GeminantsLocalizationDatabase = {
  schemaVersion: 1;
  entries: Record<string, {
    values: Record<string, GeminantsLocalizationValue>;
  }>;
};

type LocalizedAssetManifest = {
  schemaVersion: 1;
  assets: Record<string, {
    kind: LocalizedAssetKind;
    variants: Record<string, string>;
  }>;
};

type LocalizedMetaDatabase = {
  schemaVersion: 1;
  defaultLocale: string;
  locales: Record<string, {
    title: string;
    brief: string;
    description: string;
    coverUrl: string;
    displayUrl: string;
  }>;
};

type GeminantsCatalog = Record<string, unknown>;

assertIntlSupport();
const manifest = normalizeManifest(localizationManifestSource as GeminantsLocalizationManifest);
const localeByTag = new Map(manifest.locales.map((entry) => [entry.locale, entry]));
const localizedAssets = normalizeLocalizedAssets(localizedAssetsSource as LocalizedAssetManifest);
const listeners = new Set<(locale: string) => void>();
let initialized = false;
let localeChangeQueue: Promise<void> = Promise.resolve();
let databasePromise: Promise<GeminantsLocalizationDatabase> | null = null;
let localizedMetaPromise: Promise<LocalizedMetaDatabase> | null = null;
let localizedMeta: LocalizedMetaDatabase | null = null;

export async function initializeLocalization(initialLocale?: string | null): Promise<string> {
  assertIntlSupport();
  if (initialized) {
    applyDocumentLocale(getLocale());
    return getLocale();
  }
  const locale = resolveSupportedLocale(initialLocale);
  const [database, metadata] = await Promise.all([
    loadLocalizationDatabase(),
    loadGeminantsLocalizedMeta(),
  ]);
  localizedMeta = metadata;
  const resources = buildI18nextResources(database);

  await i18next.init({
    lng: locale,
    fallbackLng: manifest.fallbackLocale,
    supportedLngs: manifest.locales.map((entry) => entry.locale),
    ns: manifest.namespaces,
    defaultNS: 'game',
    fallbackNS: 'system',
    resources,
    returnNull: false,
    returnEmptyString: false,
    interpolation: { escapeValue: false },
  });
  i18next.on('languageChanged', handleLanguageChanged);
  initialized = true;
  applyDocumentLocale(locale);
  return getLocale();
}

export function translate(key: string, values?: TOptions): string {
  if (!initialized) {
    throw new Error('Geminants localization is not initialized. Call initializeGeminantsLocalization() before rendering text.');
  }
  return String(i18next.t(key, values));
}

export function getLocale(): string {
  return initialized && localeByTag.has(i18next.language) ? i18next.language : manifest.defaultLocale;
}

export function getSupportedLocales(): readonly LocaleDescriptor[] {
  return manifest.locales.map(({ locale, nativeName, direction }) => ({ locale, nativeName, direction }));
}

export function getTextDirection(locale = getLocale()): TextDirection {
  const resolvedLocale = resolveSupportedLocale(locale);
  return localeByTag.get(resolvedLocale)?.direction ?? localeByTag.get(manifest.defaultLocale)?.direction ?? 'ltr';
}

export function getLocalizedMetadataUrl(): string {
  return new URL(manifest.metadataUrl, document.baseURI).href;
}

export function getLocalizedMetadata(locale = getLocale()): LocalizedMeta {
  if (!localizedMeta) {
    throw new Error('Call initializeLocalization() before reading localized metadata.');
  }
  const canonicalLocale = resolveConfiguredLocale(locale);
  const requested = localizedMeta.locales[canonicalLocale];
  const fallback = localizedMeta.locales[manifest.defaultLocale];
  return {
    locale: canonicalLocale,
    title: resolveLocalizedMetaField(requested.title, fallback.title),
    brief: resolveLocalizedMetaField(requested.brief, fallback.brief),
    description: resolveLocalizedMetaField(requested.description, fallback.description),
    coverUrl: resolveLocalizedMetaField(requested.coverUrl, fallback.coverUrl),
    displayUrl: resolveLocalizedMetaField(requested.displayUrl, fallback.displayUrl),
  };
}

export function getLocalizedAssetIds(): readonly string[] {
  return Object.keys(localizedAssets.assets).sort();
}

export function resolveLocalizedAsset(
  assetId: string,
  locale = getLocale(),
): LocalizedAssetDescriptor {
  const asset = localizedAssets.assets[assetId];
  if (!asset) {
    throw new Error('Unknown Geminants localized asset: ' + assetId);
  }
  const canonicalLocale = resolveConfiguredLocale(locale);
  return {
    assetId,
    kind: asset.kind,
    locale: canonicalLocale,
    url: asset.variants[canonicalLocale],
  };
}

export function changeLocale(requestedLocale: string): Promise<LocaleChangeResult> {
  const operation = localeChangeQueue.then(async () => {
    if (!initialized) {
      await initializeLocalization();
    }
    const locale = resolveConfiguredLocale(requestedLocale);
    const previousLocale = getLocale();
    if (locale === previousLocale) {
      return { locale, changed: false };
    }
    await i18next.changeLanguage(locale);
    return { locale, changed: true };
  });
  localeChangeQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export function subscribeToLocaleChanges(listener: (locale: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function loadLocalizationDatabase(): Promise<GeminantsLocalizationDatabase> {
  databasePromise ??= fetch(new URL(manifest.databaseUrl, document.baseURI)).then(async (response) => {
    if (!response.ok) {
      throw new Error('Failed to load localization database: HTTP ' + response.status);
    }
    return normalizeDatabase(await response.json() as GeminantsLocalizationDatabase);
  });
  return databasePromise;
}

async function loadGeminantsLocalizedMeta(): Promise<LocalizedMetaDatabase> {
  localizedMetaPromise ??= fetch(getLocalizedMetadataUrl()).then(async (response) => {
    if (!response.ok) {
      throw new Error('Failed to load localized metadata: HTTP ' + response.status);
    }
    return normalizeLocalizedMeta(await response.json() as LocalizedMetaDatabase);
  });
  return localizedMetaPromise;
}

function resolveLocalizedMetaField(requested: string, fallback: string): string {
  if (requested.trim()) return requested.trim();
  if (fallback.trim()) return fallback.trim();
  return '';
}

function buildI18nextResources(database: GeminantsLocalizationDatabase): Record<string, Record<string, GeminantsCatalog>> {
  const resources: Record<string, Record<string, GeminantsCatalog>> = {};
  for (const descriptor of manifest.locales) {
    resources[descriptor.locale] = Object.fromEntries(manifest.namespaces.map((namespace) => [namespace, {}]));
  }
  for (const [fullKey, entry] of Object.entries(database.entries)) {
    const separator = fullKey.indexOf(':');
    const namespace = fullKey.slice(0, separator);
    const key = fullKey.slice(separator + 1);
    if (!manifest.namespaces.includes(namespace) || !key) continue;
    for (const descriptor of manifest.locales) {
      const value = resolveDevelopmentValue(entry.values, descriptor.locale);
      if (value) setNestedValue(resources[descriptor.locale][namespace], key, value);
    }
  }
  return resources;
}

function resolveDevelopmentValue(values: Record<string, GeminantsLocalizationValue>, locale: string): string {
  const candidates = [locale, manifest.defaultLocale, ...manifest.locales.map((entry) => entry.locale)];
  for (const candidate of candidates) {
    const value = values?.[candidate]?.value;
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

function setNestedValue(target: GeminantsCatalog, key: string, value: string): void {
  const parts = key.split('.');
  let current = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    const child = current[part];
    if (!child || typeof child !== 'object' || Array.isArray(child)) current[part] = {};
    current = current[part] as GeminantsCatalog;
  }
  current[parts[parts.length - 1]] = value;
}

function resolveSupportedLocale(locale: string | null | undefined): string {
  if (!locale) return manifest.defaultLocale;
  try {
    return resolveConfiguredLocale(locale);
  } catch {
    return manifest.defaultLocale;
  }
}

function resolveConfiguredLocale(locale: string): string {
  let canonical: string;
  try {
    canonical = Intl.getCanonicalLocales(locale)[0];
  } catch {
    throw new Error('Invalid BCP 47 locale: ' + locale);
  }
  if (localeByTag.has(canonical)) return canonical;

  const chineseWritingSystem = getChineseWritingSystem(canonical);
  if (chineseWritingSystem) {
    const candidates = manifest.locales
      .map((entry) => entry.locale)
      .filter((configuredLocale) => getChineseWritingSystem(configuredLocale) === chineseWritingSystem);
    if (candidates.length === 1) return candidates[0];
  }

  throw new Error('Unsupported Geminants locale: ' + canonical);
}

function getChineseWritingSystem(locale: string): 'simplified' | 'traditional' | null {
  const normalized = locale.toLowerCase();
  if (normalized !== 'zh' && !normalized.startsWith('zh-')) return null;
  if (normalized === 'zh' || /(?:^|-)hans(?:-|$)/.test(normalized)) return 'simplified';
  if (/(?:^|-)hant(?:-|$)/.test(normalized)) return 'traditional';
  if (/(?:^|-)(?:cn|sg)(?:-|$)/.test(normalized)) return 'simplified';
  if (/(?:^|-)(?:tw|hk|mo)(?:-|$)/.test(normalized)) return 'traditional';
  return null;
}

function handleLanguageChanged(locale: string): void {
  applyDocumentLocale(locale);
  for (const listener of listeners) {
    try {
      listener(locale);
    } catch (error) {
      console.error('[GeminantsLocalization] Locale listener failed.', error);
    }
  }
}

function applyDocumentLocale(locale: string): void {
  document.documentElement.lang = locale;
  document.documentElement.dir = getTextDirection(locale);
  document.title = getLocalizedMetadata(locale).title;
}

function assertIntlSupport(): void {
  if (typeof Intl === 'undefined' || typeof Intl.PluralRules !== 'function' || typeof Intl.getCanonicalLocales !== 'function') {
    throw new Error('Geminants localization requires Intl.PluralRules and Intl.getCanonicalLocales.');
  }
}

function normalizeManifest(source: GeminantsLocalizationManifest): GeminantsLocalizationManifest {
  if (!source || source.schemaVersion !== 3 || !Array.isArray(source.locales) || source.locales.length === 0 || !Array.isArray(source.namespaces)) {
    throw new Error('Invalid localization configuration.');
  }
  let defaultLocale: string;
  try {
    defaultLocale = Intl.getCanonicalLocales(source.defaultLocale)[0];
  } catch {
    throw new Error('Localization default locale is not a valid BCP 47 tag.');
  }
  if (source.namespaces.join(',') !== 'system,game' || source.databaseUrl !== './geminants-preload/code-text/localization.entries.json' || source.metadataUrl !== './geminants-preload/code-text/localized-meta.json' || defaultLocale !== source.defaultLocale || source.fallbackLocale !== defaultLocale) {
    throw new Error('Localization manifest contains incomplete locale data.');
  }
  const seen = new Set<string>();
  for (const entry of source.locales) {
    let canonical: string;
    try {
      canonical = Intl.getCanonicalLocales(entry.locale)[0];
    } catch {
      throw new Error('Localization manifest contains an invalid locale tag.');
    }
    if (canonical !== entry.locale || seen.has(canonical) || !entry.nativeName?.trim() || (entry.direction !== 'ltr' && entry.direction !== 'rtl')) {
      throw new Error('Localization manifest contains incomplete locale data.');
    }
    seen.add(canonical);
  }
  if (!seen.has(defaultLocale)) throw new Error('Localization default and fallback locale must identify the same configured locale.');
  return source;
}

function normalizeDatabase(source: GeminantsLocalizationDatabase): GeminantsLocalizationDatabase {
  if (!source || source.schemaVersion !== 1 || !source.entries || typeof source.entries !== 'object' || Array.isArray(source.entries)) {
    throw new Error('Invalid localization.entries.json.');
  }
  for (const [fullKey, entry] of Object.entries(source.entries)) {
    if (!/^(?:system|game):[a-z0-9_.-]+$/i.test(fullKey) || !entry?.values || typeof entry.values !== 'object' || Array.isArray(entry.values)) {
      throw new Error('Invalid localization database entry: ' + fullKey);
    }
    for (const field of Object.values(entry.values)) {
      if (!field || typeof field.value !== 'string' || typeof field.translated !== 'boolean') {
        throw new Error('Invalid localization database value: ' + fullKey);
      }
    }
  }
  return source;
}

function normalizeLocalizedMeta(source: LocalizedMetaDatabase): LocalizedMetaDatabase {
  if (!source || source.schemaVersion !== 1 || source.defaultLocale !== manifest.defaultLocale || !source.locales || typeof source.locales !== 'object' || Array.isArray(source.locales)) {
    throw new Error('Invalid localized-meta.json.');
  }
  const configuredLocales = manifest.locales.map((entry) => entry.locale);
  if (Object.keys(source.locales).sort().join(',') !== [...configuredLocales].sort().join(',')) {
    throw new Error('Localized metadata must define every configured locale exactly once.');
  }
  const fields = ['title', 'brief', 'description', 'coverUrl', 'displayUrl'];
  for (const locale of configuredLocales) {
    const record = source.locales[locale];
    if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).sort().join(',') !== [...fields].sort().join(',')) {
      throw new Error('Invalid localized metadata record: ' + locale);
    }
    for (const field of fields) {
      if (typeof record[field as keyof typeof record] !== 'string') {
        throw new Error('Invalid localized metadata field: ' + locale + '/' + field);
      }
    }
  }
  return source;
}

function normalizeLocalizedAssets(source: LocalizedAssetManifest): LocalizedAssetManifest {
  if (!source || source.schemaVersion !== 1 || !source.assets || typeof source.assets !== 'object' || Array.isArray(source.assets)) {
    throw new Error('Invalid localized asset configuration.');
  }
  const configuredLocales = manifest.locales.map((entry) => entry.locale);
  const kinds = new Set<LocalizedAssetKind>(['image', 'video', 'music', 'voice', 'sfx']);
  for (const [assetId, asset] of Object.entries(source.assets)) {
    if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i.test(assetId) || !asset || !kinds.has(asset.kind) || !asset.variants || typeof asset.variants !== 'object' || Array.isArray(asset.variants)) {
      throw new Error('Invalid localized asset entry: ' + assetId);
    }
    const variantLocales = Object.keys(asset.variants).sort();
    if (variantLocales.join(',') !== [...configuredLocales].sort().join(',')) {
      throw new Error('Localized asset must define every configured locale: ' + assetId);
    }
    for (const locale of configuredLocales) {
      const url = asset.variants[locale];
      const expectedPrefix = asset.kind === 'image' || asset.kind === 'video'
        ? './geminants-preload/art-assets/'
        : './geminants-preload/audio-assets/';
      if (typeof url !== 'string' || !url.startsWith(expectedPrefix) || url.includes('\\') || url.includes('?') || url.includes('#') || url.includes('%') || /(?:^|\/)\.\.(?:\/|$)/.test(url)) {
        throw new Error('Invalid localized asset URL for ' + assetId + '/' + locale);
      }
    }
  }
  return source;
}
