const Attendance = require('../models/Attendance');
const Employee = require('../models/Employee');
const DailyReport = require('../models/DailyReport');
const MeetingNote = require('../models/MeetingNote');
const { getOfficeSettingsDoc } = require('../services/settingsService');
const { notifyPunchIn, notifyPunchOut } = require('../services/telegramService');
const { notifyWebPushPunchIn, notifyWebPushPunchOut } = require('../services/webPushService');
const { getClientIp, calculateDistanceMeters, isIpAllowed } = require('../utils/geoUtils');
const {
  getDateStringInTZ,
  getTimeStringInTZ,
  isTimeAfter,
  getWeekStartDate,
} = require('../utils/dateUtils');
const { logAudit } = require('../utils/auditLogger');

async function verifyOfficePresence(req, settings) {
  const clientIp = getClientIp(req);
  const { latitude, longitude, accuracy } = req.body || {};

  const ipCheckEnabled = Boolean(settings.ipVerificationEnabled);
  const gpsCheckEnabled = Boolean(settings.gpsVerificationEnabled);

  let ipVerified = true;
  if (ipCheckEnabled) {
    ipVerified = isIpAllowed(clientIp, settings.allowedPublicIPs);
    if (!ipVerified) {
      return {
        ok: false,
        status: 403,
        message: `Office Wi-Fi/IP verification failed. Your current IP (${clientIp || 'unknown'}) is not in the office allowlist.`,
      };
    }
  }

  let gpsVerified = true;
  let distanceMeters = null;
  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    !Number.isNaN(latitude) &&
    !Number.isNaN(longitude);

  if (hasCoords && settings.location?.latitude != null && settings.location?.longitude != null) {
    distanceMeters = calculateDistanceMeters(
      latitude,
      longitude,
      settings.location.latitude,
      settings.location.longitude
    );
  }

  if (gpsCheckEnabled) {
    if (!hasCoords) {
      return {
        ok: false,
        status: 400,
        message: 'GPS location is required for attendance. Please allow location permission and try again.',
      };
    }
    const allowedRadius = settings.location?.allowedRadiusMeters || 100;
    // Allow a small indoor GPS accuracy buffer (capped at 50m) so indoor signal drift doesn't falsely block staff
    const accuracyBuffer = typeof accuracy === 'number' && accuracy > 0 ? Math.min(Math.round(accuracy), 50) : 0;
    const effectiveDistance = Math.max(0, distanceMeters - accuracyBuffer);
    gpsVerified = distanceMeters !== null && effectiveDistance <= allowedRadius;
    if (!gpsVerified) {
      return {
        ok: false,
        status: 403,
        message: `Outside office GPS geofence. You are ${distanceMeters}m away (allowed radius: ${allowedRadius}m).`,
      };
    }
  }

  return {
    ok: true,
    clientIp,
    location: hasCoords
      ? {
        latitude,
        longitude,
        accuracy: typeof accuracy === 'number' ? Math.round(accuracy) : null,
        distanceMeters,
      }
      : null,
    verification: {
      ipVerified,
      gpsVerified,
      ipCheckEnabled,
      gpsCheckEnabled,
      status: ipCheckEnabled || gpsCheckEnabled ? 'verified' : 'bypassed',
    },
  };
}

let lastGlobalIncompleteSweepDate = '';
const employeeIncompleteSweepMap = new Map();

async function markPastIncompleteForEmployee(employeeId, todayStr) {
  const key = String(employeeId);
  if (employeeIncompleteSweepMap.get(key) === todayStr || lastGlobalIncompleteSweepDate === todayStr) {
    return;
  }
  await Attendance.updateMany(
    {
      employeeId,
      date: { $lt: todayStr },
      status: 'working',
      'punchOut.timestamp': null,
    },
    { $set: { status: 'incomplete' } }
  );
  employeeIncompleteSweepMap.set(key, todayStr);
}

async function markAllPastIncomplete(todayStr) {
  if (lastGlobalIncompleteSweepDate === todayStr) {
    return;
  }
  await Attendance.updateMany(
    {
      date: { $lt: todayStr },
      status: 'working',
      'punchOut.timestamp': null,
    },
    { $set: { status: 'incomplete' } }
  );
  lastGlobalIncompleteSweepDate = todayStr;
}

