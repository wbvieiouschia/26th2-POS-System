-- Normalized schema for 26th2 POS (incremental: coexists with legacy `store` table)
-- Run once against your Postgres/Supabase database.

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(50) PRIMARY KEY,
  account_id VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(20) NOT NULL,
  pin VARCHAR(20) NOT NULL,
  admin_access BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  emoji VARCHAR(10),
  key VARCHAR(100) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  emoji VARCHAR(10),
  category_id VARCHAR(50) REFERENCES categories(id),
  base_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  has_temperature BOOLEAN DEFAULT FALSE,
  has_size BOOLEAN DEFAULT FALSE,
  has_addon BOOLEAN DEFAULT FALSE,
  serving_var VARCHAR(20) DEFAULT 'BOTH',
  sizes_enabled JSONB DEFAULT '[]',
  medium_add NUMERIC(10,2) DEFAULT 0,
  large_add NUMERIC(10,2) DEFAULT 0,
  storage_type VARCHAR(20) DEFAULT 'fresh',
  batch_qty INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_recipes (
  id SERIAL PRIMARY KEY,
  product_id VARCHAR(50) REFERENCES products(id) ON DELETE CASCADE,
  stock_id VARCHAR(50),
  qty NUMERIC(10,2) NOT NULL,
  unit VARCHAR(20)
);

CREATE TABLE IF NOT EXISTS addons (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  emoji VARCHAR(10),
  price NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS inventory (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  current_qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit VARCHAR(20),
  expiry_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(50) PRIMARY KEY,
  order_code VARCHAR(20) NOT NULL,
  order_queue VARCHAR(20),
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  cash_tendered NUMERIC(10,2) NOT NULL DEFAULT 0,
  cashier_id VARCHAR(50),
  cashier_name VARCHAR(100),
  order_type VARCHAR(20) DEFAULT 'dine_in',
  discount_type VARCHAR(50),
  discount_amount NUMERIC(10,2) DEFAULT 0,
  conv_fee NUMERIC(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id VARCHAR(50) PRIMARY KEY,
  order_id VARCHAR(50) REFERENCES orders(id) ON DELETE CASCADE,
  product_id VARCHAR(50),
  name VARCHAR(100) NOT NULL,
  temperature VARCHAR(20),
  size VARCHAR(20),
  addons JSONB DEFAULT '[]',
  price NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS order_custom_discounts (
  id SERIAL PRIMARY KEY,
  order_id VARCHAR(50) REFERENCES orders(id) ON DELETE CASCADE,
  name VARCHAR(100),
  amount NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS waste (
  id VARCHAR(50) PRIMARY KEY,
  stock_id VARCHAR(50),
  stock_name VARCHAR(100),
  qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit VARCHAR(20),
  reason VARCHAR(50),
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id VARCHAR(50) PRIMARY KEY,
  stock_id VARCHAR(50),
  stock_name VARCHAR(100),
  unit VARCHAR(20),
  qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  shift VARCHAR(10),
  staff_id VARCHAR(50),
  staff_name VARCHAR(100),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS handovers (
  id VARCHAR(50) PRIMARY KEY,
  date DATE NOT NULL,
  time VARCHAR(10),
  outgoing_staff_id VARCHAR(50),
  outgoing_staff_name VARCHAR(100),
  shift VARCHAR(10),
  status VARCHAR(20) DEFAULT 'pending_ack',
  acknowledged_by VARCHAR(50),
  acknowledged_name VARCHAR(100),
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS handover_items (
  id SERIAL PRIMARY KEY,
  handover_id VARCHAR(50) REFERENCES handovers(id) ON DELETE CASCADE,
  stock_id VARCHAR(50),
  name VARCHAR(100),
  unit VARCHAR(20),
  expected_qty NUMERIC(10,2) DEFAULT 0,
  counted_qty NUMERIC(10,2) DEFAULT 0,
  discrepancy NUMERIC(10,2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attendance (
  id VARCHAR(50) PRIMARY KEY,
  account_id VARCHAR(50),
  name VARCHAR(100),
  date DATE NOT NULL,
  clock_in VARCHAR(10),
  clock_out VARCHAR(10)
);

CREATE TABLE IF NOT EXISTS system_log (
  id VARCHAR(50) PRIMARY KEY,
  account_id VARCHAR(50),
  name VARCHAR(100),
  date DATE,
  sign_in VARCHAR(10),
  sign_out VARCHAR(10)
);

CREATE TABLE IF NOT EXISTS expenses (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL
);
