// server.js
const express = require('express');
const multer = require('multer');
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const app = express();
const port = 3000;

// Enable CORS for all origins (for development purposes)
app.use(cors());

// Create directories for uploads and processed files if they don't exist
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

// Serve static processed files
app.use('/downloads', express.static(processedDir));

// API endpoint for video processing
app.post('/process-video', upload.fields([{ name: 'videos', maxCount: 5 }, { name: 'logo', maxCount: 1 }]), async (req, res) => {
  const videoFiles = req.files.videos;
  const logoFile = req.files.logo ? req.files.logo[0] : null;
  const logoPosition = req.body.logoPosition ? JSON.parse(req.body.logoPosition) : { x: 10, y: 10 };

  if (!videoFiles || videoFiles.length === 0 || !logoFile) {
    return res.status(400).json({ error: 'Please upload at least one video and a logo file.' });
  }

  const processedFiles = [];

  try {
    for (const videoFile of videoFiles) {
      const inputVideoPath = videoFile.path;
      const inputLogoPath = logoFile.path;
      const outputFileName = `processed_${Date.now()}_${videoFile.originalname}`;
      const outputVideoPath = path.join(processedDir, outputFileName);

      // FFmpeg command to overlay logo
      // Note: The overlay coordinates need to be dynamic based on the frontend's logoPosition
      // For simplicity, we'll use a fixed position here.
      // A more advanced solution would parse logoPosition.x and logoPosition.y
      // and convert them into FFmpeg filter syntax.
      const overlayFilter = `[0:v][1:v]overlay=${logoPosition.x}:${logoPosition.y}`;

      await new Promise((resolve, reject) => {
        ffmpeg()
          .input(inputVideoPath)
          .input(inputLogoPath)
          .complexFilter(overlayFilter)
          .outputOptions('-codec:a copy') // Copy audio codec to avoid re-encoding
          .save(outputVideoPath)
          .on('end', () => {
            console.log(`Finished processing ${videoFile.originalname}`);
            processedFiles.push({
              originalName: videoFile.originalname,
              filename: outputFileName
            });
            // Clean up uploaded files after processing
            fs.unlink(inputVideoPath, (err) => {
              if (err) console.error(`Error deleting video file ${inputVideoPath}:`, err);
            });
            resolve();
          })
          .on('error', (err) => {
            console.error(`Error processing ${videoFile.originalname}:`, err);
            reject(new Error(`FFmpeg processing failed for ${videoFile.originalname}: ${err.message}`));
          });
      });
    }

    // Clean up the uploaded logo file after all videos are processed
    fs.unlink(logoFile.path, (err) => {
      if (err) console.error(`Error deleting logo file ${logoFile.path}:`, err);
    });

    res.json({ message: 'Videos processed successfully', processedFiles });

  } catch (error) {
    // Ensure uploaded files are cleaned up even on error
    videoFiles.forEach(file => {
      fs.unlink(file.path, (err) => {
        if (err) console.error(`Error deleting video file ${file.path} on error:`, err);
      });
    });
    if (logoFile) {
      fs.unlink(logoFile.path, (err) => {
        if (err) console.error(`Error deleting logo file ${logoFile.path} on error:`, err);
      });
    }
    res.status(500).json({ error: error.message });
  }
});

// Start the server
app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
});