async function punchIn(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const now = new Date();
    const todayStr = getDateStringInTZ(now, tz);

    await markPastIncompleteForEmployee(req.user.id, todayStr);

    const existing = await Attendance.findOne({
      employeeId: req.user.id,
      date: todayStr,
    });

    if (existing && existing.punchIn?.timestamp) {
      return res.status(409).json({
        success: false,
        message: 'You have already Punched In today.',
        attendance: existing,
      });
    }

    const verificationResult = await verifyOfficePresence(req, settings);
    if (!verificationResult.ok) {
      await logAudit({
        req,
        actorId: req.user.id,
        actorRole: 'employee',
        actorName: req.user.name,
        action: 'PUNCH_IN_REJECTED',
        targetCollection: 'attendance',
        newValue: { date: todayStr, clientIp: getClientIp(req), body: req.body },
        reason: verificationResult.message,
      });
      return res.status(verificationResult.status).json({
        success: false,
        message: verificationResult.message,
      });
    }

    const currentTimeHHMM = getTimeStringInTZ(now, tz);
    const isLate = isTimeAfter(currentTimeHHMM, settings.lateThresholdTime || '10:15');

    const record = await Attendance.create({
      employeeId: req.user.id,
      employeeNumber: req.user.employeeNumber,
      date: todayStr,
      punchIn: {
        timestamp: now,
        ipAddress: verificationResult.clientIp,
        location: verificationResult.location,
        verification: verificationResult.verification,
      },
      totalWorkingMinutes: 0,
      isLate,
      status: 'working',
    });

    notifyPunchIn({ settings, user: req.user, record, tz });
    notifyWebPushPunchIn({ settings, user: req.user, record, tz });

    return res.status(201).json({
      success: true,
      message: 'Punch In recorded successfully.',
      attendance: record,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'You have already Punched In today.',
      });
    }
    return next(err);
  }
}

async function punchOut(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const now = new Date();
    const todayStr = getDateStringInTZ(now, tz);

    const record = await Attendance.findOne({
      employeeId: req.user.id,
      date: todayStr,
    });

    if (!record || !record.punchIn?.timestamp) {
      return res.status(400).json({
        success: false,
        message: 'Cannot Punch Out without Punching In first.',
      });
    }

    if (record.punchOut?.timestamp) {
      return res.status(409).json({
        success: false,
        message: 'You have already Punched Out today.',
        attendance: record,
      });
    }

    // Optional enforcement: daily report deadline before punch out
    if (settings.dailyReportDeadline === 'before_punch_out') {
      const todayReport = await DailyReport.findOne({
        employeeId: req.user.id,
        workDate: todayStr,
        submissionStatus: 'submitted',
      });
      if (!todayReport) {
        return res.status(400).json({
          success: false,
          message: 'Please submit your Daily Work Report before Punching Out.',
          code: 'REPORT_REQUIRED',
        });
      }
    }

    const diffMs = Math.max(0, now.getTime() - new Date(record.punchIn.timestamp).getTime());
    const totalWorkingMinutes = Math.round(diffMs / 60000);

    // Check employee's admin-configured required working hours
    const requiredHours = req.user.requiredWorkingHours ?? 8;
    const requiredMinutes = Math.round(requiredHours * 60);
    const isEarly = totalWorkingMinutes < requiredMinutes;
    const earlyOutReason = req.body?.earlyOutReason ? String(req.body.earlyOutReason).trim() : '';

    if (isEarly && !earlyOutReason) {
      return res.status(400).json({
        success: false,
        code: 'EARLY_PUNCH_OUT_REASON_REQUIRED',
        message: `Your required working duration is ${requiredHours}h (${requiredMinutes} min), and you have completed ${totalWorkingMinutes} min. Please provide a reason for early Punch Out.`,
        requiredHours,
        requiredMinutes,
        workedMinutes: totalWorkingMinutes,
      });
    }

    const verificationResult = await verifyOfficePresence(req, settings);
    if (!verificationResult.ok) {
      await logAudit({
        req,
        actorId: req.user.id,
        actorRole: 'employee',
        actorName: req.user.name,
        action: 'PUNCH_OUT_REJECTED',
        targetCollection: 'attendance',
        targetId: record._id,
        newValue: { date: todayStr, clientIp: getClientIp(req), body: req.body },
        reason: verificationResult.message,
      });
      return res.status(verificationResult.status).json({
        success: false,
        message: verificationResult.message,
      });
    }

    record.punchOut = {
      timestamp: now,
      ipAddress: verificationResult.clientIp,
      location: verificationResult.location,
      verification: verificationResult.verification,
    };
    record.totalWorkingMinutes = totalWorkingMinutes;
    record.earlyPunchOut = {
      isEarly,
      requiredMinutes,
      workedMinutes: totalWorkingMinutes,
      reason: isEarly ? earlyOutReason : '',
    };
    record.status = 'completed';

    await record.save();

    notifyPunchOut({ settings, user: req.user, record, tz });
    notifyWebPushPunchOut({ settings, user: req.user, record, tz });

    if (isEarly) {
      await logAudit({
        req,
        actorId: req.user.id,
        actorRole: 'employee',
        actorName: req.user.name,
        action: 'EARLY_PUNCH_OUT',
        targetCollection: 'attendance',
        targetId: record._id,
        newValue: {
          date: todayStr,
          workedMinutes: totalWorkingMinutes,
          requiredMinutes,
        },
        reason: earlyOutReason,
      });
    }

    return res.json({
      success: true,
      message: isEarly
        ? 'Early Punch Out recorded with your reason.'
        : 'Punch Out recorded successfully.',
      attendance: record,
    });
  } catch (err) {
    return next(err);
  }
}

