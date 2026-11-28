const AuditLog = require('../models/AuditLog');
const { getClientIp } = require('./geoUtils');

async function logAudit({
  req = null,
  actorId = null,
  actorRole = 'system',
  actorName = '',
  action,
  targetCollection,
  targetId = null,
  oldValue = null,
  newValue = null,
  reason = '',
}) {
  try {
    await AuditLog.create({
      actorId,
      actorRole,
      actorName,
      action,
      targetCollection,
      targetId,
      oldValue,
      newValue,
      reason,
      ipAddress: req ? getClientIp(req) : '',
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit entry:', err.message);
  }
}

module.exports = { logAudit };
