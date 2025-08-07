// worker.js
const Redis = require('ioredis');
const redis = new Redis();
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs/promises'); 

const processedDir = path.join(__dirname, 'processed_videos');

async function processJob(job) {
  const { videoPath, logoPath, logoPosition, originalName } = job;
  const outputFileName = `processed_${Date.now()}_${originalName}`;
  const outputVideoPath = path.join(processedDir, outputFileName);
  const overlayFilter = `[0:v][1:v]overlay=${logoPosition.x}:${logoPosition.y}`;

  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(videoPath)
      .input(logoPath)
      .complexFilter(overlayFilter)
      .outputOptions('-codec:a copy')
      .save(outputVideoPath)
      .on('end', async () => {
        console.log(`Finished processing ${originalName}`);
        await fs.unlink(videoPath).catch(err => console.error(`Error deleting video file ${videoPath}:`, err));
        await fs.unlink(logoPath).catch(err => console.error(`Error deleting logo file ${logoPath}:`, err));
        resolve({
          originalName,
          filename: outputFileName
        });
      })
      .on('error', async (err) => {
error(`Error processing ${originalName}:`, err);
        await fs.unlink(videoPath).catch(err => console.error(`Error deleting video file ${videoPath}:`, err));
        reject(err);
      });
  });
}

async function worker() {
  console.log('Worker is listening for jobs...');
  while (true) {
    try {
      const [, jobString] = await redis.brpop('video_jobs_queue', 0);
      const job = JSON.parse(jobString);
      
      console.log(`Processing job: ${job.originalName}`);
      
      await processJob(job);
      
    } catch (error) {
      console.error('An error occurred during job processing:', error);
    }
  }
}

// Start the worker
worker();
