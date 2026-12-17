const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const DailyReport = require('../models/DailyReport');
const MeetingNote = require('../models/MeetingNote');
const AuditLog = require('../models/AuditLog');
const { getOfficeSettingsDoc, invalidateOfficeSettingsCache } = require('../services/settingsService');
const { sendTelegramMessage } = require('../services/telegramService');
const {
  ensureVapidKeys,
  saveAdminSubscription,
  sendWebPushToAllAdmins,
} = require('../services/webPushService');
const { markAllPastIncomplete } = require('./attendanceController');
const {
  getDateStringInTZ,
  formatReadableTime,
  formatDurationMinutes,
  getMonthDateRange,
} = require('../utils/dateUtils');
const { getClientIp, normalizeIp } = require('../utils/geoUtils');
const { toCsv } = require('../utils/csvExport');
const { logAudit } = require('../utils/auditLogger');

async function getDashboardSummary(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = req.query.date || getDateStringInTZ(new Date(), tz);
    await markAllPastIncomplete(getDateStringInTZ(new Date(), tz));

    const activeEmployees = await Employee.find({ status: 'active' }).sort({ employeeNumber: 1 }).lean();
    const activeIds = activeEmployees.map((e) => e._id);

    const [todayAttendance, todayReports, incompleteCount] = await Promise.all([
      Attendance.find({ date: todayStr, employeeId: { $in: activeIds } }).lean(),
      DailyReport.find({ workDate: todayStr, employeeId: { $in: activeIds } }).lean(),
      Attendance.countDocuments({ status: 'incomplete', employeeId: { $in: activeIds } }),
    ]);

    const presentIds = new Set(
      todayAttendance.filter((a) => a.punchIn?.timestamp || a.status === 'present' || a.status === 'completed' || a.status === 'corrected').map((a) => a.employeeId.toString())
    );
    const workingCount = todayAttendance.filter((a) => a.status === 'working').length;
    const submittedReportIds = new Set(
      todayReports.filter((r) => r.submissionStatus === 'submitted').map((r) => r.employeeId.toString())
    );

    const totalEmployees = activeEmployees.length;
    const presentToday = presentIds.size;
    const absentToday = Math.max(0, totalEmployees - presentToday);
    // Pending daily reports: present employees who haven't submitted yet (or all active if viewing past/today)
    const pendingDailyReports = Math.max(0, totalEmployees - submittedReportIds.size);

    return res.json({
      success: true,
      date: todayStr,
      kpis: {
        totalEmployees,
        presentToday,
        absentToday,
        currentlyWorking: workingCount,
        incompleteAttendance: incompleteCount,
        pendingDailyReports,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getDashboardActivity(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = req.query.date || getDateStringInTZ(new Date(), tz);

    const [latestReports, latestMeetings, exceptions] = await Promise.all([
      DailyReport.find({ workDate: todayStr })
        .populate('employeeId', 'name employeeNumber department')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean(),
      MeetingNote.find()
        .populate('participants', 'name employeeNumber')
        .sort({ meetingDate: -1, createdAt: -1 })
        .limit(8)
        .lean(),
      Attendance.find({ $or: [{ status: 'incomplete' }, { isLate: true, date: todayStr }] })
        .populate('employeeId', 'name employeeNumber department')
        .sort({ date: -1 })
        .limit(15)
        .lean(),
    ]);

    return res.json({
      success: true,
      date: todayStr,
      latestReports,
      latestMeetings,
      exceptions,
    });
  } catch (err) {
    return next(err);
  }
}

// Core PRD screen: Employee Daily Activity View (Attendance + Work Report + Meeting Records chronologically)
async function getEmployeeDailyActivity(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const { employeeId, date } = req.query;
    const targetDate = date || getDateStringInTZ(new Date(), tz);

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'employeeId is required.' });
    }

    const employee = await Employee.findById(employeeId).lean();
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const [attendance, report, meetings] = await Promise.all([
      Attendance.findOne({ employeeId, date: targetDate }).lean(),
      DailyReport.findOne({ employeeId, workDate: targetDate }).lean(),
      MeetingNote.find({
        meetingDate: targetDate,
        $or: [{ createdBy: employeeId }, { participants: employeeId }],
      })
        .populate('participants', 'name employeeNumber')
        .sort({ meetingTime: 1, createdAt: 1 })
        .lean(),
    ]);

    return res.json({
      success: true,
      date: targetDate,
      employee,
      attendance: attendance || null,
      report: report || null,
      meetings,
    });
  } catch (err) {
    return next(err);
  }
}

