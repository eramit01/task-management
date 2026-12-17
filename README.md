# TaskPulse – Employee Task Management System (v1.0)

Unified single-server Employee Attendance, Daily Work Reporting & Meeting Notes PWA (Node.js + Express + MongoDB Atlas + Vanilla HTML/CSS/JS).

## Hostinger Subdomain Deployment (Single App: Backend + Frontend Together)

### Step 1: Generate the Unified Build
Run from the project root:
```bash
npm run build:hostinger
```
This generates:
- `hostinger-build/` (self-contained unified Node.js app with `server.js`, `package.json`, `src/`, and `public/` frontend)
- `taskpulse-hostinger-build.zip` (ready to upload directly to Hostinger)

### Step 2: Create Subdomain & Node.js App in Hostinger hPanel
1. Go to **Hostinger hPanel -> Domains -> Subdomains** and create your subdomain (e.g. `app.yourdomain.com` or `tasks.yourdomain.com`).
2. Enable **SSL (HTTPS)** for the subdomain (required for mobile GPS geofencing & PWA install).
3. Go to **Websites -> Add Website -> Node.js Web App** (or attach to your subdomain):
   - **Upload** `taskpulse-hostinger-build.zip` (extract so `package.json`, `server.js`, `src/`, `public/` are in the app root)
   - **Node.js Version:** `20.x` (or `18+`)
   - **Entry File / Start Command:** `server.js` (`npm start`)
   - **Build Command:** `npm install`

### Step 3: Set Environment Variables in Hostinger
Add these environment variables in Hostinger's Node.js settings (or create a `.env` file in the app root):
```env
NODE_ENV=production
MONGODB_URI=your-mongodb-atlas-uri
SESSION_SECRET=replace-with-long-random-32-char-secret
CLIENT_ORIGIN=https://tasks.yourdomain.com
TRUST_PROXY=1
TIMEZONE=Asia/Kolkata
DEFAULT_ADMIN_EMAIL=admin@company.com
DEFAULT_ADMIN_PASSWORD=your-strong-admin-password
```

### Step 4: Verify Live
1. Open `https://tasks.yourdomain.com/api/v1/health` -> should return `{"success":true,"status":"ok","dbState":"connected"}`.
2. Open `https://tasks.yourdomain.com` -> log in as Super Admin, verify **Employees** and **Settings** (Office GPS & Radius).
