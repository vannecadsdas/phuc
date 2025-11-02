// Lưu ý: Trong production, nên sử dụng Firebase App Check và Environment Variables
export const firebaseConfig = {
  apiKey: "AIzaSyCKbP5WypllTUu9UiFUv8j2pDSF2sDlnbw",
  authDomain: "ict-warehouse-50e8f.firebaseapp.com",
  databaseURL: "https://ict-warehouse-50e8f-default-rtdb.firebaseio.com",
  projectId: "ict-warehouse-50e8f",
  storageBucket: "ict-warehouse-50e8f.appspot.com",
  messagingSenderId: "499102599141",
  appId: "1:499102599141:web:4fe89884f740e348d4510c",
  measurementId: "G-6MNGXFJSPH"
};

// Security recommendation flags
export const SECURITY_CONFIG = {
  enableAppCheck: false, // Set to true in production
  enableSecurityRules: true,
  maxRequestSize: 10000,
  allowedDomains: ['localhost', 'ict-warehouse-50e8f.firebaseapp.com']
};