async function getAttendanceReport(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);
    const month = req.query.month || todayStr.slice(0, 7); // YYYY-MM
    const { startDate, endDate, daysInMonth } = getMonthDateRange(month);

    const [employees, records, reports] = await Promise.all([
      Employee.find({ status: 'active' }).sort({ employeeNumber: 1 }).lean(),
      Attendance.find({ date: { $gte: startDate, $lte: endDate } }).lean(),
      DailyReport.find({ workDate: { $gte: startDate, $lte: endDate }, submissionStatus: 'submitted' }).lean(),
    ]);

    const summary = employees.map((emp) => {
      const empRecs = records.filter((r) => r.employeeId.toString() === emp._id.toString());
      const empReps = reports.filter((r) => r.employeeId.toString() === emp._id.toString());

      const presentDays = empRecs.filter((r) => r.status !== 'absent').length;
      const completedDays = empRecs.filter((r) => r.status === 'completed' || r.status === 'corrected' || r.status === 'present').length;
      const incompleteDays = empRecs.filter((r) => r.status === 'incomplete').length;
      const lateDays = empRecs.filter((r) => r.isLate).length;
      const totalMinutes = empRecs.reduce((sum, r) => sum + (r.totalWorkingMinutes || 0), 0);

      return {
        employeeId: emp._id,
        employeeNumber: emp.employeeNumber,
        name: emp.name,
        department: emp.department,
        presentDays,
        completedDays,
        incompleteDays,
        lateDays,
        reportsSubmitted: empReps.length,
        totalWorkingMinutes: totalMinutes,
        totalWorkingFormatted: formatDurationMinutes(totalMinutes),
      };
    });

    return res.json({
      success: true,
      month,
      startDate,
      endDate,
      daysInMonth,
      summary,
    });
  } catch (err) {
    return next(err);
  }
}

async function getWorkReport(req, res, next) {
  try {
    const { startDate, endDate, employeeId } = req.query;
    const query = {};
    if (startDate || endDate) {
      query.workDate = {};
      if (startDate) query.workDate.$gte = startDate;
      if (endDate) query.workDate.$lte = endDate;
    }
    if (employeeId) query.employeeId = employeeId;

    const reports = await DailyReport.find(query)
      .populate('employeeId', 'name employeeNumber department')
      .sort({ workDate: -1, employeeNumber: 1 })
      .lean();

    return res.json({ success: true, reports });
  } catch (err) {
    return next(err);
  }
}

