// server.js
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://pw7:pw7@cluster0.qkz2qrb.mongodb.net/proctoring?retryWrites=true&w=majority&appName=Cluster0';
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// multer for uploads
const upload = multer({ dest: UPLOAD_DIR });

let db;
MongoClient.connect(MONGO_URI, { useUnifiedTopology: true })
  .then(client => { db = client.db('proctoring'); console.log('Mongo connected'); })
  .catch(err => { console.error('Mongo connect fail', err); process.exit(1); });

// Socket handlers
io.on('connection', (socket) => {
  console.log('socket connected:', socket.id);

  socket.on('interview-start', async (data) => {
    const doc = {
      candidate: data.candidate || 'unknown',
      startTs: data.ts || Date.now(),
      events: []
    };
    const res = await db.collection('interviews').insertOne(doc);
    socket.interviewId = res.insertedId.toString();
    socket.emit('interview-id', { interviewId: socket.interviewId });
  });

  socket.on('proctor-event', async (ev) => {
    const interviewId = ev.interviewId || socket.interviewId;
    if (!interviewId) return;
    const event = { type: ev.type, detail: ev.detail || '', ts: ev.ts || Date.now() };
    await db.collection('interviews').updateOne({ _id: new ObjectId(interviewId) }, { $push: { events: event } });
  });

  socket.on('interview-end', async (data) => {
    const interviewId = data.interviewId || socket.interviewId;
    if (!interviewId) return;
      await db.collection('interviews').updateOne(
          { _id: new ObjectId(interviewId) },
          { $set: { endTs: data.ts || Date.now() } }
      );
  });

  socket.on('disconnect', () => {});
});

// upload endpoint
app.post('/upload-video', upload.single('video'), async (req, res) => {
  try {
    const file = req.file;
    const interviewId = req.body.interviewId;
    if (!file) return res.status(400).json({ error: 'no file' });
    const dest = path.join(UPLOAD_DIR, `${Date.now()}_${file.originalname || file.filename}`);
    fs.renameSync(file.path, dest);
    if (interviewId) {
      await db.collection('interviews').updateOne({ _id: new ObjectId(interviewId) }, { $set: { videoPath: dest } });
    }
    res.json({ ok: true, path: dest });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'upload failed' });
  }
});

// report endpoint
app.get('/report/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const doc = await db.collection('interviews').findOne({ _id: new ObjectId(id) });
    if (!doc) return res.status(404).json({ error: 'not found' });

    const events = doc.events || [];
    const start = doc.startTs || null;
    const end = doc.endTs || Date.now();
    const durationSec = start ? Math.round((end - start) / 1000) : null;

    const counts = {
      lookingAway: events.filter(e => e.type === 'looking_away').length,
      noFace: events.filter(e => e.type === 'no_face').length,
      multipleFaces: events.filter(e => e.type === 'multiple_faces').length,
      objects: events.filter(e => e.type === 'object_detected').length
    };

    let score = 100;
    score -= counts.lookingAway * 2;
    score -= counts.noFace * 5;
    score -= counts.multipleFaces * 10;
    // penalize phones heavily if details say cell phone
    score -= events.filter(e => e.type === 'object_detected' && e.detail && e.detail.toLowerCase().includes('cell phone')).length * 25;
    // other objects
    score -= events.filter(e => e.type === 'object_detected' && !(e.detail && e.detail.toLowerCase().includes('cell phone'))).length * 8;
    if (score < 0) score = 0;

    res.json({
      candidate: doc.candidate,
      durationSec,
      counts,
      integrityScore: score,
      rawEvents: events
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'report failed' });
  }
});

server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