async function getTodayAttendance(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);

    await markPastIncompleteForEmployee(req.user.id, todayStr);

    const attendance = await Attendance.findOne({
      employeeId: req.user.id,
      date: todayStr,
    }).lean();

    const report = await DailyReport.findOne({
      employeeId: req.user.id,
      workDate: todayStr,
    }).lean();

    return res.json({
      success: true,
      date: todayStr,
      timezone: tz,
      requiredWorkingHours: req.user.requiredWorkingHours ?? 8,
      attendance: attendance || null,
      dailyReportStatus: report ? report.submissionStatus : 'pending',
      dailyReportTaskCount: report ? report.tasks.length : 0,
      verificationConfig: {
        ipVerificationEnabled: settings.ipVerificationEnabled,
        gpsVerificationEnabled: settings.gpsVerificationEnabled,
        allowedRadiusMeters: settings.location?.allowedRadiusMeters || 100,
        dailyReportDeadline: settings.dailyReportDeadline,
        clientIp: getClientIp(req),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyAttendance(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);
    await markPastIncompleteForEmployee(req.user.id, todayStr);

    const { filter, startDate, endDate } = req.query;
    const query = { employeeId: req.user.id };

    if (filter === 'today') {
      query.date = todayStr;
    } else if (filter === 'week') {
      query.date = { $gte: getWeekStartDate(todayStr), $lte: todayStr };
    } else if (filter === 'month') {
      query.date = { $gte: `${todayStr.slice(0, 7)}-01`, $lte: todayStr };
    } else if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = startDate;
      if (endDate) query.date.$lte = endDate;
    }

    const records = await Attendance.find(query).sort({ date: -1 }).limit(120).lean();

    const dates = records.map((r) => r.date);
    const reports = await DailyReport.find({
      employeeId: req.user.id,
      workDate: { $in: dates },
    })
      .select('workDate submissionStatus tasks')
      .lean();

    const reportByDate = new Map(reports.map((r) => [r.workDate, r]));

    const enriched = records.map((rec) => {
      const rep = reportByDate.get(rec.date);
      return {
        ...rec,
        dailyReportStatus: rep ? rep.submissionStatus : 'pending',
        dailyReportTaskCount: rep ? rep.tasks.length : 0,
      };
    });

    return res.json({
      success: true,
      records: enriched,
    });
  } catch (err) {
    return next(err);
  }
}

