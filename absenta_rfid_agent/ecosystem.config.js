module.exports = {
  apps: [
    {
      name: 'absenta-rfid-agent',
      script: 'src/headless.js',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '250M',
      env: {
        NODE_ENV: 'production',
        AGENT_UI_PORT: 3090,
      },
    },
  ],
};
