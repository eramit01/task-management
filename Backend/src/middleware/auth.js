const Employee = require('../models/Employee');
const Admin = require('../models/Admin');

async function requireAuth(req, res, next) {
  try {
    if (!req.session || !req.session.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.',
      });
    }

    const { id, role } = req.session.user;

    if (role === 'super_admin') {
      const admin = await Admin.findById(id).select('-passwordHash').lean();
      if (!admin || admin.status !== 'active') {
        req.session.destroy(() => {});
        return res.status(401).json({ success: false, message: 'Admin session is no longer valid.' });
      }
      req.user = {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: 'super_admin',
      };
      return next();
    }

    if (role === 'employee') {
      const employee = await Employee.findById(id).lean();
      if (!employee || employee.status !== 'active') {
        req.session.destroy(() => {});
        return res.status(401).json({ success: false, message: 'Employee account is inactive or not found.' });
      }
      req.user = {
        id: employee._id,
        employeeNumber: employee.employeeNumber,
        name: employee.name,
        department: employee.department,
        designation: employee.designation,
        requiredWorkingHours: employee.requiredWorkingHours ?? 8,
        role: 'employee',
      };
      return next();
    }

    return res.status(401).json({ success: false, message: 'Invalid session role.' });
  } catch (err) {
    return next(err);
  }
}

function requireEmployee(req, res, next) {
  if (!req.user || req.user.role !== 'employee') {
    return res.status(403).json({
      success: false,
      message: 'Access restricted to employees.',
    });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'super_admin') {
    return res.status(403).json({
      success: false,
      message: 'Access restricted to Super Admin.',
    });
  }
  return next();
}

module.exports = {
  requireAuth,
  requireEmployee,
  requireAdmin,
};
