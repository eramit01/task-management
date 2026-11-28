const DailyReport = require('../models/DailyReport');
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const { getOfficeSettingsDoc } = require('../services/settingsService');
const { getDateStringInTZ } = require('../utils/dateUtils');
const { logAudit } = require('../utils/auditLogger');

function sanitizeTasks(tasks) {
  if (!Array.isArray(tasks)) return [];
  const validStatuses = ['completed', 'in_progress', 'pending'];
  return tasks
    .filter((t) => t && String(t.title || '').trim() && String(t.description || '').trim())
    .map((t) => ({
      title: String(t.title).trim(),
      description: String(t.description).trim(),
      status: validStatuses.includes(t.status) ? t.status : 'in_progress',
      timeSpentMinutes: Number(t.timeSpentMinutes) > 0 ? Math.round(Number(t.timeSpentMinutes)) : 0,
      remarks: t.remarks ? String(t.remarks).trim() : '',
      createdAt: t.createdAt ? new Date(t.createdAt) : new Date(),
    }));
}

async function createOrSaveReport(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);

    const { workDate, tasks, submissionStatus } = req.body || {};
    const targetDate = workDate || todayStr;

    // Employees can only create/edit today's report
    if (targetDate !== todayStr) {
      return res.status(403).json({
        success: false,
        message: 'Employees can only submit or edit reports for today. Historical reports are read-only.',
      });
    }

    // If deadline is before_punch_out, block edits after punch out
    if (settings.dailyReportDeadline === 'before_punch_out') {
      const todayAttendance = await Attendance.findOne({
        employeeId: req.user.id,
        date: todayStr,
      });
      if (todayAttendance?.punchOut?.timestamp) {
        return res.status(403).json({
          success: false,
          message: 'Daily report editing is locked after Punch Out.',
        });
      }
    }

    const cleanTasks = sanitizeTasks(tasks);
    if (cleanTasks.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please add at least one work entry with a title and description.',
      });
    }

    const status = submissionStatus === 'submitted' ? 'submitted' : 'draft';

    let report = await DailyReport.findOne({
      employeeId: req.user.id,
      workDate: targetDate,
    });

    if (report) {
      report.tasks = cleanTasks;
      report.submissionStatus = status;
      if (status === 'submitted') {
        report.submittedAt = new Date();
      }
      await report.save();
    } else {
      report = await DailyReport.create({
        employeeId: req.user.id,
        employeeNumber: req.user.employeeNumber,
        workDate: targetDate,
        tasks: cleanTasks,
        submissionStatus: status,
        submittedAt: status === 'submitted' ? new Date() : null,
      });
    }

    return res.status(201).json({
      success: true,
      message: status === 'submitted' ? 'Daily work report submitted!' : 'Draft saved.',
      report,
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyReports(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    const query = { employeeId: req.user.id };
    if (startDate || endDate) {
      query.workDate = {};
      if (startDate) query.workDate.$gte = startDate;
      if (endDate) query.workDate.$lte = endDate;
    }

    const reports = await DailyReport.find(query).sort({ workDate: -1 }).limit(90).lean();
    return res.json({ success: true, reports });
  } catch (err) {
    return next(err);
  }
}

async function getMyReportByDate(req, res, next) {
  try {
    const { date } = req.params;
    const report = await DailyReport.findOne({
      employeeId: req.user.id,
      workDate: date,
    }).lean();

    return res.json({ success: true, report: report || null });
  } catch (err) {
    return next(err);
  }
}

async function updateReport(req, res, next) {
  try {
    const report = await DailyReport.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Daily report not found.' });
    }

    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);

    if (req.user.role === 'employee') {
      if (report.employeeId.toString() !== req.user.id.toString()) {
        return res.status(403).json({ success: false, message: 'You can only edit your own reports.' });
      }
      if (report.workDate !== todayStr) {
        return res.status(403).json({
          success: false,
          message: 'Historical reports are read-only for employees.',
        });
      }
      if (settings.dailyReportDeadline === 'before_punch_out') {
        const todayAttendance = await Attendance.findOne({
          employeeId: req.user.id,
          date: todayStr,
        });
        if (todayAttendance?.punchOut?.timestamp) {
          return res.status(403).json({
            success: false,
            message: 'Daily report editing is locked after Punch Out.',
          });
        }
      }
    }

    const oldValue = {
      tasks: report.tasks,
      submissionStatus: report.submissionStatus,
    };

    const { tasks, submissionStatus, reason } = req.body || {};
    const cleanTasks = sanitizeTasks(tasks);
    if (cleanTasks.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Report must contain at least one valid work entry.',
      });
    }

    report.tasks = cleanTasks;
    if (submissionStatus === 'submitted' || submissionStatus === 'draft') {
      report.submissionStatus = submissionStatus;
      if (submissionStatus === 'submitted' && !report.submittedAt) {
        report.submittedAt = new Date();
      }
    }

    await report.save();

    if (req.user.role === 'super_admin') {
      await logAudit({
        req,
        actorId: req.user.id,
        actorRole: 'super_admin',
        actorName: req.user.name,
        action: 'DAILY_REPORT_CORRECTED',
        targetCollection: 'daily_reports',
        targetId: report._id,
        oldValue,
        newValue: { tasks: report.tasks, submissionStatus: report.submissionStatus },
        reason: reason || 'Admin report update',
      });
    }

    return res.json({
      success: true,
      message: 'Daily report updated.',
      report,
    });
  } catch (err) {
    return next(err);
  }
}

async function adminListReports(req, res, next) {
  try {
    const { date, startDate, endDate, employeeId, submissionStatus } = req.query;
    const query = {};
    if (date) {
      query.workDate = date;
    } else if (startDate || endDate) {
      query.workDate = {};
      if (startDate) query.workDate.$gte = startDate;
      if (endDate) query.workDate.$lte = endDate;
    }
    if (employeeId) query.employeeId = employeeId;
    if (submissionStatus && submissionStatus !== 'all') {
      query.submissionStatus = submissionStatus;
    }

    const reports = await DailyReport.find(query)
      .populate('employeeId', 'name employeeNumber department designation')
      .sort({ workDate: -1, updatedAt: -1 })
      .limit(200)
      .lean();

    return res.json({ success: true, reports });
  } catch (err) {
    return next(err);
  }
}

async function adminGetReport(req, res, next) {
  try {
    const report = await DailyReport.findById(req.params.id)
      .populate('employeeId', 'name employeeNumber department designation')
      .lean();
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }
    return res.json({ success: true, report });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createOrSaveReport,
  getMyReports,
  getMyReportByDate,
  updateReport,
  adminListReports,
  adminGetReport,
};
