// pm2 process file: `pm2 start deploy/ecosystem.config.cjs` from the app folder.
// Next.js reads .env from the app folder itself, so secrets are not duplicated here.
module.exports = {
  apps: [
    {
      name: "ymy",
      cwd: __dirname + "/..",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000 -H 127.0.0.1",
      env: { NODE_ENV: "production" },
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "1500M",
      kill_timeout: 10000,
      time: true,
    },
  ],
};