async function adminListAttendance(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);
    await markAllPastIncomplete(todayStr);

    const { date, startDate, endDate, employeeId, status, department } = req.query;

    const empFilter = {};
    if (department) empFilter.department = department;
    if (employeeId) empFilter._id = employeeId;

    const employees = await Employee.find(empFilter).sort({ employeeNumber: 1 }).lean();
    const employeeIds = employees.map((e) => e._id);
    const employeeMap = new Map(employees.map((e) => [e._id.toString(), e]));

    // Single-date view: include absent employees as virtual rows for complete visibility
    if (date) {
      const records = await Attendance.find({
        date,
        employeeId: { $in: employeeIds },
      }).lean();

      const reports = await DailyReport.find({
        workDate: date,
        employeeId: { $in: employeeIds },
      })
        .select('employeeId submissionStatus tasks')
        .lean();

      const recMap = new Map(records.map((r) => [r.employeeId.toString(), r]));
      const repMap = new Map(reports.map((r) => [r.employeeId.toString(), r]));

      let rows = employees
        .filter((emp) => emp.status === 'active' || recMap.has(emp._id.toString()))
        .map((emp) => {
          const rec = recMap.get(emp._id.toString());
          const rep = repMap.get(emp._id.toString());
          if (rec) {
            return {
              ...rec,
              employee: emp,
              dailyReportStatus: rep ? rep.submissionStatus : 'pending',
              dailyReportTaskCount: rep ? rep.tasks.length : 0,
            };
          }
          return {
            _id: null,
            employeeId: emp._id,
            employeeNumber: emp.employeeNumber,
            employee: emp,
            date,
            punchIn: null,
            punchOut: null,
            totalWorkingMinutes: 0,
            isLate: false,
            status: 'absent',
            dailyReportStatus: rep ? rep.submissionStatus : 'pending',
            dailyReportTaskCount: rep ? rep.tasks.length : 0,
          };
        });

      if (status && status !== 'all') {
        rows = rows.filter((r) => r.status === status);
      }

      return res.json({ success: true, date, records: rows });
    }

    // Multi-date query
    const query = { employeeId: { $in: employeeIds } };
    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = startDate;
      if (endDate) query.date.$lte = endDate;
    }
    if (status && status !== 'all') {
      query.status = status;
    }

    const records = await Attendance.find(query).sort({ date: -1, employeeNumber: 1 }).limit(300).lean();
    const enriched = records.map((r) => ({
      ...r,
      employee: employeeMap.get(r.employeeId.toString()) || null,
    }));

    return res.json({ success: true, records: enriched });
  } catch (err) {
    return next(err);
  }
}

async function adminGetAttendance(req, res, next) {
  try {
    const record = await Attendance.findById(req.params.id).populate('employeeId').lean();
    if (!record) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }
    return res.json({ success: true, record });
  } catch (err) {
    return next(err);
  }
}

