"use strict";
// ═══════════════════════════════════════════════════
//  SERVER-BACKED DATABASE  (replaces localStorage)
//  Loaded before app.js — provides the same sync DB
//  interface but backed by PostgreSQL via /api/store.
// ═══════════════════════════════════════════════════

const DB = {
  _cache: {},

  /** Synchronous read from in-memory cache (populated on page load) */
  get(key, def = []) {
    const v = DB._cache[key];
    return v !== undefined ? v : def;
  },

  /** Synchronous write to cache + async persist to server */
  set(key, val) {
    DB._cache[key] = val;
    if (key === "inventory") {
      fetch("/api/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(val),
      }).catch((e) => console.error("[DB sync error]", key, e));
    } else {
      fetch(`/api/store/${encodeURIComponent(key)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: val }),
      }).catch((e) => console.error("[DB sync error]", key, e));
    }
  },

  /** Push item to an array key (sync cache, async server) */
  push(key, item) {
    const arr = DB.get(key, []);
    if (!Array.isArray(arr)) return item;
    arr.push(item);
    DB.set(key, arr);
    return item;
  },

  /** Generate a short unique ID */
  uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  },
};

// ─── Seed default data if this is a fresh database ───────────────────────
function _seedDefaults() {
  const users = DB.get("users", []);
  if (users.length) return; // already seeded

  DB.set("users", [
    {
      id: "MGR-0001",
      account_id: "MGR-0001",
      name: "Admin",
      role: "admin",
      pin: "1234",
      admin_access: true,
      created_at: new Date().toISOString(),
    },
  ]);

  const now = new Date().toISOString();
  DB.set("products", [
    { id: DB.uid(), name: "Americano",      emoji: "☕", category: "Coffee & Espresso", base_price: 95,  has_temperature: true,  has_size: true,  has_addon: true,  serving_var: "BOTH", sizes_enabled: ["SMALL","MEDIUM","LARGE"], medium_add: 15, large_add: 25, storage_type: "fresh", created_at: now },
    { id: DB.uid(), name: "Cappuccino",     emoji: "☕", category: "Coffee & Espresso", base_price: 110, has_temperature: true,  has_size: true,  has_addon: true,  serving_var: "BOTH", sizes_enabled: ["SMALL","MEDIUM","LARGE"], medium_add: 15, large_add: 25, storage_type: "fresh", created_at: now },
    { id: DB.uid(), name: "Matcha Latte",   emoji: "🍵", category: "Specialty Matcha",  base_price: 120, has_temperature: true,  has_size: true,  has_addon: true,  serving_var: "BOTH", sizes_enabled: ["SMALL","MEDIUM","LARGE"], medium_add: 15, large_add: 25, storage_type: "fresh", created_at: now },
    { id: DB.uid(), name: "Classic Milktea",emoji: "🧋", category: "Milktea",           base_price: 90,  has_temperature: false, has_size: true,  has_addon: true,  serving_var: "ICED", sizes_enabled: ["SMALL","MEDIUM","LARGE"], medium_add: 10, large_add: 20, storage_type: "fresh", created_at: now },
    { id: DB.uid(), name: "Croffle",        emoji: "🥐", category: "Food",              base_price: 75,  has_temperature: false, has_size: false, has_addon: false, serving_var: "NONE", sizes_enabled: [], storage_type: "fresh", created_at: now },
  ]);
  DB.set("inventory", [
    { id: DB.uid(), name: "Espresso Beans",   current_qty: 5,   max_qty: 10, unit: "kg", expiry_date: "", created_at: now },
    { id: DB.uid(), name: "Full Cream Milk",  current_qty: 8,   max_qty: 15, unit: "L",  expiry_date: "", created_at: now },
    { id: DB.uid(), name: "Matcha Powder",    current_qty: 1.2, max_qty: 3,  unit: "kg", expiry_date: "", created_at: now },
    { id: DB.uid(), name: "Brown Sugar Syrup",current_qty: 2,   max_qty: 5,  unit: "L",  expiry_date: "", created_at: now },
    { id: DB.uid(), name: "Tapioca Pearls",   current_qty: 3,   max_qty: 8,  unit: "kg", expiry_date: "", created_at: now },
  ]);
  DB.set("addons", [
    { id: DB.uid(), name: "Pearl",        emoji: "⚫", price: 15 },
    { id: DB.uid(), name: "Jelly",        emoji: "🟦", price: 15 },
    { id: DB.uid(), name: "Espresso Shot",emoji: "☕", price: 25 },
    { id: DB.uid(), name: "Oat Milk",     emoji: "🥛", price: 20 },
  ]);
  DB.set("disc_senior", "20");
  DB.set("disc_pwd", "20");
  DB.set("categories", [
    { id: "cat-1", name: "Coffee/Espresso", emoji: "☕", key: "Coffee & Espresso" },
    { id: "cat-2", name: "Matcha",          emoji: "🍵", key: "Specialty Matcha"  },
    { id: "cat-3", name: "Milk Tea",        emoji: "🧋", key: "Milktea"           },
    { id: "cat-4", name: "Pastry/Food",     emoji: "🥐", key: "Food"              },
    { id: "cat-5", name: "Pre Made",        emoji: "🥤", key: "Pre Made"          },
  ]);
}

// ─── Restore session from localStorage token (validated against DB) ───────
function _restoreSession() {
  try {
    const saved = localStorage.getItem("syncpos_session");
    if (!saved) return;
    const user = JSON.parse(saved);
    const found = DB.get("users", []).find(
      (u) => u.account_id === user.account_id && u.pin === user.pin
    );
    if (!found) { localStorage.removeItem("syncpos_session"); return; }
    // S and the POS functions are defined by app.js which loads after this file
    window.S.user = found;
    initPOS();
    showScreen("screen-pos");
  } catch (e) {
    localStorage.removeItem("syncpos_session");
  }
}

// ─── Bootstrap: fetch all data from server, then seed + restore ──────────
async function _dbInit() {
  const overlay = document.getElementById("db-loading-overlay");

  try {
    const res = await fetch("/api/store");
    if (res.ok) {
      const rows = await res.json();
      rows.forEach(({ key, value }) => { DB._cache[key] = value; });
    } else {
      console.warn("[DB] Server returned", res.status);
    }
    // Normalized table: inventory
    try {
      const invRes = await fetch("/api/inventory");
      if (invRes.ok) {
        const items = await invRes.json();
        DB._cache["inventory"] = items;
      }
    } catch (e) { console.warn("[DB] inventory load failed", e); }
  } catch (e) {
    console.error("[DB] Could not reach server, starting offline:", e);
  }

  _seedDefaults();

  // Hide loading overlay
  if (overlay) overlay.style.display = "none";

  _restoreSession();
}

document.addEventListener("DOMContentLoaded", _dbInit);
