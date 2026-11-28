# Employee Task Management System (TaskPulse v1.0)

Internal Employee Attendance, Daily Work Reporting, and Meeting Notes PWA built with Vanilla HTML/CSS/JS, Node.js + Express, and MongoDB Atlas.

## Deployment Guide (GitHub + Render Backend + Vercel Frontend)

### 1. Push to GitHub
Make sure `.env` and `node_modules/` are ignored (already configured in `.gitignore`), then push the repository to GitHub.

### 2. Deploy Backend on Render
1. Go to [Render](https://render.com) -> **New Web Service** -> connect your GitHub repo.
2. Configure:
   - **Root Directory:** `Backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Add **Environment Variables** in Render:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = your MongoDB Atlas connection string
   - `SESSION_SECRET` = a long random secret string (32+ chars)
   - `CLIENT_ORIGIN` = `https://your-app.vercel.app`
   - `TRUST_PROXY` = `1`
   - `TIMEZONE` = `Asia/Kolkata`
   - `DEFAULT_ADMIN_EMAIL` = `admin@company.com`
   - `DEFAULT_ADMIN_PASSWORD` = your strong admin password
4. Deploy and copy your live Render URL (e.g. `https://taskpulse-api.onrender.com`).

### 3. Deploy Frontend on Vercel
1. Open `Frontend/vercel.json` and replace `https://YOUR-RENDER-BACKEND.onrender.com` with your actual Render backend URL, then commit & push to GitHub.
   - This proxies `/api/*` through Vercel as same-origin so session cookies work reliably on mobile Safari, Chrome, and PWA!
2. Go to [Vercel](https://vercel.com) -> **Add New Project** -> import the same GitHub repo.
3. Configure:
   - **Root Directory:** `Frontend`
   - **Framework Preset:** `Other`
4. Click **Deploy**.

### 4. First-Time Production Setup
1. Open your Vercel URL and sign in to **Super Admin**.
2. Go to **Employees** and add your real team members (along with each employee's **Required Working Hours / Day**).
3. Go to **Settings**, set your office GPS coordinates, allowed radius (e.g. `100` m), and office public IP, enable verification, and save.