async function adminCorrectAttendance(req, res, next) {
  try {
    const { punchInTime, punchOutTime, status, reason, employeeId, date } = req.body || {};

    if (!reason || !String(reason).trim()) {
      return res.status(400).json({
        success: false,
        message: 'A correction reason is required for the audit trail.',
      });
    }

    let record = null;
    if (req.params.id && req.params.id !== 'new') {
      record = await Attendance.findById(req.params.id);
    } else if (employeeId && date) {
      record = await Attendance.findOne({ employeeId, date });
      if (!record) {
        const emp = await Employee.findById(employeeId);
        if (!emp) {
          return res.status(404).json({ success: false, message: 'Employee not found.' });
        }
        record = new Attendance({
          employeeId: emp._id,
          employeeNumber: emp.employeeNumber,
          date,
          status: 'corrected',
        });
      }
    }

    if (!record) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }

    const previousState = {
      punchIn: record.punchIn?.timestamp || null,
      punchOut: record.punchOut?.timestamp || null,
      totalWorkingMinutes: record.totalWorkingMinutes,
      status: record.status,
    };

    if (punchInTime !== undefined) {
      const dt = punchInTime ? new Date(punchInTime) : null;
      if (dt && Number.isNaN(dt.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid Punch In timestamp.' });
      }
      record.punchIn = {
        ...(record.punchIn?.toObject ? record.punchIn.toObject() : record.punchIn || {}),
        timestamp: dt,
        verification: {
          ipVerified: true,
          gpsVerified: true,
          ipCheckEnabled: false,
          gpsCheckEnabled: false,
          status: 'corrected',
        },
      };
    }

    if (punchOutTime !== undefined) {
      const dt = punchOutTime ? new Date(punchOutTime) : null;
      if (dt && Number.isNaN(dt.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid Punch Out timestamp.' });
      }
      record.punchOut = {
        ...(record.punchOut?.toObject ? record.punchOut.toObject() : record.punchOut || {}),
        timestamp: dt,
        verification: {
          ipVerified: true,
          gpsVerified: true,
          ipCheckEnabled: false,
          gpsCheckEnabled: false,
          status: 'corrected',
        },
      };
    }

    if (record.punchIn?.timestamp && record.punchOut?.timestamp) {
      const diffMs = new Date(record.punchOut.timestamp).getTime() - new Date(record.punchIn.timestamp).getTime();
      if (diffMs < 0) {
        return res.status(400).json({
          success: false,
          message: 'Punch Out time cannot be earlier than Punch In time.',
        });
      }
      record.totalWorkingMinutes = Math.round(diffMs / 60000);
    } else {
      record.totalWorkingMinutes = 0;
    }

    const allowedStatuses = ['present', 'working', 'completed', 'incomplete', 'absent', 'corrected'];
    if (status && allowedStatuses.includes(status)) {
      record.status = status;
    } else {
      record.status = 'corrected';
    }

    const newState = {
      punchIn: record.punchIn?.timestamp || null,
      punchOut: record.punchOut?.timestamp || null,
      totalWorkingMinutes: record.totalWorkingMinutes,
      status: record.status,
    };

    record.correctionHistory.push({
      correctedBy: req.user.id,
      correctedByName: req.user.name,
      reason: String(reason).trim(),
      previousState,
      newState,
      correctedAt: new Date(),
    });

    await record.save();

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: 'ATTENDANCE_CORRECTED',
      targetCollection: 'attendance',
      targetId: record._id,
      oldValue: previousState,
      newValue: newState,
      reason: String(reason).trim(),
    });

    return res.json({
      success: true,
      message: 'Attendance corrected and logged in audit trail.',
      record,
    });
  } catch (err) {
    return next(err);
  }
}

async function getEmployeeDashboardBundle(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);
    await markPastIncompleteForEmployee(req.user.id, todayStr);

    const [todayAtt, todayRep, recentRecords, todayMeetings] = await Promise.all([
      Attendance.findOne({ employeeId: req.user.id, date: todayStr }).lean(),
      DailyReport.findOne({ employeeId: req.user.id, workDate: todayStr })
        .select('submissionStatus tasks')
        .lean(),
      Attendance.find({ employeeId: req.user.id })
        .sort({ date: -1 })
        .limit(6)
        .select('date punchIn.timestamp punchOut.timestamp totalWorkingMinutes status isLate')
        .lean(),
      MeetingNote.find({
        meetingDate: todayStr,
        $or: [{ createdBy: req.user.id }, { participants: req.user.id }],
      })
        .sort({ meetingTime: 1, createdAt: -1 })
        .limit(10)
        .select('title meetingDate meetingTime decisions')
        .lean(),
    ]);

    return res.json({
      success: true,
      date: todayStr,
      timezone: tz,
      requiredWorkingHours: req.user.requiredWorkingHours ?? 8,
      attendance: todayAtt || null,
      dailyReportStatus: todayRep ? todayRep.submissionStatus : 'pending',
      dailyReportTaskCount: todayRep ? todayRep.tasks.length : 0,
      verificationConfig: {
        ipVerificationEnabled: settings.ipVerificationEnabled,
        gpsVerificationEnabled: settings.gpsVerificationEnabled,
        allowedRadiusMeters: settings.location?.allowedRadiusMeters || 100,
        dailyReportDeadline: settings.dailyReportDeadline,
      },
      recentRecords,
      todayMeetings,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  punchIn,
  punchOut,
  getTodayAttendance,
  getMyAttendance,
  getEmployeeDashboardBundle,
  adminListAttendance,
  adminGetAttendance,
  adminCorrectAttendance,
  markAllPastIncomplete,
};