async function exportReport(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);
    const { type = 'daily_attendance', date, month, startDate, endDate, employeeId, format = 'excel_csv' } = req.query;
    const excelBom = format !== 'csv';

    let csv = '';
    let filename = `${type}_${todayStr}.csv`;

    if (type === 'daily_attendance') {
      const targetDate = date || todayStr;
      filename = `daily_attendance_${targetDate}.csv`;
      const employees = await Employee.find({ status: 'active' }).sort({ employeeNumber: 1 }).lean();
      const records = await Attendance.find({ date: targetDate }).lean();
      const reports = await DailyReport.find({ workDate: targetDate }).lean();
      const recMap = new Map(records.map((r) => [r.employeeId.toString(), r]));
      const repMap = new Map(reports.map((r) => [r.employeeId.toString(), r]));

      const rows = employees.map((emp) => {
        const rec = recMap.get(emp._id.toString());
        const rep = repMap.get(emp._id.toString());
        return {
          date: targetDate,
          employeeNumber: emp.employeeNumber,
          name: emp.name,
          department: emp.department || '',
          punchIn: rec?.punchIn?.timestamp ? formatReadableTime(rec.punchIn.timestamp, tz) : '—',
          punchOut: rec?.punchOut?.timestamp ? formatReadableTime(rec.punchOut.timestamp, tz) : '—',
          hours: formatDurationMinutes(rec?.totalWorkingMinutes),
          late: rec?.isLate ? 'Yes' : 'No',
          earlyOutReason: rec?.earlyPunchOut?.isEarly ? rec.earlyPunchOut.reason : '',
          status: rec ? rec.status : 'absent',
          dailyReport: rep ? rep.submissionStatus : 'pending',
        };
      });

      csv = toCsv(
        [
          { key: 'date', label: 'Date' },
          { key: 'employeeNumber', label: 'Employee Number' },
          { key: 'name', label: 'Employee Name' },
          { key: 'department', label: 'Department' },
          { key: 'punchIn', label: 'Punch In' },
          { key: 'punchOut', label: 'Punch Out' },
          { key: 'hours', label: 'Working Hours' },
          { key: 'late', label: 'Late Arrival' },
          { key: 'earlyOutReason', label: 'Early Punch Out Reason' },
          { key: 'status', label: 'Attendance Status' },
          { key: 'dailyReport', label: 'Daily Report Status' },
        ],
        rows,
        { excelBom }
      );
    } else if (type === 'monthly_attendance') {
      const targetMonth = month || todayStr.slice(0, 7);
      filename = `monthly_attendance_${targetMonth}.csv`;
      const { startDate: s, endDate: e } = getMonthDateRange(targetMonth);
      const [employees, records, reports] = await Promise.all([
        Employee.find({ status: 'active' }).sort({ employeeNumber: 1 }).lean(),
        Attendance.find({ date: { $gte: s, $lte: e } }).lean(),
        DailyReport.find({ workDate: { $gte: s, $lte: e }, submissionStatus: 'submitted' }).lean(),
      ]);

      const rows = employees.map((emp) => {
        const empRecs = records.filter((r) => r.employeeId.toString() === emp._id.toString());
        const empReps = reports.filter((r) => r.employeeId.toString() === emp._id.toString());
        const totalMin = empRecs.reduce((sum, r) => sum + (r.totalWorkingMinutes || 0), 0);
        return {
          month: targetMonth,
          employeeNumber: emp.employeeNumber,
          name: emp.name,
          department: emp.department || '',
          presentDays: empRecs.filter((r) => r.status !== 'absent').length,
          incompleteDays: empRecs.filter((r) => r.status === 'incomplete').length,
          lateDays: empRecs.filter((r) => r.isLate).length,
          reportsSubmitted: empReps.length,
          totalHours: formatDurationMinutes(totalMin),
        };
      });

      csv = toCsv(
        [
          { key: 'month', label: 'Month' },
          { key: 'employeeNumber', label: 'Employee Number' },
          { key: 'name', label: 'Employee Name' },
          { key: 'department', label: 'Department' },
          { key: 'presentDays', label: 'Present Days' },
          { key: 'incompleteDays', label: 'Incomplete Days' },
          { key: 'lateDays', label: 'Late Days' },
          { key: 'reportsSubmitted', label: 'Reports Submitted' },
          { key: 'totalHours', label: 'Total Working Hours' },
        ],
        rows,
        { excelBom }
      );
    } else if (type === 'work_report') {
      filename = `work_reports_${startDate || todayStr}.csv`;
      const query = {};
      if (startDate || endDate) {
        query.workDate = {};
        if (startDate) query.workDate.$gte = startDate;
        if (endDate) query.workDate.$lte = endDate;
      }
      if (employeeId) query.employeeId = employeeId;

      const reports = await DailyReport.find(query)
        .populate('employeeId', 'name employeeNumber department')
        .sort({ workDate: -1 })
        .lean();

      const rows = [];
      for (const rep of reports) {
        for (const task of rep.tasks || []) {
          rows.push({
            workDate: rep.workDate,
            employeeNumber: rep.employeeNumber,
            name: rep.employeeId?.name || '',
            submissionStatus: rep.submissionStatus,
            title: task.title,
            description: task.description,
            status: task.status,
            timeSpentMinutes: task.timeSpentMinutes || 0,
            remarks: task.remarks || '',
          });
        }
      }

      csv = toCsv(
        [
          { key: 'workDate', label: 'Work Date' },
          { key: 'employeeNumber', label: 'Employee Number' },
          { key: 'name', label: 'Employee Name' },
          { key: 'submissionStatus', label: 'Report Status' },
          { key: 'title', label: 'Work Title' },
          { key: 'description', label: 'Work Description' },
          { key: 'status', label: 'Task Status' },
          { key: 'timeSpentMinutes', label: 'Time Spent (Min)' },
          { key: 'remarks', label: 'Remarks' },
        ],
        rows,
        { excelBom }
      );
    } else if (type === 'meetings') {
      filename = `meeting_notes_${startDate || todayStr}.csv`;
      const query = {};
      if (startDate || endDate) {
        query.meetingDate = {};
        if (startDate) query.meetingDate.$gte = startDate;
        if (endDate) query.meetingDate.$lte = endDate;
      }
      const meetings = await MeetingNote.find(query)
        .populate('participants', 'name employeeNumber')
        .sort({ meetingDate: -1 })
        .lean();

      const rows = meetings.map((m) => ({
        meetingDate: m.meetingDate,
        meetingTime: m.meetingTime || '',
        title: m.title,
        createdBy: m.createdByName || '',
        participants: [
          ...(m.participants || []).map((p) => `${p.name} (${p.employeeNumber})`),
          m.participantText || '',
        ]
          .filter(Boolean)
          .join('; '),
        discussionPoints: (m.discussionPoints || []).join(' | '),
        decisions: (m.decisions || []).join(' | '),
        actionItems: (m.actionItems || []).map((a) => `${a.task} [${a.status}]`).join(' | '),
        additionalNotes: m.additionalNotes || '',
      }));

      csv = toCsv(
        [
          { key: 'meetingDate', label: 'Meeting Date' },
          { key: 'meetingTime', label: 'Time' },
          { key: 'title', label: 'Meeting Title' },
          { key: 'createdBy', label: 'Recorded By' },
          { key: 'participants', label: 'Participants' },
          { key: 'discussionPoints', label: 'Discussion Points' },
          { key: 'decisions', label: 'Decisions Taken' },
          { key: 'actionItems', label: 'Action Items' },
          { key: 'additionalNotes', label: 'Additional Notes' },
        ],
        rows,
        { excelBom }
      );
    } else if (type === 'exceptions') {
      filename = `attendance_exceptions_${todayStr}.csv`;
      const query = { $or: [{ status: 'incomplete' }, { isLate: true }, { status: 'corrected' }] };
      if (startDate || endDate) {
        query.date = {};
        if (startDate) query.date.$gte = startDate;
        if (endDate) query.date.$lte = endDate;
      }
      const records = await Attendance.find(query)
        .populate('employeeId', 'name employeeNumber department')
        .sort({ date: -1 })
        .lean();

      const rows = records.map((r) => ({
        date: r.date,
        employeeNumber: r.employeeNumber,
        name: r.employeeId?.name || '',
        punchIn: r.punchIn?.timestamp ? formatReadableTime(r.punchIn.timestamp, tz) : '—',
        punchOut: r.punchOut?.timestamp ? formatReadableTime(r.punchOut.timestamp, tz) : '—',
        status: r.status,
        isLate: r.isLate ? 'Yes' : 'No',
        corrections: (r.correctionHistory || []).length,
      }));

      csv = toCsv(
        [
          { key: 'date', label: 'Date' },
          { key: 'employeeNumber', label: 'Employee Number' },
          { key: 'name', label: 'Employee Name' },
          { key: 'punchIn', label: 'Punch In' },
          { key: 'punchOut', label: 'Punch Out' },
          { key: 'status', label: 'Status' },
          { key: 'isLate', label: 'Late' },
          { key: 'corrections', label: 'Correction Count' },
        ],
        rows,
        { excelBom }
      );
    } else {
      return res.status(400).json({ success: false, message: 'Unsupported export type.' });
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

async function getOfficeSettings(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    return res.json({
      success: true,
      settings,
      detectedClientIp: getClientIp(req),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateOfficeSettings(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc({ fresh: true });
    const oldValue = settings.toObject();

    const {
      officeName,
      location,
      allowedPublicIPs,
      ipVerificationEnabled,
      gpsVerificationEnabled,
      officeStartTime,
      officeCloseTime,
      lateThresholdTime,
      workingDays,
      timezone,
      dailyReportDeadline,
      publicHolidays,
      telegramNotifications,
    } = req.body || {};

    if (officeName !== undefined) settings.officeName = String(officeName).trim();
    if (location) {
      if (location.latitude !== undefined) settings.location.latitude = Number(location.latitude);
      if (location.longitude !== undefined) settings.location.longitude = Number(location.longitude);
      if (location.allowedRadiusMeters !== undefined) {
        settings.location.allowedRadiusMeters = Math.max(10, Number(location.allowedRadiusMeters) || 100);
      }
    }
    if (allowedPublicIPs !== undefined) {
      const list = Array.isArray(allowedPublicIPs)
        ? allowedPublicIPs
        : String(allowedPublicIPs).split(/[\n,]+/);
      settings.allowedPublicIPs = [...new Set(list.map(normalizeIp).filter(Boolean))];
    }
    if (ipVerificationEnabled !== undefined) settings.ipVerificationEnabled = Boolean(ipVerificationEnabled);
    if (gpsVerificationEnabled !== undefined) settings.gpsVerificationEnabled = Boolean(gpsVerificationEnabled);
    if (officeStartTime !== undefined) settings.officeStartTime = String(officeStartTime);
    if (officeCloseTime !== undefined) settings.officeCloseTime = String(officeCloseTime);
    if (lateThresholdTime !== undefined) settings.lateThresholdTime = String(lateThresholdTime);
    if (Array.isArray(workingDays)) settings.workingDays = workingDays.map(Number);
    if (timezone !== undefined) settings.timezone = String(timezone);
    if (dailyReportDeadline !== undefined) settings.dailyReportDeadline = dailyReportDeadline;
    if (Array.isArray(publicHolidays)) {
      settings.publicHolidays = publicHolidays
        .filter((h) => h && h.date && h.name)
        .map((h) => ({ date: String(h.date), name: String(h.name).trim() }));
    }
    if (telegramNotifications !== undefined) {
      settings.telegramNotifications = {
        enabled: Boolean(telegramNotifications.enabled),
        botToken: telegramNotifications.botToken !== undefined ? String(telegramNotifications.botToken).trim() : (settings.telegramNotifications?.botToken || ''),
        chatId: telegramNotifications.chatId !== undefined ? String(telegramNotifications.chatId).trim() : (settings.telegramNotifications?.chatId || ''),
      };
    }

    await settings.save();
    invalidateOfficeSettingsCache();

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: 'OFFICE_SETTINGS_UPDATED',
      targetCollection: 'office_settings',
      targetId: settings._id,
      oldValue,
      newValue: settings.toObject(),
    });

    return res.json({
      success: true,
      message: 'Office verification settings updated.',
      settings,
    });
  } catch (err) {
    return next(err);
  }
}

async function getAuditLogs(req, res, next) {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    return res.json({ success: true, logs });
  } catch (err) {
    return next(err);
  }
}

