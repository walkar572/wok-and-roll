// American English (English (US)): the British text of en.ts with the American words and spelling
// (favorite, catalog, tax, average check). Only the texts that differ are here; every other key is
// the same as in British English.
import { en, type Messages } from './en';

type Overrides<T> = { [K in keyof T]?: T[K] extends string ? string : Overrides<T[K]> };

const american: Overrides<Messages> = {
  home: {
    cta: 'Find your favorite',
    favoritesTitle: 'A few favorites',
    loadingFavorites: 'Loading favorites',
    favoritesError: 'We could not load our favorites. Please try again.',
    favoritesUnavailable: 'Favorites unavailable',
    cafes: {
      description: 'Pick up your order or book a table at the café nearest you.',
    },
  },
  cart: {
    emptyText: 'There is nothing in your cart yet. Find a favorite to get started.',
  },
  totals: {
    vat: 'Tax ({rate}%)',
    amountInclVat: 'Amount incl. tax',
  },
  validation: {
    orderDate: 'Choose a date from today through the next 7 days.',
  },
  success: {
    gonePanelTitle: 'Ready for another favorite?',
  },
  booking: {
    validationDate: 'Choose a date from today through {days} days ahead.',
  },
  reports: {
    colVat: 'Tax',
    colAverageCheck: 'Average check',
  },
  admin: {
    description:
      'Prices are per country, in the local currency, before tax. Hidden dishes stay in old orders and reports.',
    loading: 'Loading the catalog',
    notLoaded: 'Catalog not loaded',
    loadError: 'We could not load the catalog.',
  },
};

function merge<T>(base: T, overrides: Overrides<T>): T {
  const result = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(overrides as Record<string, unknown>)) {
    result[key] =
      typeof value === 'string'
        ? value
        : merge((base as Record<string, unknown>)[key], value as Overrides<unknown>);
  }
  return result as T;
}

export const enUS: Messages = merge(en, american);
