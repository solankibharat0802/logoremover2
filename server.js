// server.js
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const Redis = require('ioredis');

const app = express();
const port = 3000;

// Enable CORS for all origins
app.use(cors());

// Increase payload size limit
app.use(express.json({ limit: '1gb' }));
app.use(express.urlencoded({ limit: '1gb', extended: true }));

// Create directories for uploads and processed files
const uploadDir = path.join(__dirname, 'uploads');
const processedDir = path.join(__dirname, 'processed_videos');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
if (!fs.existsSync(processedDir)) fs.mkdirSync(processedDir);

// Configure Multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});
const upload = multer({ storage: storage });

// Connect to Redis
const redis = new Redis();

// Serve static processed files
app.use('/downloads', express.static(processedDir));

// API endpoint for video processing
app.post('/process-video', upload.fields([
  { name: 'videos', maxCount: 25 },
  { name: 'logo', maxCount: 1 }
]), async (req, res) => {
  const videoFiles = req.files.videos;
  const logoFile = req.files.logo ? req.files.logo[0] : null;
  const logoPosition = req.body.logoPosition ? JSON.parse(req.body.logoPosition) : { x: 10, y: 10 };

  if (!videoFiles || videoFiles.length === 0 || !logoFile) {
    if (videoFiles) {
      videoFiles.forEach(file => fs.unlink(file.path, () => {}));
    }
    if (logoFile) {
      fs.unlink(logoFile.path, () => {});
    }
    return res.status(400).json({ error: 'Please upload at least one video and a logo file.' });
  }

  const jobId = Date.now().toString();

  try {
    // Enqueue a separate job for each video file
    for (const videoFile of videoFiles) {
      const jobDetails = {
        jobId,
        videoPath: videoFile.path,
        logoPath: logoFile.path,
        logoPosition,
        originalName: videoFile.originalname
      };
      await redis.lpush('video_jobs_queue', JSON.stringify(jobDetails));
    }
    
    // Respond immediately to the user
    res.json({ message: `Your videos have been added to the queue for processing. Job ID: ${jobId}` });
  
  } catch (error) {
    console.error('Error adding job to queue:', error);
    videoFiles.forEach(file => fs.unlink(file.path, () => {}));
    fs.unlink(logoFile.path, () => {});
    res.status(500).json({ error: 'Failed to add job to queue.' });
  }
});

// Start the server
app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
});
