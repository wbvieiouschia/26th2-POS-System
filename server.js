"use strict";
const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));
// Serve generated receipt PDFs
const RECEIPTS_DIR = path.join(__dirname, "receipts");
try { fs.mkdirSync(RECEIPTS_DIR, { recursive: true }); } catch (e) {}
app.use("/receipts", express.static(RECEIPTS_DIR));

// ─── PostgreSQL Pool ───────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase (and most hosted Postgres) require SSL. Enable SSL automatically
  // when running in production or when the connection string asks for it.
  ssl:
    process.env.NODE_ENV === "production" ||
    /supabase|sslmode=require/i.test(process.env.DATABASE_URL || "")
      ? { rejectUnauthorized: false }
      : false,
});

// ─── Bootstrap schema on startup ──────────────────────────────────────────
async function bootstrap() {
  const client = await pool.connect();
  try {
    // Legacy store table (kept for backward compatibility)
    await client.query(`
      CREATE TABLE IF NOT EXISTS store (
        key         VARCHAR(200) PRIMARY KEY,
        value       JSONB        NOT NULL,
        updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      );
    `);
    // Normalized tables
    const fs = require("fs");
    const path = require("path");
    const sql = fs.readFileSync(path.join(__dirname, "migrations", "001_normalized_schema.sql"), "utf8");
    await client.query(sql);
    console.log("✅ Database schema ready (normalized).");
  } finally {
    client.release();
  }
}

// ─── API Routes ────────────────────────────────────────────────────────────

