const dns = require('dns');
const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/employee_management';
  if (uri.startsWith('mongodb+srv://')) {
    // Avoid Windows/ISP local DNS ECONNREFUSED issues on SRV lookups
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    maxPoolSize: 10,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });
  console.log(`[DB] Connected to MongoDB: ${mongoose.connection.name}`);
  return mongoose.connection;
}

module.exports = { connectDB };
