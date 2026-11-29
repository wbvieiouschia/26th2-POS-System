# PHP + PDO Backend (optional)

This folder provides an alternative backend using PHP PDO for Postgres/Supabase.

Usage:
- Host on a PHP server (Apache/Nginx) with PDO_PGSQL enabled.
- Set `DATABASE_URL` (or DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASS).
- Route requests to `php/api.php` (e.g. via `.htaccess` rewrite or front controller).
- The Node.js backend in `server.js` remains the primary deployment target for Render.