// GET /api/store — return every row as [{key, value}]
app.get("/api/store", async (req, res) => {
  try {
    const result = await pool.query("SELECT key, value FROM store ORDER BY key");
    res.json(result.rows);
  } catch (err) {
    console.error("[GET /api/store]", err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// GET /api/store/:key — return single value
app.get("/api/store/:key", async (req, res) => {
  try {
    const { key } = req.params;
    const result = await pool.query("SELECT value FROM store WHERE key = $1", [key]);
    if (!result.rows.length) return res.status(404).json({ error: "Not found" });
    res.json({ key, value: result.rows[0].value });
  } catch (err) {
    console.error("[GET /api/store/:key]", err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// PUT /api/store/:key — upsert a value  { value: <any JSON> }
app.put("/api/store/:key", async (req, res) => {
  try {
    const { key } = req.params;
    const { value } = req.body;
    if (value === undefined) return res.status(400).json({ error: "Missing value" });

    await pool.query(
      `INSERT INTO store (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
      [key, JSON.stringify(value)]
    );
    res.json({ ok: true, key });
  } catch (err) {
    console.error("[PUT /api/store/:key]", err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// DELETE /api/store/:key
app.delete("/api/store/:key", async (req, res) => {
  try {
    const { key } = req.params;
    await pool.query("DELETE FROM store WHERE key = $1", [key]);
    res.json({ ok: true, key });
  } catch (err) {
    console.error("[DELETE /api/store/:key]", err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// ─── Receipt PDF generation ────────────────────────────────────────────────
function escapePdfText(s) {
  return String(s ?? "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildReceiptPdfLines(data) {
  const width = data.width === 58 ? 58 : 80;
  const cols = width === 58 ? 32 : 48;
  const rule = "-".repeat(cols);
  const center = (t) => {
    const s = String(t ?? "");
    if (s.length >= cols) return s.slice(0, cols);
    const pad = Math.floor((cols - s.length) / 2);
    return " ".repeat(pad) + s;
  };
  const money = (n) => `P ${Number(n || 0).toFixed(2)}`;
  const lines = [];
  // Header & branding
  lines.push(center("26th2 Cafe"));
  lines.push(center("-EST- cafe -2025-"));
  lines.push(center(data.tagline || "Your handpicked happiness for coffee, matcha and more"));
  lines.push(rule);
  lines.push(center("Graceland 1 Subdivision,"));
  lines.push(center("Buaya, Lapu-Lapu City, Cebu"));
  lines.push(`Order-No: ${data.order_id || "—"}`);
  const queueCode = data.order_queue || "——";
  lines.push(center(queueCode));
  lines.push(center("SALES INVOICE"));
  lines.push(`Cashier: ${data.cashier || "—"}`);
  lines.push(rule);
  const dateStr = data.date || "—";
  const timeStr = data.time || "—";
  const queueNum = queueCode;
  const rawId = String(data.order_id || "").replace(/\D/g, "");
  const siNum = "SI#" + rawId.padStart(8, "0");
  lines.push(`${dateStr} | ${timeStr} | ${queueNum} | ${siNum}`);
  lines.push(rule);
  const orderTypeLabel = { dine_in: "DINE IN", takeout: "TAKE OUT", online: "ONLINE ORDER" }[data.order_type || "dine_in"] || "DINE IN";
  lines.push(center(`---------- ${orderTypeLabel} ----------`));
  lines.push(rule);
  // Items
  lines.push("ITEMS");
  (data.items || []).forEach((it) => {
    const name = it.name || "Item";
    const qty = it.qty || 1;
    const price = money((it.price || 0) * qty);
    lines.push(`${qty}x ${name.toUpperCase()}`);
    const mods = [it.temperature, it.size].filter(Boolean).concat(it.addons || []);
    mods.forEach((m) => lines.push(`   ${String(m).toUpperCase()}`));
    lines.push(`   ${price}`);
  });
  lines.push(rule);
  const itemCount = data.item_count != null ? data.item_count : (data.items || []).reduce((s, i) => s + (i.qty || 1), 0);
  lines.push(`${itemCount} Item(s)    Subtotal ${money(data.subtotal)}`);
  // Discount total
  let discountAmt = Number(data.discount || 0);
  const productSale = discountAmt > 0 ? discountAmt : 0;
  lines.push(`Product Sale: ${money(productSale)}`);
  lines.push(`Discount: ${money(discountAmt)}`);
  lines.push(`Convenience Fee: ${money(data.conv_fee)}`);
  lines.push(`TOTAL DUE: ${money(data.total)}`);
  lines.push(`Cash: ${money(data.cash)}`);
  lines.push(`Change: ${money(data.change)}`);
  lines.push(rule);
  lines.push(center("Receipt Issued: " + dateStr));
  lines.push(center("Thank you! Please come again."));
  return lines;
}

function createSimplePdf(lines, width) {
  width = width === 58 ? 58 : 80;
  const fontSize = 9;
  const lineHeight = 12;
  const margin = 10;
  const pageWidth = width === 58 ? 164 : 226; // 58mm or 80mm
  const pageHeight = Math.max(200, lines.length * lineHeight + 40);
  const contentLines = [];
  let y = pageHeight - margin;
  contentLines.push("BT");
  contentLines.push(`/F1 ${fontSize} Tf`);
  contentLines.push(`${margin} ${y} Td`);
  contentLines.push(`${lineHeight} TL`);
  lines.forEach((ln, idx) => {
    if (idx > 0) contentLines.push("T*");
    contentLines.push(`(${escapePdfText(ln)}) Tj`);
  });
  contentLines.push("ET");
  const stream = contentLines.join("\n");
  const objects = [];
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj");
  objects.push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj`);
  objects.push(`4 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj`);
  objects.push("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj");

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj + "\n";
  });
  const xrefPos = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

app.post("/api/receipts/pdf", (req, res) => {
  try {
    const data = req.body || {};
    const lines = buildReceiptPdfLines(data);
    const pdfBuf = createSimplePdf(lines, data.width);
    const id = data.order_id || Date.now().toString(36);
    const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `receipt-${safeId || Date.now().toString(36)}.pdf`;
    const filePath = path.join(RECEIPTS_DIR, fileName);
    fs.writeFileSync(filePath, pdfBuf);
    res.json({ ok: true, file: fileName, url: `/receipts/${fileName}` });
  } catch (err) {
    console.error("[POST /api/receipts/pdf]", err.message);
    res.status(500).json({ error: "PDF generation failed" });
  }
});

// ─── Normalized: Inventory ────────────────────────────────────────────────
app.get("/api/inventory", async (req, res) => {
  try {
    const r = await pool.query("SELECT id, name, current_qty, max_qty, unit, expiry_date, created_at FROM inventory ORDER BY name");
    res.json(r.rows.map(x => ({
      id: x.id, name: x.name, current_qty: Number(x.current_qty), max_qty: Number(x.max_qty),
      unit: x.unit, expiry_date: x.expiry_date, created_at: x.created_at
    })));
  } catch (err) { console.error(err); res.status(500).json({ error: "Database error" }); }
});

// Bulk replace (used by frontend DB.set('inventory', ...))
app.put("/api/inventory", async (req, res) => {
  try {
    const items = Array.isArray(req.body) ? req.body : (req.body && req.body.value) ? req.body.value : [];
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM inventory");
      for (const it of items) {
        await client.query(
          "INSERT INTO inventory (id, name, current_qty, max_qty, unit, expiry_date, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          [it.id, it.name, it.current_qty ?? 0, it.max_qty ?? 0, it.unit ?? null, it.expiry_date || null, it.created_at || new Date().toISOString()]
        );
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: "Database error" }); }
});

app.delete("/api/inventory/:id", async (req, res) => {
  try {
    await pool.query("DELETE FROM inventory WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: "Database error" }); }
});

// ─── Catch-all: serve index.html for any non-API path ─────────────────────
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ─── Start ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
bootstrap()
  .then(() => {
    app.listen(PORT, () => console.log(`🚀 SYNC POS running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("❌ Failed to connect to database:", err.message);
    process.exit(1);
  });
