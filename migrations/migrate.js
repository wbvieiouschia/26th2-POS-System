// One-time migration: copy `inventory` from legacy `store` table into normalized `inventory` table.
// Usage: node migrations/migrate.js (requires DATABASE_URL env)
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV==='production'?{rejectUnauthorized:false}:false });

(async () => {
  const client = await pool.connect();
  try {
    const r = await client.query("SELECT value FROM store WHERE key='inventory'");
    if (!r.rows.length) { console.log('No inventory in store; skipping.'); return; }
    const items = r.rows[0].value;
    await client.query('BEGIN');
    await client.query('DELETE FROM inventory');
    for (const it of items) {
      await client.query(
        'INSERT INTO inventory (id,name,current_qty,max_qty,unit,expiry_date,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [it.id, it.name, it.current_qty ?? 0, it.max_qty ?? 0, it.unit ?? null, it.expiry_date || null, it.created_at || new Date().toISOString()]
      );
    }
    await client.query('COMMIT');
    console.log(`Migrated ${items.length} inventory items.`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
  } finally {
    client.release();
    await pool.end();
  }
})();