async function getAdminDashboardBundle(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const realToday = getDateStringInTZ(new Date(), tz);
    const targetDate = req.query.date || realToday;
    await markAllPastIncomplete(realToday);

    const [activeEmployees, dayAttendance, dayReports, incompleteCount, latestMeetings] = await Promise.all([
      Employee.find({ status: 'active' })
        .select('employeeNumber name department designation status requiredWorkingHours')
        .sort({ employeeNumber: 1 })
        .lean(),
      Attendance.find({ date: targetDate }).lean(),
      DailyReport.find({ workDate: targetDate })
        .populate('employeeId', 'name employeeNumber department')
        .sort({ updatedAt: -1 })
        .lean(),
      Attendance.countDocuments({ status: 'incomplete' }),
      MeetingNote.find()
        .select('title meetingDate meetingTime createdByName decisions')
        .sort({ meetingDate: -1, createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    const attMap = new Map(dayAttendance.map((a) => [a.employeeId.toString(), a]));
    const repMap = new Map(dayReports.map((r) => [String(r.employeeId?._id || r.employeeId), r]));

    let presentToday = 0;
    let currentlyWorking = 0;
    let submittedReports = 0;

    const records = activeEmployees.map((emp) => {
      const idStr = emp._id.toString();
      const rec = attMap.get(idStr);
      const rep = repMap.get(idStr);

      if (rec && (rec.punchIn?.timestamp || ['present', 'completed', 'corrected', 'working'].includes(rec.status))) {
        presentToday += 1;
      }
      if (rec && rec.status === 'working') {
        currentlyWorking += 1;
      }
      if (rep && rep.submissionStatus === 'submitted') {
        submittedReports += 1;
      }

      if (rec) {
        return {
          ...rec,
          employee: emp,
          dailyReportStatus: rep ? rep.submissionStatus : 'pending',
          dailyReportTaskCount: rep ? (rep.tasks || []).length : 0,
        };
      }
      return {
        _id: null,
        employeeId: emp._id,
        employeeNumber: emp.employeeNumber,
        employee: emp,
        date: targetDate,
        punchIn: null,
        punchOut: null,
        totalWorkingMinutes: 0,
        isLate: false,
        status: 'absent',
        dailyReportStatus: rep ? rep.submissionStatus : 'pending',
        dailyReportTaskCount: rep ? (rep.tasks || []).length : 0,
      };
    });

    const totalEmployees = activeEmployees.length;

    return res.json({
      success: true,
      date: targetDate,
      kpis: {
        totalEmployees,
        presentToday,
        absentToday: Math.max(0, totalEmployees - presentToday),
        currentlyWorking,
        incompleteAttendance: incompleteCount,
        pendingDailyReports: Math.max(0, totalEmployees - submittedReports),
      },
      records,
      latestReports: dayReports.slice(0, 10),
      latestMeetings,
    });
  } catch (err) {
    return next(err);
  }
}

async function testTelegramAlert(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc({ fresh: true });
    const botToken = String(req.body?.botToken || settings.telegramNotifications?.botToken || '').trim();
    const chatId = String(req.body?.chatId || settings.telegramNotifications?.chatId || '').trim();

    await sendTelegramMessage({
      botToken,
      chatId,
      text: `<b>✅ TaskPulse Connected!</b>\nSuper Admin Punch In & Punch Out alerts are active.`,
    });

    return res.json({
      success: true,
      message: 'Test notification sent to Telegram!',
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: `Telegram test failed: ${err.message}`,
    });
  }
}

async function getPushVapidKey(req, res, next) {
  try {
    const settings = await ensureVapidKeys();
    return res.json({
      success: true,
      publicKey: settings.webPush.vapidPublicKey,
      deviceCount: (settings.webPush.subscriptions || []).length,
    });
  } catch (err) {
    return next(err);
  }
}

async function subscribeAdminPush(req, res, next) {
  try {
    const count = await saveAdminSubscription(req.body?.subscription);
    return res.json({
      success: true,
      message: 'Push notifications enabled on this device!',
      deviceCount: count,
    });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

async function testAdminPush(req, res, next) {
  try {
    const settings = await ensureVapidKeys();
    const result = await sendWebPushToAllAdmins(settings, {
      title: 'TaskPulse Alerts Active',
      body: 'You will now receive instant Punch In & Punch Out alerts on this device.',
      url: '/admin/dashboard.html',
    });
    if (result.sent === 0) {
      return res.status(400).json({
        success: false,
        message: 'No subscribed admin devices yet. Click "Enable Notifications on This Device" first.',
      });
    }
    return res.json({
      success: true,
      message: `Test notification sent to ${result.sent} device(s)!`,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardSummary,
  getDashboardActivity,
  getAdminDashboardBundle,
  getEmployeeDailyActivity,
  getAttendanceReport,
  getWorkReport,
  exportReport,
  getOfficeSettings,
  updateOfficeSettings,
  testTelegramAlert,
  getPushVapidKey,
  subscribeAdminPush,
  testAdminPush,
  getAuditLogs,
};
