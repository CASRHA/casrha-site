import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

// Global CORS and security headers
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Service worker must be served with Service-Worker-Allowed header and no-cache
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'sw.js'));
});

// Web App Manifest
app.get(['/manifest.webmanifest', '/manifest.json'], (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.sendFile(path.join(__dirname, 'manifest.webmanifest'));
});

// Route aliases
app.get(['/dr-john-s-balogun', '/dr-john-balogun'], (req, res) => {
  res.sendFile(path.join(__dirname, 'dr-john-balogun', 'index.html'));
});

app.get('/certificate-request', (req, res) => {
  res.sendFile(path.join(__dirname, 'certificate-request', 'index.html'));
});

app.get('/training', (req, res) => {
  res.sendFile(path.join(__dirname, 'training', 'index.html'));
});

// Serve static files from the project directory
app.use(express.static(__dirname, {
  extensions: ['html', 'htm']
}));

// Route handler for root index
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Fallback for not found pages
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`CASRHA Foundation server running at http://${HOST}:${PORT}`);
});
