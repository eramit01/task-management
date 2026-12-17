const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname);
const FRONTEND_DIR = path.join(ROOT, 'Frontend');
const OUT_DIR = path.join(ROOT, 'hostinger-shared-build');
const RENDER_BACKEND_URL = 'https://task-management-3zmj.onrender.com';

function copyDir(src, dest, excludeNames = []) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (excludeNames.includes(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, excludeNames);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

if (fs.existsSync(OUT_DIR)) {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
}
fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. Copy all Frontend static files (excluding vercel.json)
copyDir(FRONTEND_DIR, OUT_DIR, ['vercel.json']);

// 2. Write .htaccess to route /api/* to api-proxy.php and enforce HTTPS
const htaccess = `RewriteEngine On

# Force HTTPS (required for Mobile GPS Geofencing & PWA)
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# Proxy /api/* to Render Backend via same-origin PHP proxy
RewriteRule ^api/(.*)$ api-proxy.php?__path=$1 [QSA,L]

# Default index
DirectoryIndex index.html
`;
fs.writeFileSync(path.join(OUT_DIR, '.htaccess'), htaccess);

// 3. Write api-proxy.php (same-origin proxy to Render backend, preserves HttpOnly cookies & CSV downloads)
const phpProxy = `<?php
// Same-origin API proxy for Hostinger Shared Hosting -> Render Node.js Backend
$backendBase = '${RENDER_BACKEND_URL}';

$subPath = isset($_GET['__path']) ? ltrim($_GET['__path'], '/') : '';
$queryParams = $_GET;
unset($queryParams['__path']);
$qs = http_build_query($queryParams);
$targetUrl = $backendBase . '/api/' . $subPath . ($qs !== '' ? '?' . $qs : '');

$ch = curl_init($targetUrl);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 15);
curl_setopt($ch, CURLOPT_TIMEOUT, 60);
curl_setopt($ch, CURLOPT_ENCODING, ''); // Enable gzip/deflate compression between Hostinger & Render
curl_setopt($ch, CURLOPT_TCP_KEEPALIVE, 1);

// Forward relevant request headers + real client IP
$reqHeaders = [];
if (!empty($_SERVER['CONTENT_TYPE'])) {
    $reqHeaders[] = 'Content-Type: ' . $_SERVER['CONTENT_TYPE'];
}
if (!empty($_SERVER['HTTP_COOKIE'])) {
    $reqHeaders[] = 'Cookie: ' . $_SERVER['HTTP_COOKIE'];
}
if (!empty($_SERVER['HTTP_ACCEPT'])) {
    $reqHeaders[] = 'Accept: ' . $_SERVER['HTTP_ACCEPT'];
}
$clientIp = $_SERVER['HTTP_CF_CONNECTING_IP']
    ?? $_SERVER['HTTP_X_FORWARDED_FOR']
    ?? $_SERVER['REMOTE_ADDR']
    ?? '';
if ($clientIp !== '') {
    $reqHeaders[] = 'X-Forwarded-For: ' . $clientIp;
}
$reqHeaders[] = 'X-Forwarded-Proto: https';
curl_setopt($ch, CURLOPT_HTTPHEADER, $reqHeaders);

// Forward request body for POST/PATCH/PUT/DELETE
if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
    $rawBody = file_get_contents('php://input');
    curl_setopt($ch, CURLOPT_POSTFIELDS, $rawBody);
}

// Capture response headers (especially Set-Cookie & Content-Disposition)
$respHeaders = [];
curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($curl, $headerLine) use (&$respHeaders) {
    $len = strlen($headerLine);
    $trimmed = trim($headerLine);
    if ($trimmed !== '' && strpos($trimmed, ':') !== false) {
        $respHeaders[] = $trimmed;
    }
    return $len;
});

$body = curl_exec($ch);
if ($body === false) {
    $errMsg = curl_error($ch);
    curl_close($ch);
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode([
        'success' => false,
        'message' => 'Backend server is waking up or unreachable. Please retry in a few seconds.',
        'detail' => $errMsg,
    ]);
    exit;
}

$statusCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

http_response_code($statusCode ?: 200);

foreach ($respHeaders as $h) {
    $lower = strtolower($h);
    if (
        strpos($lower, 'content-type:') === 0 ||
        strpos($lower, 'content-disposition:') === 0 ||
        strpos($lower, 'cache-control:') === 0
    ) {
        header($h, true);
    } elseif (strpos($lower, 'set-cookie:') === 0) {
        // Strip any foreign Domain attribute so cookie binds to this Hostinger subdomain
        $cleanCookie = preg_replace('/;\\s*Domain=[^;]+/i', '', $h);
        header($cleanCookie, false);
    }
}

echo $body;
`;
fs.writeFileSync(path.join(OUT_DIR, 'api-proxy.php'), phpProxy);

console.log('[Build] Hostinger Shared Hosting package ready at:', OUT_DIR);
