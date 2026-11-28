const MeetingNote = require('../models/MeetingNote');
const Employee = require('../models/Employee');
const { getOfficeSettingsDoc } = require('../services/settingsService');
const { getDateStringInTZ } = require('../utils/dateUtils');
const { logAudit } = require('../utils/auditLogger');

function toStringArray(input) {
  if (Array.isArray(input)) {
    return input.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof input === 'string') {
    return input
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function sanitizeActionItems(items) {
  if (!Array.isArray(items)) return [];
  const validStatuses = ['pending', 'in_progress', 'completed'];
  return items
    .filter((i) => i && String(i.task || '').trim())
    .map((i) => ({
      task: String(i.task).trim(),
      assignedTo: i.assignedTo || null,
      assignedToName: i.assignedToName ? String(i.assignedToName).trim() : '',
      status: validStatuses.includes(i.status) ? i.status : 'pending',
    }));
}

async function createMeeting(req, res, next) {
  try {
    const settings = await getOfficeSettingsDoc();
    const tz = settings.timezone || 'Asia/Kolkata';
    const todayStr = getDateStringInTZ(new Date(), tz);

    const {
      title,
      meetingDate,
      meetingTime,
      participants,
      participantText,
      discussionPoints,
      decisions,
      actionItems,
      additionalNotes,
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Meeting title is required.' });
    }

    const participantIds = Array.isArray(participants) ? participants.filter(Boolean) : [];
    // Ensure creator (if employee) is included in participants or visible via createdBy
    const cleanActionItems = sanitizeActionItems(actionItems);

    // Resolve assignedToName if assignedTo IDs are provided
    const assigneeIds = cleanActionItems.map((a) => a.assignedTo).filter(Boolean);
    if (assigneeIds.length > 0) {
      const emps = await Employee.find({ _id: { $in: assigneeIds } }).select('name employeeNumber').lean();
      const empMap = new Map(emps.map((e) => [e._id.toString(), `${e.name} (${e.employeeNumber})`]));
      cleanActionItems.forEach((a) => {
        if (a.assignedTo && !a.assignedToName) {
          a.assignedToName = empMap.get(String(a.assignedTo)) || '';
        }
      });
    }

    const meeting = await MeetingNote.create({
      title: String(title).trim(),
      meetingDate: meetingDate || todayStr,
      meetingTime: meetingTime ? String(meetingTime).trim() : '',
      createdBy: req.user.id,
      createdByRole: req.user.role,
      createdByName: req.user.name,
      participants: participantIds,
      participantText: participantText ? String(participantText).trim() : '',
      discussionPoints: toStringArray(discussionPoints),
      decisions: toStringArray(decisions),
      actionItems: cleanActionItems,
      additionalNotes: additionalNotes ? String(additionalNotes).trim() : '',
    });

    const populated = await MeetingNote.findById(meeting._id)
      .populate('participants', 'name employeeNumber department')
      .lean();

    return res.status(201).json({
      success: true,
      message: 'Meeting note saved.',
      meeting: populated,
    });
  } catch (err) {
    return next(err);
  }
}

async function listMeetings(req, res, next) {
  try {
    const { date, startDate, endDate, search, employeeId } = req.query;
    const query = {};

    if (req.user.role === 'employee') {
      query.$or = [{ createdBy: req.user.id }, { participants: req.user.id }];
    } else if (employeeId) {
      query.$or = [{ createdBy: employeeId }, { participants: employeeId }];
    }

    if (date) {
      query.meetingDate = date;
    } else if (startDate || endDate) {
      query.meetingDate = {};
      if (startDate) query.meetingDate.$gte = startDate;
      if (endDate) query.meetingDate.$lte = endDate;
    }

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const searchCond = {
        $or: [{ title: regex }, { discussionPoints: regex }, { decisions: regex }, { additionalNotes: regex }],
      };
      if (query.$or) {
        query.$and = [{ $or: query.$or }, searchCond];
        delete query.$or;
      } else {
        Object.assign(query, searchCond);
      }
    }

    const meetings = await MeetingNote.find(query)
      .populate('participants', 'name employeeNumber department')
      .sort({ meetingDate: -1, meetingTime: -1, createdAt: -1 })
      .limit(150)
      .lean();

    return res.json({ success: true, meetings });
  } catch (err) {
    return next(err);
  }
}

async function getMeeting(req, res, next) {
  try {
    const meeting = await MeetingNote.findById(req.params.id)
      .populate('participants', 'name employeeNumber department')
      .lean();

    if (!meeting) {
      return res.status(404).json({ success: false, message: 'Meeting note not found.' });
    }

    if (req.user.role === 'employee') {
      const isCreator = meeting.createdBy.toString() === req.user.id.toString();
      const isParticipant = (meeting.participants || []).some(
        (p) => (p._id || p).toString() === req.user.id.toString()
      );
      if (!isCreator && !isParticipant) {
        return res.status(403).json({ success: false, message: 'Access denied to this meeting note.' });
      }
    }

    return res.json({ success: true, meeting });
  } catch (err) {
    return next(err);
  }
}

async function updateMeeting(req, res, next) {
  try {
    const meeting = await MeetingNote.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ success: false, message: 'Meeting note not found.' });
    }

    if (req.user.role === 'employee' && meeting.createdBy.toString() !== req.user.id.toString()) {
      return res.status(403).json({ success: false, message: 'You can only edit meeting notes you created.' });
    }

    const {
      title,
      meetingDate,
      meetingTime,
      participants,
      participantText,
      discussionPoints,
      decisions,
      actionItems,
      additionalNotes,
    } = req.body || {};

    if (title !== undefined) meeting.title = String(title).trim();
    if (meetingDate !== undefined) meeting.meetingDate = meetingDate;
    if (meetingTime !== undefined) meeting.meetingTime = String(meetingTime).trim();
    if (participants !== undefined && Array.isArray(participants)) {
      meeting.participants = participants.filter(Boolean);
    }
    if (participantText !== undefined) meeting.participantText = String(participantText).trim();
    if (discussionPoints !== undefined) meeting.discussionPoints = toStringArray(discussionPoints);
    if (decisions !== undefined) meeting.decisions = toStringArray(decisions);
    if (actionItems !== undefined) meeting.actionItems = sanitizeActionItems(actionItems);
    if (additionalNotes !== undefined) meeting.additionalNotes = String(additionalNotes).trim();

    await meeting.save();

    const populated = await MeetingNote.findById(meeting._id)
      .populate('participants', 'name employeeNumber department')
      .lean();

    return res.json({
      success: true,
      message: 'Meeting note updated.',
      meeting: populated,
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteMeeting(req, res, next) {
  try {
    const meeting = await MeetingNote.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ success: false, message: 'Meeting note not found.' });
    }

    await MeetingNote.deleteOne({ _id: meeting._id });

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: 'MEETING_DELETED',
      targetCollection: 'meeting_notes',
      targetId: meeting._id,
      oldValue: { title: meeting.title, meetingDate: meeting.meetingDate },
    });

    return res.json({ success: true, message: 'Meeting note deleted.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createMeeting,
  listMeetings,
  getMeeting,
  updateMeeting,
  deleteMeeting,
};
