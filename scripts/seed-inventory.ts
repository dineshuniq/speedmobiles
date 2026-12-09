/**
 * Demo inventory for both branches (test data). Skips if any inventory exists.
 *   npm run db:seed:inventory '
 */

import "dotenv/config";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "../src/db/schema";
import { databaseUrl } from "../src/db/url";

const client = postgres(databaseUrl("migrate"), { max: 1, prepare: false });
const db = drizzle(client, { schema: s });

type Item = [name: string, category: string, brand: string, fits: string, grade: string, cost: number, sell: number, qty: number, reorder: number, loc: string];

const COMPONENTS: Item[] = [
  ["iPhone 13 display (OLED)", "Display", "Apple", "iPhone 13", "OEM", 6200, 9500, 3, 1, "Drawer A1"],
  ["iPhone 13 battery", "Battery", "Apple", "iPhone 13", "Original", 1900, 3800, 5, 2, "Drawer B1"],
  ["iPhone 13 earpiece speaker", "Speaker / mic", "Apple", "iPhone 13", "Original", 700, 2200, 4, 1, "Tray C2"],
  ["iPhone 12 back glass", "Back glass", "Apple", "iPhone 12, iPhone 12 Pro", "High copy", 900, 2500, 2, 1, "Drawer A3"],
  ["iPhone SE 2020 battery", "Battery", "Apple", "iPhone SE2020, iPhone SE 2020, iPhone 8", "OEM", 1100, 3200, 1, 2, "Drawer B1"],
  ["iPhone charging port flex (Lightning)", "Charging port", "Apple", "iPhone 12, iPhone 13", "OEM", 600, 1800, 6, 2, "Tray C1"],
  ["Galaxy S21 display assembly", "Display", "Samsung", "Galaxy S21", "Original", 7800, 11500, 1, 1, "Drawer A2"],
  ["Redmi Note 12 charging port board", "Charging port", "Xiaomi", "Redmi Note 12", "OEM", 250, 900, 4, 2, "Tray C1"],
  ["iPad Air 4 charging port", "Charging port", "Apple", "iPad Air 4", "OEM", 900, 2500, 0, 1, "Tray C3"],
  ["MacBook Air M1 keyboard", "Keyboard / trackpad", "Apple", "MacBook Air M1", "Original", 4200, 6500, 1, 1, "Shelf D1"],
  ["Screen adhesive kit", "Accessory", "", "", "", 40, 150, 25, 10, "Tray E1"],
];
const DEVICES: Item[] = [["iPhone 11 64GB (refurbished)", "Device", "Apple", "", "Refurbished", 18000, 24500, 1, 0, "Display case"]];

async function main() {
  const [{ n }] = await db.select({ n: count() }).from(s.inventoryItems);
  if (n > 0) return console.log("Inventory already exists — skipping.");
  const branches = await db.select({ id: s.branches.id, name: s.branches.name }).from(s.branches).where(eq(s.branches.isActive, true));
  const admin = await db.query.users.findFirst({ where: eq(s.users.role, "admin"), columns: { id: true } });
  let created = 0;
  for (const b of branches) {
    const isMain = b.name === "Tambaram";
    for (const [kind, list] of [["component", COMPONENTS], ["device", isMain ? DEVICES : []]] as const) {
      for (const [name, category, brand, fits, grade, cost, sell, qty, reorder, loc] of list) {
        const quantity = isMain ? qty : Math.max(0, qty - 1); // smaller second branch
        const [item] = await db
          .insert(s.inventoryItems)
          .values({ branchId: b.id, kind, name, category, brand: brand || null, compatibleWith: fits || null, grade: grade || null, location: loc, costPrice: cost * 100, sellPrice: sell * 100, quantity, reorderLevel: reorder })
          .returning({ id: s.inventoryItems.id });
        if (quantity) await db.insert(s.inventoryMovements).values({ itemId: item.id, change: quantity, quantityAfter: quantity, reason: "stock_in", note: "Opening stock", authorId: admin?.id });
        created++;
      }
    }
  }
  console.log(`Created ${created} inventory items across ${branches.length} branches.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
