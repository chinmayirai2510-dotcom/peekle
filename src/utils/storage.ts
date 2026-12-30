import { ALLERGEN_MAP } from '../data/allergens';
import { AllergenId, RecentCheck } from '../types/product';

const PROFILE_KEY = 'labelcheck.profile.v1';
const RECENT_KEY = 'labelcheck.recent.v1';
const MAX_RECENT = 8;

export function loadAllergyProfile(): AllergenId[] {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is AllergenId => typeof id === 'string' && ALLERGEN_MAP.has(id as AllergenId));
  } catch {
    return [];
  }
}

export function saveAllergyProfile(allergens: AllergenId[]): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(allergens));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

export function loadRecentChecks(): RecentCheck[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentCheck => Boolean(item && typeof item.code === 'string' && typeof item.productName === 'string'))
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function saveRecentChecks(items: RecentCheck[]): void {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}
