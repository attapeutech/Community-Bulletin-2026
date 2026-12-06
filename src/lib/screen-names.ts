// Safe in the browser (no server imports)

/** A store's TV is registered by itself after showing that store's page this long without a break */
export const AUTO_ASSIGN_HOURS = 2;

/** "76 Gas Station TV" */
export const screenNameFor = (store: { storeName: string; displayName?: string | null }) =>
  `${(store.displayName?.trim() || store.storeName.trim()).slice(0, 76)} TV`;

/** Phones look at screens; they aren't one. (Android TVs don't say "Mobile".) */
export const isPhone = (ua: string | null) => !!ua && /iPhone|iPod|Android.*Mobile/i.test(ua);
