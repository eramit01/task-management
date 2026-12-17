function normalizeIp(ip) {
  if (!ip) return '';
  let clean = String(ip).trim();
  if (clean.includes(',')) {
    clean = clean.split(',')[0].trim();
  }
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice(7);
  }
  return clean;
}

function isPrivateIp(ip) {
  if (!ip) return true;
  return (
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
    ip === '127.0.0.1' ||
    ip === '::1'
  );
}

function getClientIp(req) {
  // Behind Vercel -> Render double proxy, x-forwarded-for holds "realClientIp, vercelProxyIp, ..."
  const xff = req.headers['x-forwarded-for'];
  if (xff) {
    const candidates = String(xff)
      .split(',')
      .map((s) => normalizeIp(s))
      .filter(Boolean);
    const publicIp = candidates.find((ip) => !isPrivateIp(ip));
    if (publicIp) return publicIp;
    if (candidates.length > 0) return candidates[0];
  }
  return normalizeIp(req.ip || req.socket?.remoteAddress || '');
}

function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function isIpAllowed(clientIp, allowedIPs = []) {
  const normalizedClient = normalizeIp(clientIp);
  const normalizedAllowed = allowedIPs.map(normalizeIp).filter(Boolean);
  if (normalizedAllowed.includes(normalizedClient)) return true;
  // Treat IPv4 and IPv6 loopback as equivalent when either is allowlisted
  const isLoopback = normalizedClient === '127.0.0.1' || normalizedClient === '::1';
  if (isLoopback && (normalizedAllowed.includes('127.0.0.1') || normalizedAllowed.includes('::1'))) {
    return true;
  }
  return false;
}

module.exports = {
  normalizeIp,
  getClientIp,
  calculateDistanceMeters,
  isIpAllowed,
};
