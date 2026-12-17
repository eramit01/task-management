const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const DailyReport = require('../models/DailyReport');
const { logAudit } = require('../utils/auditLogger');
const { invalidateUserCache } = require('../middleware/auth');

async function createEmployee(req, res, next) {
  try {
    const { employeeNumber, name, department, designation, joiningDate, contactNumber, requiredWorkingHours } = req.body || {};

    if (!employeeNumber || !name) {
      return res.status(400).json({
        success: false,
        message: 'Employee Number and Name are required.',
      });
    }

    const normalizedNum = String(employeeNumber).trim().toUpperCase();
    const existing = await Employee.findOne({ employeeNumber: normalizedNum });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Employee Number ${normalizedNum} already exists.`,
      });
    }

    const parsedHours = Number(requiredWorkingHours);
    const validHours = !Number.isNaN(parsedHours) && parsedHours >= 0.5 && parsedHours <= 24 ? parsedHours : 8;

    const employee = await Employee.create({
      employeeNumber: normalizedNum,
      name: String(name).trim(),
      department: department ? String(department).trim() : '',
      designation: designation ? String(designation).trim() : '',
      joiningDate: joiningDate ? new Date(joiningDate) : new Date(),
      contactNumber: contactNumber ? String(contactNumber).trim() : '',
      requiredWorkingHours: validHours,
      role: 'employee',
      status: 'active',
    });

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: 'EMPLOYEE_CREATED',
      targetCollection: 'employees',
      targetId: employee._id,
      newValue: { employeeNumber: employee.employeeNumber, name: employee.name },
    });

    return res.status(201).json({
      success: true,
      message: 'Employee created successfully.',
      employee,
    });
  } catch (err) {
    return next(err);
  }
}

async function listEmployees(req, res, next) {
  try {
    const { status, department, search } = req.query;
    const query = {};
    if (status && status !== 'all') query.status = status;
    if (department) query.department = department;
    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { employeeNumber: regex },
        { name: regex },
        { department: regex },
        { designation: regex },
      ];
    }

    const employees = await Employee.find(query).sort({ employeeNumber: 1 }).lean();
    return res.json({ success: true, employees });
  } catch (err) {
    return next(err);
  }
}

// Lightweight active employee list for meeting participant dropdowns (accessible to employees too)
async function listEmployeeDirectory(req, res, next) {
  try {
    const employees = await Employee.find({ status: 'active' })
      .select('_id employeeNumber name department')
      .sort({ employeeNumber: 1 })
      .lean();
    return res.json({ success: true, employees });
  } catch (err) {
    return next(err);
  }
}

async function getEmployee(req, res, next) {
  try {
    const employee = await Employee.findById(req.params.id).lean();
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const [recentAttendance, recentReports] = await Promise.all([
      Attendance.find({ employeeId: employee._id }).sort({ date: -1 }).limit(15).lean(),
      DailyReport.find({ employeeId: employee._id }).sort({ workDate: -1 }).limit(10).lean(),
    ]);

    return res.json({
      success: true,
      employee,
      recentAttendance,
      recentReports,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateEmployee(req, res, next) {
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const oldValue = {
      employeeNumber: employee.employeeNumber,
      name: employee.name,
      department: employee.department,
      designation: employee.designation,
      contactNumber: employee.contactNumber,
    };

    const { employeeNumber, name, department, designation, joiningDate, contactNumber, requiredWorkingHours } = req.body || {};

    if (employeeNumber !== undefined) {
      const normalizedNum = String(employeeNumber).trim().toUpperCase();
      if (normalizedNum !== employee.employeeNumber) {
        const duplicate = await Employee.findOne({ employeeNumber: normalizedNum });
        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: `Employee Number ${normalizedNum} is already in use.`,
          });
        }
        employee.employeeNumber = normalizedNum;
      }
    }
    if (name !== undefined) employee.name = String(name).trim();
    if (department !== undefined) employee.department = String(department).trim();
    if (designation !== undefined) employee.designation = String(designation).trim();
    if (joiningDate !== undefined && joiningDate) employee.joiningDate = new Date(joiningDate);
    if (contactNumber !== undefined) employee.contactNumber = String(contactNumber).trim();
    if (requiredWorkingHours !== undefined) {
      const parsedHours = Number(requiredWorkingHours);
      if (Number.isNaN(parsedHours) || parsedHours < 0.5 || parsedHours > 24) {
        return res.status(400).json({
          success: false,
          message: 'Required working hours must be between 0.5 and 24.',
        });
      }
      employee.requiredWorkingHours = parsedHours;
    }

    await employee.save();
    invalidateUserCache(employee._id);

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: 'EMPLOYEE_UPDATED',
      targetCollection: 'employees',
      targetId: employee._id,
      oldValue,
      newValue: {
        employeeNumber: employee.employeeNumber,
        name: employee.name,
        department: employee.department,
        designation: employee.designation,
        contactNumber: employee.contactNumber,
      },
    });

    return res.json({
      success: true,
      message: 'Employee updated successfully.',
      employee,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateEmployeeStatus(req, res, next) {
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const { status } = req.body || {};
    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be active or inactive.' });
    }

    const oldStatus = employee.status;
    employee.status = status;
    await employee.save();
    invalidateUserCache(employee._id);

    await logAudit({
      req,
      actorId: req.user.id,
      actorRole: 'super_admin',
      actorName: req.user.name,
      action: status === 'active' ? 'EMPLOYEE_REACTIVATED' : 'EMPLOYEE_DEACTIVATED',
      targetCollection: 'employees',
      targetId: employee._id,
      oldValue: { status: oldStatus },
      newValue: { status },
    });

    return res.json({
      success: true,
      message: `Employee ${status === 'active' ? 'reactivated' : 'deactivated'}.`,
      employee,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createEmployee,
  listEmployees,
  listEmployeeDirectory,
  getEmployee,
  updateEmployee,
  updateEmployeeStatus,
};
