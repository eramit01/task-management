const mongoose = require('mongoose');

const actionItemSchema = new mongoose.Schema(
  {
    task: {
      type: String,
      required: true,
      trim: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },
    assignedToName: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed'],
      default: 'pending',
    },
  },
  { _id: true }
);

const meetingNoteSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    meetingDate: {
      type: String, // YYYY-MM-DD
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    meetingTime: {
      type: String, // HH:mm
      trim: true,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    createdByRole: {
      type: String,
      enum: ['employee', 'super_admin'],
      required: true,
    },
    createdByName: {
      type: String,
      trim: true,
      default: '',
    },
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Employee' }],
      default: [],
    },
    participantText: {
      type: String,
      trim: true,
      default: '',
    },
    discussionPoints: {
      type: [String],
      default: [],
    },
    decisions: {
      type: [String],
      default: [],
    },
    actionItems: {
      type: [actionItemSchema],
      default: [],
    },
    additionalNotes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
    collection: 'meeting_notes',
  }
);

meetingNoteSchema.index({ meetingDate: -1 });
meetingNoteSchema.index({ createdBy: 1 });
meetingNoteSchema.index({ participants: 1 });

module.exports = mongoose.model('MeetingNote', meetingNoteSchema);
