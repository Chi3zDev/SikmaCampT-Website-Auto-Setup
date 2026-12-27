// PM2 untuk VPS / Oracle Cloud:
//   pm2 start ecosystem.config.cjs
//   pm2 save && pm2 startup
// Env dibaca dari file .env di folder yang sama (index.js pakai dotenv).
module.exports = {
  apps: [
    {
      name: "autosetup-bot",
      script: "index.js",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
