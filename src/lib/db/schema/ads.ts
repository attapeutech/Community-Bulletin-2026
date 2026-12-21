import { pgTable, uuid, text, integer, timestamp, pgEnum, boolean, jsonb } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./users";
import { locations } from "./locations";
import { payments } from "./payments";
import { notifications } from "./notifications";
import { demos } from "./demos";
import { adOrders } from "./adOrders";

export const adStatusEnum = pgEnum("ad_status", [
  "pending",
  "approved",
  "denied",
  "expired",
  "cancelled",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "unpaid",
  "paid",
  "refunded",
  "refund_pending",
  "failed",
  "free",   // no payment: a store owner's ad at their own store, or a community ad (communityOrg; src/lib/free-ads.ts)
]);

export const ads = pgTable("ads", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  locationId: uuid("location_id")
    .notNull()
    .references(() => locations.id, { onDelete: "restrict" }),
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url").notNull(),           // Cloudflare R2 CDN URL
  imageKey: text("image_key").notNull(),           // R2 object key for deletion
  status: adStatusEnum("status").default("pending").notNull(),
  paymentStatus: paymentStatusEnum("payment_status").default("unpaid").notNull(),
  reviewNote: text("review_note"),                 // approver's note on deny
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at"),
  startedAt: timestamp("started_at").notNull(),    // ad run start date
  endedAt: timestamp("ended_at").notNull(),        // ad run end date (startedAt + 7 days)
  displayOrder: integer("display_order").default(0), // carousel ordering
  // Advertiser contact info (optional — shown on display screen)
  contactPhone:   text("contact_phone"),
  contactAddress: text("contact_address"),
  contactWebsite: text("contact_website"),
  showPhone:      boolean("show_phone").default(false).notNull(),
  showAddress:    boolean("show_address").default(false).notNull(),
  showWebsite:    boolean("show_website").default(false).notNull(),
  // Our QR code on the screen (website / directions). Off when the advertiser's own flyer has its QR code.
  showQr: boolean("show_qr").default(true).notNull(),
  // Analytics counters
  viewCount:         integer("view_count").default(0).notNull(),
  websiteClickCount: integer("website_click_count").default(0).notNull(),
  // QR code page (/go/<id>): scans of the screen's QR code, and taps on Get directions / Call there
  // (taps on "See the deal" count as website visits above)
  qrScanCount: integer("qr_scan_count").default(0).notNull(),
  directionsClickCount: integer("directions_click_count").default(0).notNull(),
  callClickCount: integer("call_click_count").default(0).notNull(),
  // Admin test ad: no payment or review, shown only on display previews (?preview=), never on store screens
  isTest: boolean("is_test").default(false).notNull(),
  // Sales demo ad (also isTest): shown only on that demo's private link, not on ?preview= screens
  demoId: uuid("demo_id").references(() => demos.id, { onDelete: "cascade" }),
  // Posted together with other stores in one checkout (null = a single-store ad)
  orderId: uuid("order_id").references(() => adOrders.id, { onDelete: "set null" }),
  // Built-in template ("sale", …) drawn by the screen from templateData; null = the advertiser's own image
  template: text("template"),
  templateData: jsonb("template_data"),
  // Community ad: an admin posted it at no charge for this nonprofit (payment status "free"). It runs until the
  // end date the admin picked (endedAt), in spots paying advertisers haven't taken, and never renews by itself.
  // Not counted in the store owner's free ads. null = not a community ad. See src/lib/free-ads.ts.
  communityOrg: text("community_org"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const adsRelations = relations(ads, ({ one, many }) => ({
  user: one(users, {
    fields: [ads.userId],
    references: [users.id],
  }),
  location: one(locations, {
    fields: [ads.locationId],
    references: [locations.id],
  }),
  reviewer: one(users, {
    fields: [ads.reviewedBy],
    references: [users.id],
  }),
  demo: one(demos, {
    fields: [ads.demoId],
    references: [demos.id],
  }),
  payments: many(payments),
  notifications: many(notifications),
}));

export type Ad = typeof ads.$inferSelect;
export type NewAd = typeof ads.$inferInsert;
