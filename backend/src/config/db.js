import mongoose from 'mongoose';
export async function connectDatabase(uri) { await mongoose.connect(uri, { dbName: 'codeinsight', serverSelectionTimeoutMS: 10000 }); return mongoose.connection; }
export const databaseStatus = () => mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
export const disconnectDatabase = () => mongoose.disconnect();
