const bcrypt = require('bcryptjs');
const Employee = require('../models/Employee');
const Admin = require('../models/Admin');
const { logAudit } = require('../utils/auditLogger');

async function employeeLogin(req, res, next) {
  try {
    const rawNumber = req.body?.employeeNumber;
    if (!rawNumber || typeof rawNumber !== 'string' || !rawNumber.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Employee Number is required.',
      });
    }

    const employeeNumber = rawNumber.trim().toUpperCase();
    const employee = await Employee.findOne({ employeeNumber });

    if (!employee) {
      await logAudit({
        req,
        actorRole: 'system',
        action: 'EMPLOYEE_LOGIN_FAILED',
        targetCollection: 'employees',
        newValue: { employeeNumber },
        reason: 'Employee number not found',
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid Employee Number. Please check with your Super Admin.',
      });
    }

    if (employee.status !== 'active') {
      await logAudit({
        req,
        actorId: employee._id,
        actorRole: 'employee',
        actorName: employee.name,
        action: 'EMPLOYEE_LOGIN_BLOCKED',
        targetCollection: 'employees',
        targetId: employee._id,
        reason: 'Account is deactivated',
      });
      return res.status(403).json({
        success: false,
        message: 'Your account is deactivated. Please contact Super Admin.',
      });
    }

    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.user = {
        id: employee._id.toString(),
        employeeNumber: employee.employeeNumber,
        name: employee.name,
        role: 'employee',
      };

      req.session.save(async (saveErr) => {
        if (saveErr) return next(saveErr);

        await logAudit({
          req,
          actorId: employee._id,
          actorRole: 'employee',
          actorName: employee.name,
          action: 'EMPLOYEE_LOGIN_SUCCESS',
          targetCollection: 'employees',
          targetId: employee._id,
          newValue: { employeeNumber: employee.employeeNumber },
        });

        return res.json({
          success: true,
          message: 'Login successful',
          user: {
            id: employee._id,
            employeeNumber: employee.employeeNumber,
            name: employee.name,
            department: employee.department,
            designation: employee.designation,
            role: 'employee',
          },
        });
      });
    });
  } catch (err) {
    return next(err);
  }
}

async function adminLogin(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const admin = await Admin.findOne({ email: String(email).trim().toLowerCase() });
    if (!admin) {
      await logAudit({
        req,
        actorRole: 'system',
        action: 'ADMIN_LOGIN_FAILED',
        targetCollection: 'admins',
        newValue: { email },
        reason: 'Admin not found',
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (admin.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Admin account is inactive.',
      });
    }

    const passwordMatch = await bcrypt.compare(String(password), admin.passwordHash);
    if (!passwordMatch) {
      await logAudit({
        req,
        actorId: admin._id,
        actorRole: 'super_admin',
        actorName: admin.name,
        action: 'ADMIN_LOGIN_FAILED',
        targetCollection: 'admins',
        targetId: admin._id,
        reason: 'Incorrect password',
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.user = {
        id: admin._id.toString(),
        email: admin.email,
        name: admin.name,
        role: 'super_admin',
      };

      req.session.save(async (saveErr) => {
        if (saveErr) return next(saveErr);

        await logAudit({
          req,
          actorId: admin._id,
          actorRole: 'super_admin',
          actorName: admin.name,
          action: 'ADMIN_LOGIN_SUCCESS',
          targetCollection: 'admins',
          targetId: admin._id,
        });

        return res.json({
          success: true,
          message: 'Admin login successful',
          user: {
            id: admin._id,
            name: admin.name,
            email: admin.email,
            role: 'super_admin',
          },
        });
      });
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const actor = req.session?.user;
    req.session.destroy(async (err) => {
      if (err) return next(err);
      res.clearCookie('etms.sid');
      if (actor) {
        await logAudit({
          req,
          actorId: actor.id,
          actorRole: actor.role === 'super_admin' ? 'super_admin' : 'employee',
          actorName: actor.name,
          action: 'LOGOUT',
          targetCollection: actor.role === 'super_admin' ? 'admins' : 'employees',
          targetId: actor.id,
        });
      }
      return res.json({ success: true, message: 'Logged out successfully.' });
    });
  } catch (err) {
    return next(err);
  }
}

async function getMe(req, res) {
  return res.json({
    success: true,
    user: req.user,
  });
}

module.exports = {
  employeeLogin,
  adminLogin,
  logout,
  getMe,
};
